"""Download history from Fyers into the store, and import existing JSON files."""
from __future__ import annotations

import glob
import json
import os
import re
from datetime import date

from ..fyers.client import fyers
from .store import get_store
from .symbols import UNDERLYINGS, future_symbol


def download(symbol: str, res: str, start: date, end: date) -> int:
    """symbol may be a Fyers symbol or an underlying's continuous-future key."""
    store = get_store()
    u = next((x for x in UNDERLYINGS.values() if x.cont_fut == symbol), None)
    if u:  # continuous future: ask for the current month contract with cont_flag
        fs = future_symbol(u, end, store.expiries(u.key))
        rows = fyers.history(fs, res, start, end, cont_flag=True)
    else:
        rows = fyers.history(symbol, res, start, end)
    return store.upsert(symbol, res, rows)


def refresh_expiries(underlying: str = "NIFTY") -> int:
    u = UNDERLYINGS[underlying]
    days = fyers.option_expiries(u.spot)
    get_store().add_expiries(u.key, days)
    return len(days)


def import_research_dir(path: str) -> dict:
    """Import the Nifty research folder: spot_5m_*.json, fut_5m_*.json,
    opt_<SYMBOL>_<DATE>.json and expiries.json."""
    store = get_store()
    u = UNDERLYINGS["NIFTY"]
    n = dict(spot=0, fut=0, options=0, expiries=0)
    for f in glob.glob(os.path.join(path, "spot_5m_*.json")):
        n["spot"] += store.upsert(u.spot, "5", json.load(open(f))["candles"])
    for f in glob.glob(os.path.join(path, "fut_5m_*.json")):
        n["fut"] += store.upsert(u.cont_fut, "5", json.load(open(f))["candles"])
    for f in glob.glob(os.path.join(path, "opt_*_*.json")):
        m = re.match(r"opt_(.+)_\d{4}-\d{2}-\d{2}\.json$", os.path.basename(f))
        if m:
            n["options"] += store.upsert("NSE:" + m.group(1), "5", json.load(open(f))["candles"])
    ej = os.path.join(path, "expiries.json")
    if os.path.exists(ej):
        days = [date.fromisoformat(x) for x in json.load(open(ej))["options"]]
        store.add_expiries("NIFTY", days)
        n["expiries"] = len(days)
    return n
