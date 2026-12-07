"""Bars for a backtest: underlying spot 5-min (signals and levels) joined with the
continuous future (volume and VWAP), grouped by session, plus Wilder ATR and the
previous session's high/low/close."""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date, datetime, time, timedelta, timezone

from ..data.store import Store
from ..data.symbols import Underlying

IST = timezone(timedelta(hours=5, minutes=30))
SESSION_START, SESSION_END = time(9, 15), time(15, 25)


@dataclass
class Market:
    u: Underlying
    res: str
    bars: list[dict]                       # t, d, o, h, l, c, v, fo..fv, atr, vwap
    days: dict[date, list[int]]
    dlist: list[date]
    prev: dict[date, dict]                 # PDH, PDL, PDC
    has_fut: bool
    expiries: list[date] = field(default_factory=list)

    def day_bars(self, d: date):
        return [self.bars[i] for i in self.days[d]]


def _rows(store: Store, symbol: str, res: str, start: date | None, end: date | None):
    out = {}
    for ts, o, h, l, c, v in store.candles(symbol, res, start, end):
        t = datetime.fromtimestamp(ts, IST).replace(tzinfo=None)
        if SESSION_START <= t.time() <= SESSION_END:
            out[t] = (o, h, l, c, v)
    return out


def load_market(store: Store, u: Underlying, res: str = "5", start: date | None = None, end: date | None = None,
                warmup_days: int = 10, need_fut: bool = False) -> Market:
    a = start - timedelta(days=warmup_days) if start else None
    spot = _rows(store, u.spot, res, a, end)
    fut = _rows(store, u.cont_fut, res, a, end)
    has_fut = bool(fut)
    if need_fut and not has_fut:
        raise ValueError(f"This strategy needs {u.name} futures bars (volume / VWAP); download {u.cont_fut} first")
    keys = sorted(k for k in spot if (k in fut if has_fut else True))
    bars = []
    for k in keys:
        o, h, l, c, v = spot[k]
        b = dict(t=k, d=k.date(), o=o, h=h, l=l, c=c, v=v)
        if has_fut:
            fo, fh, fl, fc, fv = fut[k]
            b.update(fo=fo, fh=fh, fl=fl, fc=fc, fv=fv)
        bars.append(b)
    if not bars:
        raise ValueError(f"No {u.name} {res}-minute bars stored for that period; download them first")

    # Wilder ATR(14), continuous across sessions (same as the research engine)
    n = 14
    atr = None
    for i, b in enumerate(bars):
        if i == 0:
            b["atr"] = b["h"] - b["l"]; continue
        p = bars[i - 1]
        tr = max(b["h"] - b["l"], abs(b["h"] - p["c"]), abs(b["l"] - p["c"]))
        atr = tr if atr is None else (atr * (n - 1) + tr) / n
        b["atr"] = atr

    days: dict[date, list[int]] = {}
    for i, b in enumerate(bars):
        days.setdefault(b["d"], []).append(i)
    dlist = sorted(days)
    for d in dlist:
        pv = vv = 0.0
        for i in days[d]:
            b = bars[i]
            if has_fut:
                tp = (b["fh"] + b["fl"] + b["fc"]) / 3
                pv += tp * b["fv"]; vv += b["fv"]
                vw = pv / vv if vv else b["fc"]
                b["vwap"] = vw - (b["fc"] - b["c"])    # futures VWAP in spot terms
            else:
                tp = (b["h"] + b["l"] + b["c"]) / 3
                pv += tp * b["v"]; vv += b["v"]
                b["vwap"] = pv / vv if vv else b["c"]
    prev = {}
    for j in range(1, len(dlist)):
        pi = days[dlist[j - 1]]
        prev[dlist[j]] = dict(PDH=max(bars[i]["h"] for i in pi), PDL=min(bars[i]["l"] for i in pi),
                              PDC=bars[pi[-1]]["c"])
    return Market(u=u, res=res, bars=bars, days=days, dlist=dlist, prev=prev, has_fut=has_fut,
                  expiries=store.expiries(u.key))
