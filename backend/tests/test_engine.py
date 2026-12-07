"""Fill and exit rules on hand-built bars."""
from datetime import date, datetime, time, timedelta

import pytest

from app.backtest.engine import ExitOverride, InstrumentCfg, RunCfg, Signal, Strategy, run
from app.backtest.market import Market
from app.data.symbols import UNDERLYINGS

D = date(2026, 6, 1)


def market(ohlc):
    bars = []
    t = datetime.combine(D, time(9, 15))
    for i, (o, h, l, c) in enumerate(ohlc):
        bars.append(dict(t=t + timedelta(minutes=5 * i), d=D, o=o, h=h, l=l, c=c, v=0, atr=10.0, vwap=c))
    return Market(u=UNDERLYINGS["NIFTY"], res="5", bars=bars, days={D: list(range(len(bars)))}, dlist=[D],
                  prev={}, has_fut=False, expiries=[date(2026, 6, 2)])


class OneShot(Strategy):
    needs_prev_day = False

    def __init__(self, at, sig):
        super().__init__(None)
        self.at, self.sig = at, sig

    def on_bar(self, m, d, idx, k, st):
        return self.sig if k == self.at else None


def go(ohlc, at, sig, **kw):
    cfg = RunCfg(instrument=InstrumentCfg(kind="index"), **kw)
    return run(market(ohlc), OneShot(at, sig), cfg, store=None)


FLAT = [(100, 101, 99, 100)] * 80


def test_next_open_target_and_r():
    bars = [(100, 101, 99, 100), (100, 103, 99.5, 102), (102, 112, 101, 111)] + FLAT
    (t,) = go(bars, 0, Signal(+1, stop=95, target=110))
    assert t["entry"] == 100 and t["exit"] == 110 and t["reason"] == "target"
    assert t["R"] == pytest.approx(2.0)


def test_stop_wins_when_bar_touches_both():
    bars = [(100, 101, 99, 100), (100, 100.5, 99.5, 100), (100, 111, 94, 100)] + FLAT
    (t,) = go(bars, 0, Signal(+1, stop=95, target=110))
    assert t["reason"] == "stop" and t["exit"] == 95


def test_gap_through_stop_fills_at_open():
    bars = [(100, 101, 99, 100), (100, 101, 99, 100), (90, 91, 88, 89)] + FLAT
    (t,) = go(bars, 0, Signal(+1, stop=95, target=110))
    assert t["exit"] == 90 and t["R"] == pytest.approx(-2.0)


def test_at_price_stop_same_bar_target_only_next_bar():
    bars = [(100, 101, 99, 100), (100, 112, 99, 101), (101, 113, 100, 112)] + FLAT
    (t,) = go(bars, 1, Signal(+1, stop=95, target=110, mode="at_price", price=100.5))
    assert t["entry"] == 100.5 and t["reason"] == "target"
    assert t["t_out"].time() == time(9, 25)             # not on the entry bar
    bars = [(100, 101, 99, 100), (100, 101, 94, 96)] + FLAT
    (t,) = go(bars, 1, Signal(+1, stop=95, mode="at_price", price=100.5))
    assert t["reason"] == "stop" and t["exit"] == 95 and t["t_out"].time() == time(9, 20)


def test_close_entry_and_flat_time():
    (t,) = go(FLAT, 2, Signal(-1, stop=105, mode="close"))
    assert t["entry"] == 100 and t["reason"] == "time" and t["t_out"].time() == time(15, 10)


def test_exit_override_rr_and_time():
    bars = [(100, 101, 99, 100), (100, 103, 99.5, 102), (102, 112, 101, 111)] + FLAT
    (t,) = go(bars, 0, Signal(+1, stop=95, target=110), exit=ExitOverride(mode="rr", rr=1.0))
    assert t["exit"] == 105 and t["reason"] == "target"
    (t,) = go(bars, 0, Signal(+1, stop=95, target=110), exit=ExitOverride(mode="time"))
    assert t["reason"] == "time"


def test_one_position_at_a_time_and_daily_cap():
    class Every(Strategy):
        needs_prev_day = False
        def on_bar(self, m, d, idx, k, st):
            return Signal(+1, stop=90, target=100.5)
    bars = [(100, 101, 99, 100)] * 30
    cfg = RunCfg(instrument=InstrumentCfg(kind="index"), max_trades_per_day=3)
    tr = run(market(bars), Every(None), cfg, store=None)
    assert len(tr) == 3
    assert all(a["t_out"] < b["t_in"] for a, b in zip(tr, tr[1:]))
