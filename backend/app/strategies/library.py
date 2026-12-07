"""Built-in strategies. Each has a pydantic Params model; the UI builds its form
from the JSON schema, so a new field here shows up in the app automatically."""
from __future__ import annotations

from datetime import datetime, time
from typing import Literal

from pydantic import BaseModel, Field

from ..backtest.engine import Signal, Strategy
from ..backtest.market import IST
from ..rea.features import build as rea_build, plan_stop
from ..rea.model import load_model, probabilities


def _t(s: str) -> time:
    h, m = s.split(":")
    return time(int(h), int(m))


HHMM = r"^([01]\d|2[0-3]):[0-5]\d$"


# --------------------------------------------------------------------------- ORB
class OrbParams(BaseModel):
    range_bars: int = Field(3, ge=1, le=12, description="Opening range length in bars (3 x 5m = 09:15-09:30)")
    volume_mult: float = Field(1.5, ge=0, le=5, description="Breakout bar's futures volume vs the last 5 bars (0 = off)")
    range_cap_pct: float = Field(0.7, ge=0, le=3, description="Skip days whose opening range is wider than this % (0 = off)")
    last_entry: str = Field("12:00", pattern=HHMM, description="No new entries after this bar")
    rr: float = Field(2.0, gt=0, le=10, description="Target in R; the stop is the middle of the range")


class Orb(Strategy):
    key, name = "orb_volume", "ORB + volume"
    description = ("Close beyond the opening range with a futures volume spike. Stop at the range middle, "
                   "target in R. Same rules as the Nifty paper forward test.")
    Params = OrbParams

    @property
    def needs_futures(self):
        return self.p.volume_mult > 0

    def on_bar(self, m, d, idx, k, st):
        p, B = self.p, m.bars
        if k < p.range_bars:
            return None
        if "orh" not in st:
            orb = [B[i] for i in idx[:p.range_bars]]
            st["orh"] = max(x["h"] for x in orb); st["orl"] = min(x["l"] for x in orb)
            st["pct"] = (st["orh"] - st["orl"]) / st["orl"] * 100
        if p.range_cap_pct and st["pct"] > p.range_cap_pct:
            return None
        b = B[idx[k]]
        if b["t"].time() > _t(p.last_entry):
            return None
        vol_ok = True
        if p.volume_mult > 0:
            prev = [B[i]["fv"] for i in idx[max(0, k - 5):k]]
            vol_ok = b["fv"] >= p.volume_mult * (sum(prev) / len(prev))
        mid = (st["orh"] + st["orl"]) / 2
        if b["c"] > st["orh"] and vol_ok:
            return Signal(+1, mid, b["c"] + p.rr * (b["c"] - mid), tag="ORB up")
        if b["c"] < st["orl"] and vol_ok:
            return Signal(-1, mid, b["c"] - p.rr * (mid - b["c"]), tag="ORB down")
        return None


# --------------------------------------------------------------------------- gap fade
class GapParams(BaseModel):
    min_gap_pct: float = Field(0.4, ge=0, le=5, description="Smallest opening gap vs previous close, %")
    max_gap_pct: float = Field(9.0, ge=0, le=20, description="Largest gap to trade, %")
    trigger: Literal["vwap", "15m"] = Field("vwap", description="vwap: first 5m close across VWAP against the gap by 11:00; "
                                                                "15m: the first 15-min candle closes against the gap")
    target: Literal["prev_close", "rr"] = Field("prev_close", description="Gap fill (previous close) or a fixed R multiple")
    rr: float = Field(2.0, gt=0, le=10, description="R multiple when target = rr")
    gap_and_go: bool = Field(False, description="Trade with the gap instead of against it (reference)")


