"""Instrument definitions and Fyers symbol builders for index derivatives."""
from __future__ import annotations

from dataclasses import dataclass
from datetime import date, timedelta

MON = "JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC".split()
WEEKLY_MONTH_CODE = "123456789OND"


@dataclass(frozen=True)
class Underlying:
    key: str            # NIFTY
    name: str
    spot: str           # Fyers index symbol
    fut_root: str       # NSE:NIFTY -> NSE:NIFTY26DECFUT
    opt_root: str       # NSE:NIFTY -> NSE:NIFTY26D0825500PE
    lot: int
    strike_step: int
    cont_fut: str       # key the continuous future is stored under

    def lot_for(self, expiry: date) -> int:
        """Lot size of a contract expiring on `expiry` (NSE revises lots now and then;
        a revision applies to contracts by expiry, not by trade date)."""
        for last_expiry, lot in LOT_HISTORY.get(self.key, []):
            if expiry <= last_expiry:
                return lot
        return self.lot


# Older lot sizes, oldest first: (last expiry that used it, lot). NSE cut NIFTY 75 -> 65
# and BANKNIFTY 35 -> 30 for contracts expiring after the 30 Dec 2025 monthly expiry.
# Earlier revisions are not listed (no data before Dec 2025 is stored).
LOT_HISTORY: dict[str, list[tuple[date, int]]] = {
    "NIFTY": [(date(2025, 12, 30), 75)],
    "BANKNIFTY": [(date(2025, 12, 30), 35)],
}


UNDERLYINGS = {
    "NIFTY": Underlying("NIFTY", "NIFTY 50", "NSE:NIFTY50-INDEX", "NSE:NIFTY", "NSE:NIFTY", 65, 50, "NSE:NIFTY-CONTFUT"),
    "BANKNIFTY": Underlying("BANKNIFTY", "NIFTY BANK", "NSE:NIFTYBANK-INDEX", "NSE:BANKNIFTY", "NSE:BANKNIFTY", 30, 100,
                            "NSE:BANKNIFTY-CONTFUT"),
}


def by_spot(spot_symbol: str) -> Underlying | None:
    return next((u for u in UNDERLYINGS.values() if u.spot == spot_symbol), None)


def is_monthly(exp: date, expiries: list[date]) -> bool:
    """Last listed expiry of its month."""
    same = [e for e in expiries if (e.year, e.month) == (exp.year, exp.month)]
    if same:
        return exp == max(same)
    return (exp + timedelta(days=7)).month != exp.month


def option_symbol(u: Underlying, strike: float, cp: str, exp: date, expiries: list[date]) -> str:
    """Weekly NSE:NIFTY26D0825500PE; monthly NSE:NIFTY26DEC25500PE."""
    if is_monthly(exp, expiries):
        return f"{u.opt_root}{exp:%y}{MON[exp.month - 1]}{int(strike)}{cp}"
    return f"{u.opt_root}{exp:%y}{WEEKLY_MONTH_CODE[exp.month - 1]}{exp.day:02d}{int(strike)}{cp}"


def future_symbol(u: Underlying, on: date, expiries: list[date]) -> str:
    """Current-month future on a given day (rolls on/after the month's last expiry)."""
    monthly = sorted(e for e in expiries if is_monthly(e, expiries))
    exp = next((e for e in monthly if e > on), None)
    if exp is None:  # calendar unknown that far: assume this month's contract
        return f"{u.fut_root}{on:%y}{MON[on.month - 1]}FUT"
    return f"{u.fut_root}{exp:%y}{MON[exp.month - 1]}FUT"
