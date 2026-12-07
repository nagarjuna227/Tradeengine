"""The list of NSE equities, from NSE's own EQUITY_L.csv, cached on disk for a day.

NSE refuses requests without a browser-like User-Agent. If the download fails the
last cached copy is served (with its date), so the symbol search keeps working
offline.
"""
from __future__ import annotations

import csv
import io
import time
from datetime import datetime

import httpx

from ..config import settings

URL = "https://archives.nseindia.com/content/equities/EQUITY_L.csv"
CACHE = settings.data_dir / "nse_equity_list.csv"
MAX_AGE_S = 24 * 3600
SERIES = {"EQ", "BE", "BZ"}          # rolling settlement, trade-to-trade (BE / BZ)
_HEADERS = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) "
                          "Chrome/120.0 Safari/537.36", "Accept": "text/csv,*/*"}


class NseListError(RuntimeError):
    pass


def _download() -> str:
    r = httpx.get(URL, headers=_HEADERS, timeout=20, follow_redirects=True)
    r.raise_for_status()
    text = r.text
    if not text.startswith("SYMBOL,"):
        raise NseListError("NSE did not return the equity list")
    return text


def parse(text: str) -> list[dict]:
    rows = csv.reader(io.StringIO(text))
    header = [h.strip().upper() for h in next(rows)]
    i_sym, i_name, i_ser = header.index("SYMBOL"), header.index("NAME OF COMPANY"), header.index("SERIES")
    out = []
    for r in rows:
        if len(r) <= i_ser:
            continue
        ser = r[i_ser].strip().upper()
        if ser in SERIES:
            out.append(dict(symbol=r[i_sym].strip().upper(), name=r[i_name].strip(), series=ser))
    return sorted(out, key=lambda x: x["symbol"])


def nse_equities(refresh: bool = False) -> dict:
    fresh = CACHE.exists() and time.time() - CACHE.stat().st_mtime < MAX_AGE_S
    note = None
    if refresh or not fresh:
        try:
            CACHE.write_text(_download(), encoding="utf-8")
        except (httpx.HTTPError, NseListError) as e:
            if not CACHE.exists():
                raise NseListError(f"Could not download the NSE equity list: {e}")
            note = f"NSE download failed ({e}); using the cached list"
    updated = datetime.fromtimestamp(CACHE.stat().st_mtime).isoformat(timespec="seconds")
    symbols = parse(CACHE.read_text(encoding="utf-8"))
    return dict(updated=updated, count=len(symbols), note=note, symbols=symbols)
