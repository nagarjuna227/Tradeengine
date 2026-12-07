import json

import pytest

from app.config import settings
from app.screener import service as S
from tests.test_api import _Api


@pytest.fixture()
def ws(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "screener_home", tmp_path)
    return tmp_path


def _write(p, obj):
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(obj), encoding="utf-8")


def test_cards_are_seeded_with_the_bundled_strategies(ws):
    cards = {c["name"]: c for c in _Api().get("/api/screener/cards").json()}
    assert {"swing_rsi_pullback", "swing_rsi_breakout"} <= set(cards)
    pb = cards["swing_rsi_pullback"]
    assert pb["rules"]["gate"] == "new trades only when the market is bullish"
    assert pb["last_scan"] is None and pb["last_backtest"] is None and pb["forward_since"] is None
    # a card the user edited is never overwritten by the seed
    p = ws / "strategies" / "swing_rsi_pullback.json"
    card = json.loads(p.read_text())
    card["title"] = "mine"
    p.write_text(json.dumps(card))
    S.seed_cards()
    assert json.loads(p.read_text())["title"] == "mine"


def test_scan_backtest_and_forward_are_read_from_the_latest_files(ws):
    S.seed_cards()
    chart = {"t": [1], "o": [1], "h": [1], "l": [1], "c": [1], "v": [1]}
    scan = {
        "asof": "2026-12-07", "title": "t", "regime": {"state": "bullish", "label": "Bullish", "facts": ["x"]},
        "layers": [{"key": "universe", "label": "U", "count": 500, "rejects": []}],
        "candidates": [{"symbol": "AAA", "status": "PASS", "chart": chart, "sizing": {"qty": 3}}],
        "watchlist": [
            {"symbol": "NEAR", "rules_true": 2, "rules_total": 3, "rs_rank": 90, "chart": chart},
            {"symbol": "FAR", "rules_true": 1, "rules_total": 3, "rs_rank": 99, "chart": chart},
        ],
        "news": {"checked": "now", "stocks": {"AAA": {"filings": [{"subject": "Results", "routine": False}],
                                                       "headlines": [{"title": "h", "publisher": "p"}]}}},
    }
    _write(ws / "runs" / "swing_rsi_pullback" / "2026-12-04" / "scan.json", dict(scan, asof="2026-12-04"))
    _write(ws / "runs" / "swing_rsi_pullback" / "2026-12-07" / "scan.json", scan)
    _write(ws / "backtests" / "swing_rsi_pullback-20261207-2134" / "summary.json", {"verdict": {"tone": "negative"}})
    _write(ws / "backtests" / "swing_rsi_pullback-20261207-2148" / "summary.json",
           {"verdict": {"tone": "insufficient"}, "profile": {"capital": 1}})
    _write(ws / "forward" / "swing_rsi_pullback" / "meta.json", {"start": "2026-12-07 22:03"})
    _write(ws / "forward" / "swing_rsi_pullback" / "status.json", {"sessions": 0})

    api = _Api()
    s = api.get("/api/screener/cards/swing_rsi_pullback/scan").json()
    assert s["date"] == "2026-12-07"
    assert [p["symbol"] for p in s["plans"]] == ["AAA"] and "chart" not in s["plans"][0]
    assert s["plans"][0]["news"]["filings"][0]["subject"] == "Results"
    assert [w["symbol"] for w in s["near_misses"]] == ["NEAR"]

    b = api.get("/api/screener/cards/swing_rsi_pullback/backtest").json()
    assert b["id"] == "swing_rsi_pullback-20261207-2148" and b["verdict"]["tone"] == "insufficient"
    assert "profile" not in b

    f = api.get("/api/screener/cards/swing_rsi_pullback/forward").json()
    assert f["meta"]["start"] == "2026-12-07 22:03" and f["status"]["sessions"] == 0

    card = [c for c in api.get("/api/screener/cards").json() if c["name"] == "swing_rsi_pullback"][0]
    assert card["last_scan"] == "2026-12-07" and card["verdict"]["tone"] == "insufficient"


def test_missing_results_and_unknown_cards(ws):
    api = _Api()
    api.get("/api/screener/cards")
    assert api.get("/api/screener/cards/swing_rsi_breakout/scan").json() is None
    assert api.get("/api/screener/cards/swing_rsi_breakout/backtest").json() is None
    assert api.get("/api/screener/cards/swing_rsi_breakout/forward").json() is None
    assert api.get("/api/screener/cards/nope/scan").status_code == 404
    assert api.get("/api/screener/cards/..%2F..%2Fx/backtest").status_code == 404
    assert api.post("/api/screener/cards/nope/run", json={}).status_code == 404
    r = api.post("/api/screener/cards/swing_rsi_breakout/run", json={"steps": ["rm -rf"]})
    assert r.status_code == 400 and "pick at least one step" in r.json()["detail"]
    assert api.get("/api/screener/jobs/999").status_code == 404


def test_card_text_runs_the_bundled_engine(ws):
    text = _Api().get("/api/screener/cards/swing_rsi_pullback/text").json()["text"]
    assert "rsi(14) crosses above 40" in text
    assert "regime gate ON" in text
