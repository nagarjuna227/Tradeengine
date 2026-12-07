"""Turns an API request into a backtest run."""
from __future__ import annotations

from datetime import date, time
from typing import Any, Literal

from pydantic import BaseModel, Field, ValidationError

from ..data.store import get_store
from ..data.symbols import UNDERLYINGS
from ..strategies.library import DEFAULTS, STRATEGIES
from .engine import ExitOverride, InstrumentCfg, RunCfg, run
from .market import load_market
from .metrics import summarize


class ExitIn(BaseModel):
    mode: Literal["strategy", "time", "rr", "trail"] = "strategy"
    rr: float = Field(2.0, gt=0, le=20)
    trail_atr: float = Field(2.0, gt=0, le=20)


class InstrumentIn(BaseModel):
    kind: Literal["index", "futures", "options"] = "options"
    lots: int = Field(1, ge=1, le=100)
    strike_mode: Literal["atm", "itm", "otm", "premium"] = "atm"
    strike_steps: int = Field(0, ge=0, le=40)
    target_premium: float = Field(40.0, gt=0, le=2000)
    expiry: Literal["nearest", "nearest_incl_today", "next"] = "nearest"
    premium_source: Literal["auto", "model"] = "auto"
    iv: float = Field(0.13, gt=0.01, le=2)
    slippage: float = Field(0.5, ge=0, le=50)


class BacktestRequest(BaseModel):
    underlying: Literal["NIFTY", "BANKNIFTY"] = "NIFTY"
    start: date | None = None
    end: date | None = None
    strategy: str
    params: dict[str, Any] = Field(default_factory=dict)
    max_trades_per_day: int = Field(1, ge=1, le=50)
    flat_time: str = Field("15:10", pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    exit: ExitIn = Field(default_factory=ExitIn)
    instrument: InstrumentIn = Field(default_factory=InstrumentIn)


class BacktestError(ValueError):
    pass


def strategy_catalog():
    out = []
    for key, cls in STRATEGIES.items():
        out.append(dict(key=key, name=cls.name, description=cls.description,
                        params_schema=cls.Params.model_json_schema(), defaults=DEFAULTS.get(key, {})))
    return out


def _ser(t: dict) -> dict:
    o = dict(t)
    o["t_in"] = int(t["t_in"].timestamp()) if hasattr(t["t_in"], "timestamp") else t["t_in"]
    o["t_out"] = int(t["t_out"].timestamp()) if hasattr(t["t_out"], "timestamp") else t["t_out"]
    for k in ("entry", "exit", "stop", "target", "risk", "pts"):
        if isinstance(o.get(k), float):
            o[k] = round(o[k], 2)
    o["R"] = round(o["R"], 3)
    return o


def run_backtest(req: BacktestRequest) -> dict:
    cls = STRATEGIES.get(req.strategy)
    if not cls:
        raise BacktestError(f"Unknown strategy {req.strategy!r}")
    try:
        params = cls.Params(**req.params)
    except ValidationError as e:
        raise BacktestError(f"Invalid parameters: {e.errors()[0]['loc']} {e.errors()[0]['msg']}")
    strat = cls(params)
    store = get_store()
    u = UNDERLYINGS[req.underlying]
    try:
        m = load_market(store, u, "5", req.start, req.end, need_fut=bool(strat.needs_futures))
    except ValueError as e:
        raise BacktestError(str(e))
    h, mi = req.flat_time.split(":")
    ins = InstrumentCfg(**req.instrument.model_dump())
    if ins.kind == "options" and not m.expiries:
        raise BacktestError("No option expiry calendar stored. Refresh expiries (Data panel) or import them.")
    cfg = RunCfg(start=req.start, end=req.end, max_trades_per_day=req.max_trades_per_day,
                 flat_time=time(int(h), int(mi)), exit=ExitOverride(**req.exit.model_dump()), instrument=ins)
    from ..rea.model import ModelMissing
    try:
        trades = run(m, strat, cfg, store)
    except ModelMissing as e:
        raise BacktestError(str(e))
    days = [d for d in m.dlist if (not req.start or d >= req.start) and (not req.end or d <= req.end)]
    warnings = []
    if ins.kind == "options":
        nm = sum(t.get("premium_source") == "model" for t in trades)
        if nm:
            warnings.append(f"{nm} of {len(trades)} trades use model premiums (Black-Scholes, IV {ins.iv:.0%}); "
                            "their option bars are not stored. Real premiums usually differ, most on expiry days.")
    if req.strategy == "rea_agent" and params.mode != "rules" and days:
        from ..rea.model import load_model
        tr_on = load_model(params.mode)["trained_on"]
        lo, hi = date.fromisoformat(tr_on["first"]), date.fromisoformat(tr_on["last"])
        inside = sum(lo <= d <= hi for d in days)
        if inside:
            wf = load_model(params.mode)["walk_forward"]
            warnings.append(f"{inside} of {len(days)} sessions are inside the model's training data "
                            f"({lo}..{hi}), so this is an in-sample result and will look better than reality. "
                            f"Its honest out-of-sample figure is {wf['model']['avg_R']}R a trade "
                            f"({wf['test_from']}..{wf['test_to']}).")
    if m.expiries and days and days[-1] > m.expiries[-1]:
        warnings.append("The expiry calendar ends before the test period; refresh expiries.")
    return dict(
        config=req.model_dump(mode="json"),
        period=dict(first=str(days[0]) if days else None, last=str(days[-1]) if days else None, sessions=len(days)),
        summary=summarize(trades, ins.kind),
        trades=[_ser(t) for t in trades],
        missing_premiums=sorted({(t["instrument"], t["t_in"].date().isoformat()) for t in trades
                                 if t.get("premium_source") == "model"}),
        warnings=warnings,
    )