class GapFade(Strategy):
    key, name = "gap_fade", "Gap fade"
    description = ("Fade an opening gap once price turns back through VWAP (or the first 15-min candle reverses). "
                   "Stop at the day's extreme so far, target the previous close.")
    Params = GapParams

    @property
    def needs_futures(self):
        return self.p.trigger == "vwap"

    def on_bar(self, m, d, idx, k, st):
        p, B = self.p, m.bars
        L = m.prev.get(d)
        if not L or st.get("done"):
            return None
        op = B[idx[0]]["o"]
        gap = (op - L["PDC"]) / L["PDC"] * 100
        if abs(gap) < p.min_gap_pct or abs(gap) > p.max_gap_pct:
            return None
        side = -1 if gap > 0 else +1
        if p.gap_and_go:
            side = -side
        b = B[idx[k]]
        if p.trigger == "15m":
            if k != 2:
                return None
            st["done"] = 1
            bars = [B[i] for i in idx[:3]]
            c = bars[-1]["c"]
            if (c - op) * side <= 0:
                return None
            stop = (min(x["l"] for x in bars) - 2) if side > 0 else (max(x["h"] for x in bars) + 2)
        else:
            if k < 2 or b["t"].time() > time(11, 0):
                return None
            if (b["c"] - b["vwap"]) * side <= 0:
                return None
            st["done"] = 1
            sofar = [B[i] for i in idx[:k + 1]]
            c = b["c"]
            stop = (min(x["l"] for x in sofar) - 2) if side > 0 else (max(x["h"] for x in sofar) + 2)
        r = (c - stop) * side
        if r <= 0:
            return None
        if p.target == "prev_close" and not p.gap_and_go:
            tg = L["PDC"]
            if (tg - c) * side <= 0.3 * r:
                return None
        else:
            tg = c + side * p.rr * r
        return Signal(side, stop, tg, tag=f"gap {gap:+.2f}%")


# --------------------------------------------------------------------------- first red bar
class RedBarParams(BaseModel):
    last_entry: str = Field("14:30", pattern=HHMM, description="The red bar and the breakout must come by this bar")
    min_bar_pct: float = Field(0.0, ge=0, le=2, description="Skip if the red bar is narrower than this % of price")
    max_bar_pct: float = Field(9.0, ge=0, le=9, description="Skip if the red bar is wider than this %")
    sides: Literal["both", "long", "short"] = Field("both", description="long = CE only, short = PE only")
    rr: float = Field(0.0, ge=0, le=10, description="Target in R (0 = no target, exit at flat time)")
    reverse: bool = Field(False, description="Stop and reverse once on the first stop")


class RedBar(Strategy):
    key, name = "first_red_bar", "First red bar"
    description = ("Skip the 09:15 candle; mark the first red 5-min candle. Buy CE on a break of its high, "
                   "PE on a break of its low; stop at the other end of the bar.")
    Params = RedBarParams
    needs_prev_day = False

    def on_bar(self, m, d, idx, k, st):
        p, B = self.p, m.bars
        last = _t(p.last_entry)
        if "red" not in st:
            red = next((j for j in range(1, len(idx)) if B[idx[j]]["c"] < B[idx[j]]["o"]
                        and B[idx[j]]["t"].time() <= last), None)
            st["red"] = -1
            if red is not None:
                rb = B[idx[red]]
                pct = (rb["h"] - rb["l"]) / rb["l"] * 100
                if p.min_bar_pct <= pct <= p.max_bar_pct:
                    st.update(red=red, H=rb["h"], L=rb["l"])
        if st["red"] < 0 or k <= st["red"]:
            return None
        b = B[idx[k]]
        if b["t"].time() > last:
            st["red"] = -1
            return None
        H, L = st["H"], st["L"]
        up, dn = b["h"] > H, b["l"] < L
        if not (up or dn):
            return None
        if up and dn:
            up = (H - b["o"]) <= (b["o"] - L)
        sd = 1 if up else -1
        if (p.sides == "long" and sd < 0) or (p.sides == "short" and sd > 0):
            st["red"] = -1
            return None
        lvl, stop = (H, L) if sd > 0 else (L, H)
        entry = max(b["o"], lvl) if sd > 0 else min(b["o"], lvl)
        risk = (entry - stop) * sd
        st["lvl"] = lvl
        st["red"] = -1                      # one setup a day
        return Signal(sd, stop, entry + sd * p.rr * risk if p.rr else None, mode="at_price", price=entry,
                      tag=f"red bar {B[idx[0]]['t']:%d %b}")

    def on_stopped(self, m, d, idx, tr, st):
        if not self.p.reverse:
            return None
        sd = -tr["side"]
        e, s = tr["stop"], st["lvl"]
        r = abs(e - s)
        return Signal(sd, s, e + sd * self.p.rr * r if self.p.rr else None, mode="at_price", price=e)


