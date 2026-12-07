from __future__ import annotations

from datetime import date, datetime, timedelta
from typing import Literal

from fastapi import APIRouter, BackgroundTasks, HTTPException, Query
from fastapi.responses import RedirectResponse
from pydantic import BaseModel, Field

from ..backtest.service import BacktestError, BacktestRequest, run_backtest, strategy_catalog
from ..config import settings
from ..data import nse_list, service as data_service
from ..data.store import IST, get_store
from ..data.symbols import UNDERLYINGS
from ..fyers.client import FyersAuthError, FyersError, fyers

router = APIRouter(prefix="/api")


# ------------------------------------------------------------------ health / auth
@router.get("/health")
def health():
    return dict(ok=True, time=datetime.now(IST).isoformat(timespec="seconds"))


@router.get("/auth/status")
def auth_status():
    return fyers.status()


@router.get("/auth/login")
def auth_login():
    """Redirects the browser to the Fyers sign-in page."""
    try:
        return RedirectResponse(fyers.login_url())
    except FyersAuthError as e:
        raise HTTPException(400, str(e))


@router.get("/auth/callback")
def auth_callback(auth_code: str | None = None, state: str | None = None, s: str | None = None,
                  message: str | None = None):
    if not auth_code:
        return RedirectResponse(f"{settings.frontend_url}/?fyers=error&message={message or s or 'no auth code'}")
    try:
        fyers.exchange_auth_code(auth_code, state)
    except FyersError as e:
        return RedirectResponse(f"{settings.frontend_url}/?fyers=error&message={e}")
    return RedirectResponse(f"{settings.frontend_url}/?fyers=connected")


@router.post("/auth/logout")
def auth_logout():
    fyers.logout()
    return dict(ok=True)


# ------------------------------------------------------------------ data
@router.get("/data/underlyings")
def underlyings():
    return [dict(key=u.key, name=u.name, spot=u.spot, futures=u.cont_fut, lot=u.lot, strike_step=u.strike_step)
            for u in UNDERLYINGS.values()]


@router.get("/data/coverage")
def coverage():
    s = get_store()
    return dict(series=s.coverage(), expiries={k: [d.isoformat() for d in s.expiries(k)] for k in UNDERLYINGS},
                jobs=s.jobs())


class DownloadIn(BaseModel):
    underlying: Literal["NIFTY", "BANKNIFTY"] = "NIFTY"
    what: list[Literal["spot", "futures"]] = Field(default_factory=lambda: ["spot", "futures"])
    resolution: Literal["1", "3", "5", "15", "60", "D"] = "5"
    start: date
    end: date


def _download_job(jid: int, items: list[tuple[str, str]], res: str, start: date, end: date):
    s = get_store()
    try:
        n = 0
        for sym, _ in items:
            n += data_service.download(sym, res, start, end)
        s.job_end(jid, "done", f"{n} bars stored")
    except Exception as e:  # noqa: BLE001  (reported to the user through the job list)
        s.job_end(jid, "failed", str(e))


@router.post("/data/download")
def download(req: DownloadIn, bg: BackgroundTasks):
    if req.end < req.start:
        raise HTTPException(400, "end is before start")
    if (req.end - req.start).days > 3 * 366:
        raise HTTPException(400, "Download at most 3 years at a time")
    if not fyers.status()["logged_in"]:
        raise HTTPException(401, "Log in to Fyers first")
    u = UNDERLYINGS[req.underlying]
    items = [(u.spot if w == "spot" else u.cont_fut, w) for w in req.what]
    jid = get_store().job_start("download", f"{u.name} {','.join(req.what)} {req.resolution}m {req.start}..{req.end}")
    bg.add_task(_download_job, jid, items, req.resolution, req.start, req.end)
    return dict(job=jid)


class PremiumIn(BaseModel):
    contracts: list[tuple[str, date]] = Field(description="(option symbol, day) pairs from a backtest's missing_premiums")


def _premium_job(jid: int, contracts):
    s, ok, empty = get_store(), 0, 0
    try:
        for sym, d in contracts:
            n = data_service.download(sym, "5", d, d)
            ok += bool(n); empty += not n
        s.job_end(jid, "done", f"{ok} contracts stored, {empty} returned no data (expired contracts are often not served)")
    except Exception as e:  # noqa: BLE001
        s.job_end(jid, "failed", str(e))


@router.post("/data/premiums")
def fetch_premiums(req: PremiumIn, bg: BackgroundTasks):
    if not fyers.status()["logged_in"]:
        raise HTTPException(401, "Log in to Fyers first")
    if len(req.contracts) > 400:
        raise HTTPException(400, "At most 400 contracts per request")
    jid = get_store().job_start("premiums", f"{len(req.contracts)} option contracts")
    bg.add_task(_premium_job, jid, req.contracts)
    return dict(job=jid)


@router.post("/data/expiries/refresh")
def refresh_expiries(underlying: Literal["NIFTY", "BANKNIFTY"] = "NIFTY"):
    try:
        return dict(added=data_service.refresh_expiries(underlying))
    except FyersAuthError as e:
        raise HTTPException(401, str(e))
    except FyersError as e:
        raise HTTPException(502, str(e))


class ImportIn(BaseModel):
    path: str


@router.post("/data/import")
def import_dir(req: ImportIn):
    import os
    if not os.path.isdir(req.path):
        raise HTTPException(400, "Folder not found")
    return data_service.import_research_dir(req.path)


@router.get("/candles")
def candles(symbol: str, res: str = "5", start: date | None = None, end: date | None = None,
            limit: int = Query(5000, le=50000)):
    rows = get_store().candles(symbol, res, start, end)[-limit:]
    return [dict(time=r[0], open=r[1], high=r[2], low=r[3], close=r[4], volume=r[5]) for r in rows]


@router.get("/chart/candles")
def chart_candles(symbol: str = Query(..., pattern=r"^(NSE|BSE):[A-Z0-9&_\-]+$"),
                  res: Literal["1", "5", "15", "60", "240", "D"] = "5", days: int = Query(5, ge=1, le=365)):
    """Live chart bars straight from Fyers (not stored). 401 when not signed in."""
    end = datetime.now(IST).date()
    try:
        rows = fyers.history(symbol, res, end - timedelta(days=days), end)
    except FyersAuthError as e:
        raise HTTPException(401, str(e))
    except FyersError as e:
        raise HTTPException(502, str(e))
    return [dict(time=r[0], open=r[1], high=r[2], low=r[3], close=r[4], volume=r[5]) for r in rows]


@router.get("/symbols/nse")
def nse_symbols(refresh: bool = False):
    """Every NSE equity (series EQ / BE / BZ) from NSE's EQUITY_L.csv, cached a day."""
    try:
        return nse_list.nse_equities(refresh)
    except nse_list.NseListError as e:
        raise HTTPException(502, str(e))


# ------------------------------------------------------------------ backtest
@router.get("/strategies")
def strategies():
    return strategy_catalog()


@router.post("/backtest")
def backtest(req: BacktestRequest):
    try:
        return run_backtest(req)
    except BacktestError as e:
        raise HTTPException(400, str(e))
