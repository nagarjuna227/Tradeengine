import math
from datetime import date, datetime

import pytest

from app.backtest import pricing
from app.data.symbols import UNDERLYINGS, future_symbol, option_symbol

NIFTY = UNDERLYINGS["NIFTY"]
EXP = [date(2026, 11, 17), date(2026, 11, 23), date(2026, 12, 1), date(2026, 12, 8), date(2026, 12, 29)]


def test_option_symbols_weekly_and_monthly():
    assert option_symbol(NIFTY, 25500, "PE", date(2026, 12, 8), EXP) == "NSE:NIFTY26D0825500PE"
    assert option_symbol(NIFTY, 25800, "PE", date(2026, 11, 23), EXP) == "NSE:NIFTY26NOV25800PE"
    assert option_symbol(NIFTY, 25850, "CE", date(2026, 12, 1), EXP) == "NSE:NIFTY26D0125850CE"


def test_future_symbol_rolls_after_monthly_expiry():
    assert future_symbol(NIFTY, date(2026, 12, 7), EXP) == "NSE:NIFTY26DECFUT"
    assert future_symbol(NIFTY, date(2026, 11, 23), EXP) == "NSE:NIFTY26DECFUT"
    assert future_symbol(NIFTY, date(2026, 11, 20), EXP) == "NSE:NIFTY26NOVFUT"


def test_expiry_selection():
    assert pricing.pick_expiry(date(2026, 12, 1), EXP, "nearest") == date(2026, 12, 8)
    assert pricing.pick_expiry(date(2026, 12, 1), EXP, "nearest_incl_today") == date(2026, 12, 1)
    assert pricing.pick_expiry(date(2026, 12, 1), EXP, "next") == date(2026, 12, 29)


def test_strike_selection():
    t = datetime(2026, 12, 2, 10, 0)
    e = date(2026, 12, 8)
    assert pricing.pick_strike(25012, t, e, "CE", "atm", 0, 0, 50, .13) == 25000
    assert pricing.pick_strike(25012, t, e, "CE", "itm", 2, 0, 50, .13) == 24900
    assert pricing.pick_strike(25012, t, e, "PE", "itm", 2, 0, 50, .13) == 25100
    assert pricing.pick_strike(25012, t, e, "PE", "otm", 1, 0, 50, .13) == 24950
    k = pricing.pick_strike(25012, t, e, "CE", "premium", 0, 40, 50, .13)
    assert k > 25000 and abs(pricing.bs(25012, k, pricing.tyears(t, e), "CE", .13) - 40) < 25


def test_put_call_parity():
    S, K, T = 25000, 25100, 5 / 365
    c, p = pricing.bs(S, K, T, "CE", .15), pricing.bs(S, K, T, "PE", .15)
    assert c - p == pytest.approx(S - K * math.exp(-pricing.RATE * T), abs=1e-6)


def test_option_charges_known_value():
    # 1 lot (65) bought at 100, sold at 120
    ch = pricing.option_charges(100, 120, 65)
    vb, vs = 6500, 7800
    exch, sebi = 0.0003503 * (vb + vs), 1e-6 * (vb + vs)
    want = 40 + 0.0015 * vs + exch + sebi + 0.00003 * vb + 0.18 * (40 + exch + sebi)
    assert ch == pytest.approx(want)
    assert 60 < ch < 70          # ~Rs 65: Rs 40 brokerage + 11.7 STT + 5 exchange + GST


def test_lot_size_follows_contract_expiry():
    n, bn = UNDERLYINGS["NIFTY"], UNDERLYINGS["BANKNIFTY"]
    assert n.lot_for(date(2025, 12, 2)) == 75     # Dec 2025 weekly
    assert n.lot_for(date(2025, 12, 30)) == 75    # last 75-lot expiry (Dec monthly)
    assert n.lot_for(date(2026, 1, 6)) == 65      # first 65-lot weekly
    assert bn.lot_for(date(2025, 12, 30)) == 35 and bn.lot_for(date(2026, 1, 27)) == 30