# --------------------------------------------------------------------------- REA agent
class ReaParams(BaseModel):
    mode: Literal["learned", "holdout", "rules"] = Field(
        "learned", description="learned: weights from training/train_rea.py (all data); holdout: weights fitted "
                               "only up to a cutoff (train_rea.py --train-until), for out-of-sample tests after it; "
                               "rules: the original hand-set scores (+-45)")
    threshold: float = Field(0.0, ge=0, le=0.95, description="Min probability for learned mode (0 = the trained value)")
    rr: float = Field(1.8, gt=0, le=10, description="TP1 in R (the agent's default is 1.8)")
    first_entry: str = Field("09:20", pattern=HHMM, description="No entries before this bar")
    last_entry: str = Field("14:30", pattern=HHMM, description="No entries after this bar")


class Rea(Strategy):
    key, name = "rea_agent", "REA Agent"
    description = ("The app's REA Agent: learned weights (or the hand-set rules) on its indicator and pattern "
                   "features; enters at the bar close, stop at the nearest S/R -/+0.3 ATR (else 1.5 ATR).")
    Params = ReaParams
    needs_prev_day = False

    def prepare(self, m):
        self.rows = rea_build(m.bars)
        if self.p.mode != "rules":
            self.thr = self.p.threshold or load_model(self.p.mode)["threshold"]

    def on_bar(self, m, d, idx, k, st):
        gi = idx[k]
        b = m.bars[gi]
        fr = self.rows[gi]
        t = b["t"].time()
        if fr is None or t < _t(self.p.first_entry) or t > _t(self.p.last_entry):
            return None
        if self.p.mode != "rules":
            pl, ps = probabilities(fr["f"], self.p.mode)
            if max(pl, ps) < self.thr:
                return None
            side = 1 if pl >= ps else -1
            tag = f"P(long) {pl:.0%} P(short) {ps:.0%}"
        else:
            side = 1 if fr["rule"] >= 45 else (-1 if fr["rule"] <= -45 else 0)
            if not side:
                return None
            tag = f"score {fr['rule']}"
        stop = plan_stop(m.bars, gi, fr["atr"], side)
        risk = (b["c"] - stop) * side
        if risk <= 0:
            return None
        return Signal(side, stop, b["c"] + side * self.p.rr * risk, mode="close", tag=tag)


# --------------------------------------------------------------------------- custom (client-side script)
class CustomSignal(BaseModel):
    time: int = Field(description="Bar start, unix seconds")
    side: int = Field(description="+1 long / -1 short")


class CustomParams(BaseModel):
    signals: list[CustomSignal] = Field(default_factory=list, description="Produced by your Script Studio script in the browser")
    stop_atr: float = Field(1.5, gt=0, le=10, description="Stop distance in ATR(14) from the signal close")
    rr: float = Field(2.0, ge=0, le=10, description="Target in R (0 = none)")
    entry: Literal["next_open", "close"] = Field("next_open", description="Enter at the next bar's open or this bar's close")


class Custom(Strategy):
    key, name = "custom_script", "Custom script"
    description = ("Your Script Studio code returns +1 / -1 / 0 per bar; the app runs it in your browser and the "
                   "backtester trades the signals with an ATR stop and an R target.")
    Params = CustomParams
    needs_prev_day = False

    def prepare(self, m):
        self.sig = {datetime.fromtimestamp(s.time, IST).replace(tzinfo=None): s.side for s in self.p.signals if s.side}

    def on_bar(self, m, d, idx, k, st):
        b = m.bars[idx[k]]
        side = self.sig.get(b["t"])
        if not side:
            return None
        side = 1 if side > 0 else -1
        stop = b["c"] - side * self.p.stop_atr * b["atr"]
        r = self.p.stop_atr * b["atr"]
        return Signal(side, stop, b["c"] + side * self.p.rr * r if self.p.rr else None,
                      mode=self.p.entry, tag="script")


STRATEGIES: dict[str, type[Strategy]] = {s.key: s for s in (Rea, Orb, GapFade, RedBar, Custom)}

DEFAULTS = {
    "rea_agent": dict(max_trades_per_day=10, instrument=dict(kind="options", strike_mode="atm")),
    "orb_volume": dict(max_trades_per_day=1, instrument=dict(kind="options", strike_mode="atm")),
    "gap_fade": dict(max_trades_per_day=1, instrument=dict(kind="options", strike_mode="atm")),
    "first_red_bar": dict(max_trades_per_day=1, instrument=dict(kind="options", strike_mode="premium",
                                                                target_premium=40, expiry="nearest_incl_today")),
    "custom_script": dict(max_trades_per_day=5, instrument=dict(kind="options", strike_mode="atm")),
}
