"""The app's engine must reproduce the research backtests on the same Nifty data
(model premiums, IV 13%). Numbers from research/nifty_5_strategies (bt.py,
bt_orb_gap.py, bt_redbar.py) run on the data as of 2026-12-07."""
from datetime import date

import pytest

from app.backtest.service import BacktestRequest, run_backtest


@pytest.fixture(autouse=True)
def flat_research_lot(monkeypatch):
    """The research scripts used a 65 lot on every date; the engine now uses 75 for
    contracts expiring by 30 Dec 2025. Pin the research's lot to compare like with like."""
    from app.data import symbols
    monkeypatch.setattr(symbols, "LOT_HISTORY", {})


def run(strategy, end, **ins):
    req = BacktestRequest(strategy=strategy, end=end, instrument=dict(premium_source="model", **ins))
    return run_backtest(req)["summary"]


def test_orb_matches_research(research_store):
    s = run("orb_volume", date(2026, 12, 1))
    assert (s["trades"], s["win_pct_R"], s["avg_R"]) == (181, 48.6, 0.112)
    assert s["per_trade"] == pytest.approx(396.91, abs=0.5)


def test_gap_fade_matches_research(research_store):
    s = run("gap_fade", date(2026, 12, 1))
    assert s["trades"] == 59
    assert s["per_trade"] == pytest.approx(463, abs=1)


def test_red_bar_matches_research(research_store):
    s = run("first_red_bar", date(2026, 12, 7), strike_mode="premium", target_premium=40, expiry="nearest_incl_today")
    assert (s["trades"], s["win_pct_R"], s["avg_R"]) == (251, 23.5, 0.247)
    assert s["per_trade"] == pytest.approx(525, abs=1)


def test_real_premiums_used_when_stored(research_store):
    req = BacktestRequest(strategy="orb_volume", start=date(2026, 11, 30), end=date(2026, 12, 7))
    r = run_backtest(req)
    assert r["summary"]["premium_sources"]["real"] >= 3
    t = next(t for t in r["trades"] if t["instrument"] == "NSE:NIFTY26D0125850CE")
    assert t["premium_source"] == "real" and 100 < t["prem_in"] < 125
