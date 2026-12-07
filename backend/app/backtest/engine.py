"""Event-driven bar backtester for intraday index setups.

A strategy looks at the bars of one session up to bar k and may return a Signal.
The engine fills it, manages one position at a time (stop, target, ATR trail,
flat time), then prices the trade on the chosen instrument:

  index    points and R only
  futures  points x lot x lots, futures charges
  options  strike/expiry picked at entry; premium from stored real option bars
           when the contract's 5-min bars exist, else Black-Scholes at a fixed IV

Fill rules (match the research engine, so results reproduce):
  next_open  enter at the open of bar k+1; on that bar the stop and target fill
             at their levels; later bars fill at the level or a worse open (gap)
  at_price   enter inside bar k at Signal.price (a resting stop order); the stop
             can fill on the same bar, the target only from the next bar
  close      enter at the close of bar k; management starts on bar k+1
A bar touching both stop and target counts as the stop.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date, datetime, time, timedelta
from typing import Literal

from ..data.store import Store
from ..data.symbols import option_symbol
from . import pricing
from .market import Market

EntryMode = Literal["next_open", "at_price", "close"]


@dataclass
class Signal:
    side: int                       # +1 long underlying (CE / buy fut), -1 short (PE / sell fut)
    stop: float
    target: float | None = None
    mode: EntryMode = "next_open"
    price: float | None = None      # at_price: the resting order level
    trail_atr: float | None = None
    tag: str = ""


@dataclass
class ExitOverride:
    mode: Literal["strategy", "time", "rr", "trail"] = "strategy"
    rr: float = 2.0
    trail_atr: float = 2.0


@dataclass
class InstrumentCfg:
    kind: Literal["index", "futures", "options"] = "options"
    lots: int = 1
    strike_mode: Literal["atm", "itm", "otm", "premium"] = "atm"
    strike_steps: int = 0
    target_premium: float = 40.0
    expiry: Literal["nearest", "nearest_incl_today", "next"] = "nearest"
    premium_source: Literal["auto", "model"] = "auto"
    iv: float = 0.13
    slippage: float = 0.5                   # premium (options) or points (futures) per side


@dataclass
class RunCfg:
    start: date | None = None
    end: date | None = None
    max_trades_per_day: int = 1
    flat_time: time = time(15, 10)          # last bar held; exit at its close (15:15)
    exit: ExitOverride = field(default_factory=ExitOverride)
    instrument: InstrumentCfg = field(default_factory=InstrumentCfg)


class Strategy:
    key = "base"
    name = "Base"
    description = ""
    needs_futures = False
    needs_prev_day = True
    Params = None                           # pydantic model

    def __init__(self, params):
        self.p = params

    def prepare(self, m: Market):
        pass

    def on_bar(self, m: Market, d: date, idx: list[int], k: int, state: dict) -> Signal | None:
        raise NotImplementedError

    def on_stopped(self, m: Market, d: date, idx: list[int], trade: dict, state: dict) -> Signal | None:
        """Called when a trade is stopped out; may return an at_price reversal on that bar."""
        return None


# ------------------------------------------------------------------ position
def _manage(m: Market, idx, e_pos, entry, side, stop, target, trail, mode, flat_time):
    """Walk the session from the entry bar; returns (exit, reason, exit_pos)."""
    B = m.bars
    best = entry
    reason = "time"
    start = e_pos + 1 if mode == "close" else e_pos
    for kk in range(start, len(idx)):
        b = B[idx[kk]]
        first = kk == e_pos
        if side > 0:
            if b["l"] <= stop:
                return (stop if first else min(b["o"], stop)), "stop", kk
            if target is not None and b["h"] >= target and not (first and mode == "at_price"):
                return (target if first else max(b["o"], target)), "target", kk
        else:
            if b["h"] >= stop:
                return (stop if first else max(b["o"], stop)), "stop", kk
            if target is not None and b["l"] <= target and not (first and mode == "at_price"):
                return (target if first else min(b["o"], target)), "target", kk
        if b["t"].time() >= flat_time:
            return b["c"], reason, kk
        if trail:
            best = max(best, b["c"]) if side > 0 else min(best, b["c"])
            ns = best - side * trail * b["atr"]
            if (ns - stop) * side > 0:
                stop = ns
    return B[idx[-1]]["c"], "time", len(idx) - 1


def _fill(m: Market, idx, k, sig: Signal, run: RunCfg):
    B = m.bars
    if sig.mode == "next_open":
        if k + 1 >= len(idx):
            return None
        e_pos, entry = k + 1, B[idx[k + 1]]["o"]
    elif sig.mode == "at_price":
        e_pos, entry = k, sig.price
    else:
        e_pos, entry = k, B[idx[k]]["c"]
    risk = (entry - sig.stop) * sig.side
    if risk <= 0:
        return None
    target, trail = sig.target, sig.trail_atr
    ex = run.exit
    if ex.mode == "time":
        target, trail = None, None
    elif ex.mode == "rr":
        target, trail = entry + sig.side * ex.rr * risk, None
    elif ex.mode == "trail":
        target, trail = None, ex.trail_atr
    x, why, x_pos = _manage(m, idx, e_pos, entry, sig.side, sig.stop, target, trail, sig.mode, run.flat_time)
    if why == "stop" and (x - entry) * sig.side > 0:
        why = "trail"
    return dict(side=sig.side, mode=sig.mode, tag=sig.tag, entry=entry, exit=x, stop=sig.stop, target=target,
                risk=risk, R=(x - entry) * sig.side / risk, pts=(x - entry) * sig.side, reason=why,
                t_in=B[idx[e_pos]]["t"], t_out=B[idx[x_pos]]["t"], e_pos=e_pos, x_pos=x_pos)


# ------------------------------------------------------------------ pricing
class _OptionBars:
    def __init__(self, store: Store):
        self.store, self.cache = store, {}

    def get(self, symbol: str, d: date):
        key = (symbol, d)
        if key not in self.cache:
            rows = self.store.candles(symbol, "5", d, d)
            from .market import IST
            self.cache[key] = {datetime.fromtimestamp(r[0], IST).replace(tzinfo=None): r for r in rows}
        return self.cache[key]


def _price(m: Market, tr: dict, ins: InstrumentCfg, ob: _OptionBars):
    u = m.u
    if ins.kind == "index":
        tr.update(instrument=m.u.spot, gross=0.0, charges=0.0, net=0.0)
        return tr
    if ins.kind == "futures":
        qty = ins.lots * u.lot_for(tr["t_in"].date())   # near-month contract expires on/after the trade day
        buy, sell = (tr["entry"], tr["exit"]) if tr["side"] > 0 else (tr["exit"], tr["entry"])
        buy += ins.slippage; sell -= ins.slippage
        gross = (sell - buy) * qty
        ch = pricing.future_charges(buy, sell, qty)
        tr.update(instrument=u.cont_fut, qty=qty, gross=round(gross, 2), charges=round(ch, 2), net=round(gross - ch, 2))
        return tr
    cp = "CE" if tr["side"] > 0 else "PE"
    d = tr["t_in"].date()
    exp = pricing.pick_expiry(d, m.expiries, ins.expiry)
    qty = ins.lots * u.lot_for(exp)
    K = pricing.pick_strike(tr["entry"], tr["t_in"], exp, cp, ins.strike_mode, ins.strike_steps,
                            ins.target_premium, u.strike_step, ins.iv)
    t_out = tr["t_out"] + timedelta(minutes=5)
    model_in = pricing.bs(tr["entry"], K, pricing.tyears(tr["t_in"], exp), cp, ins.iv)
    model_out = pricing.bs(tr["exit"], K, pricing.tyears(t_out, exp), cp, ins.iv)
    p_in, p_out, src = model_in, model_out, "model"
    sym = option_symbol(u, K, cp, exp, m.expiries)
    if ins.premium_source == "auto":
        bars = ob.get(sym, d)
        a, b = bars.get(tr["t_in"]), bars.get(tr["t_out"])
        if a and b:
            # real premium at the bar, adjusted by the model for where inside the bar we filled
            spot_in = m.bars[[i for i in m.days[d]][tr["e_pos"]]]
            spot_out = m.bars[[i for i in m.days[d]][tr["x_pos"]]]
            ref_in = spot_in["c"] if tr["mode"] == "close" else spot_in["o"]
            T_in, T_out = pricing.tyears(tr["t_in"], exp), pricing.tyears(t_out, exp)
            p_in = (a[4] if tr["mode"] == "close" else a[1]) + model_in - pricing.bs(ref_in, K, T_in, cp, ins.iv)
            p_out = b[4] + model_out - pricing.bs(spot_out["c"], K, T_out, cp, ins.iv)
            p_in, p_out, src = max(p_in, 0.05), max(p_out, 0.05), "real"
    buy, sell = p_in + ins.slippage, max(p_out - ins.slippage, 0.05)
    gross = (sell - buy) * qty
    ch = pricing.option_charges(buy, sell, qty)
    tr.update(instrument=sym, strike=K, cp=cp, expiry=exp.isoformat(), dte=(exp - d).days,
              prem_in=round(p_in, 2), prem_out=round(p_out, 2), premium_source=src, qty=qty,
              gross=round(gross, 2), charges=round(ch, 2), net=round(gross - ch, 2))
    return tr


# ------------------------------------------------------------------ run
def run(m: Market, strat: Strategy, cfg: RunCfg, store: Store) -> list[dict]:
    strat.prepare(m)
    ob = _OptionBars(store)
    trades = []
    for d in m.dlist:
        if (cfg.start and d < cfg.start) or (cfg.end and d > cfg.end):
            continue
        if strat.needs_prev_day and d not in m.prev:
            continue
        idx = m.days[d]
        state: dict = {}
        n, k = 0, 0
        while k < len(idx) - 1 and n < cfg.max_trades_per_day:
            sig = strat.on_bar(m, d, idx, k, state)
            if sig:
                tr = _fill(m, idx, k, sig, cfg)
                if tr:
                    trades.append(tr)
                    n += 1
                    if tr["reason"] == "stop" and m.bars[idx[tr["x_pos"]]]["t"].time() < cfg.flat_time:
                        rev = strat.on_stopped(m, d, idx, tr, state)
                        if rev:
                            tr2 = _fill(m, idx, tr["x_pos"], rev, cfg)
                            if tr2:
                                tr2["tag"] = (tr2["tag"] + " reverse").strip()
                                trades.append(tr2)
                                tr = tr2
                    k = tr["x_pos"] + 1
                    continue
            k += 1
    for tr in trades:
        _price(m, tr, cfg.instrument, ob)
        for key in ("e_pos", "x_pos"):
            tr.pop(key, None)
    return trades
