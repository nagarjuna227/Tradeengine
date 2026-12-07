"""Swing screener API: cards, latest scan, backtest and forward test, and background runs."""
from __future__ import annotations

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from ..screener import service as S

router = APIRouter(prefix="/api/screener")


def _call(fn, *args, **kw):
    try:
        return fn(*args, **kw)
    except S.NotFound as e:
        raise HTTPException(404, str(e))
    except S.ScreenerError as e:
        raise HTTPException(400, str(e))


@router.get("/cards")
def cards():
    return S.list_cards()


@router.get("/cards/{name}/text")
def card_text(name: str):
    return dict(text=_call(S.card_text, name))


@router.get("/cards/{name}/scan")
def scan(name: str):
    return _call(S.get_scan, name)


@router.get("/cards/{name}/backtest")
def backtest(name: str):
    return _call(S.get_backtest, name)


@router.get("/cards/{name}/forward")
def forward(name: str):
    return _call(S.get_forward, name)


class RunRequest(BaseModel):
    steps: list[str] = Field(default_factory=lambda: ["data", "backtest", "scan"])
    news: bool = True


@router.post("/cards/{name}/run")
def run(name: str, req: RunRequest):
    return _call(S.start_run, name, req.steps, req.news)


class ForwardStart(BaseModel):
    restart: bool = False


@router.post("/cards/{name}/forward/start")
def forward_start(name: str, req: ForwardStart):
    return dict(text=_call(S.forward_start, name, req.restart))


@router.get("/jobs")
def jobs(strategy: str | None = None):
    return S.list_jobs(strategy)


@router.get("/jobs/{jid}")
def job(jid: int):
    return _call(S.get_job, jid)
