"""Option pricing, strike/expiry selection and Indian F&O charges.

Charges (per round trip, NSE, discount broker; check against your broker's
contract note): brokerage Rs 20 an order, STT on the sell side (options 0.15% of
premium, futures 0.05% of value, rates from 1 Apr 2026), exchange transaction
charges, SEBI fee, stamp duty on the buy side, 18% GST on brokerage + exchange +
SEBI.
"""
from __future__ import annotations

import math
from datetime import date, datetime, time

RATE = 0.065

BROKERAGE_PER_ORDER = 20.0
OPT_STT_SELL = 0.0015
OPT_EXCH = 0.0003503
FUT_STT_SELL = 0.0005
FUT_EXCH = 0.0000173
SEBI = 10e-7
OPT_STAMP_BUY = 0.00003
FUT_STAMP_BUY = 0.00002
GST = 0.18


def option_charges(buy: float, sell: float, qty: int) -> float:
    vb, vs = buy * qty, sell * qty
    brok = 2 * BROKERAGE_PER_ORDER
    exch = OPT_EXCH * (vb + vs)
    sebi = SEBI * (vb + vs)
    return brok + OPT_STT_SELL * vs + exch + sebi + OPT_STAMP_BUY * vb + GST * (brok + exch + sebi)


def future_charges(buy: float, sell: float, qty: int) -> float:
    vb, vs = buy * qty, sell * qty
    brok = 2 * BROKERAGE_PER_ORDER
    exch = FUT_EXCH * (vb + vs)
    sebi = SEBI * (vb + vs)
    return brok + FUT_STT_SELL * vs + exch + sebi + FUT_STAMP_BUY * vb + GST * (brok + exch + sebi)


def _ncdf(x):
    return 0.5 * (1 + math.erf(x / math.sqrt(2)))


def bs(S: float, K: float, T: float, cp: str, iv: float) -> float:
    if T <= 0:
        return max(0.0, (S - K) if cp == "CE" else (K - S))
    s = iv * math.sqrt(T)
    d1 = (math.log(S / K) + (RATE + iv * iv / 2) * T) / s
    d2 = d1 - s
    if cp == "CE":
        return S * _ncdf(d1) - K * math.exp(-RATE * T) * _ncdf(d2)
    return K * math.exp(-RATE * T) * _ncdf(-d2) - S * _ncdf(-d1)


def tyears(t: datetime, exp: date) -> float:
    end = datetime.combine(exp, time(15, 30))
    return max((end - t).total_seconds(), 0) / (365 * 86400)


def pick_expiry(d: date, expiries: list[date], mode: str) -> date:
    """nearest: first expiry after today; nearest_incl_today: today's if it is an
    expiry day; next: the one after nearest."""
    if not expiries:
        raise ValueError("No option expiry calendar stored; refresh expiries from Fyers first")
    if mode == "nearest_incl_today":
        return next((e for e in expiries if e >= d), expiries[-1])
    after = [e for e in expiries if e > d]
    if not after:
        return expiries[-1]
    if mode == "next" and len(after) > 1:
        return after[1]
    return after[0]


def pick_strike(S: float, t: datetime, exp: date, cp: str, mode: str, steps: int, premium: float,
                step: int, iv: float) -> float:
    atm = round(S / step) * step
    if mode == "atm":
        return atm
    if mode in ("itm", "otm"):
        sign = 1 if (mode == "otm") == (cp == "CE") else -1
        return atm + sign * steps * step
    # by premium: OTM strike whose model premium is nearest the target
    T = tyears(t, exp)
    best = None
    for n in range(0, 40):
        K = atm + step * n if cp == "CE" else atm - step * n
        p = bs(S, K, T, cp, iv)
        if best is None or abs(p - premium) < abs(best[1] - premium):
            best = (K, p)
        if p < premium * 0.5:
            break
    return best[0]
