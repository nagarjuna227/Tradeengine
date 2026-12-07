"""SQLite candle store. One row per (symbol, resolution, bar start). Upserts, so
re-downloading an overlapping range is safe."""
from __future__ import annotations

import sqlite3
import threading
from contextlib import contextmanager
from datetime import date, datetime, time, timedelta, timezone

from ..config import settings

IST = timezone(timedelta(hours=5, minutes=30))

SCHEMA = """
CREATE TABLE IF NOT EXISTS candles (
  symbol TEXT NOT NULL, res TEXT NOT NULL, ts INTEGER NOT NULL,
  o REAL NOT NULL, h REAL NOT NULL, l REAL NOT NULL, c REAL NOT NULL, v REAL NOT NULL DEFAULT 0,
  PRIMARY KEY (symbol, res, ts)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS expiries (
  underlying TEXT NOT NULL, d TEXT NOT NULL, PRIMARY KEY (underlying, d)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS jobs (
  id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT, detail TEXT, status TEXT,
  message TEXT, created TEXT, finished TEXT
);
"""


class Store:
    def __init__(self, path=None):
        self.path = str(path or settings.db_path)
        self._local = threading.local()
        with self.conn() as c:
            c.executescript(SCHEMA)

    @contextmanager
    def conn(self):
        if not getattr(self._local, "c", None):
            self._local.c = sqlite3.connect(self.path, check_same_thread=False)
            self._local.c.execute("PRAGMA journal_mode=WAL")
        c = self._local.c
        try:
            yield c
            c.commit()
        except Exception:
            c.rollback()
            raise

    # ------------------------------------------------------------- candles
    def upsert(self, symbol: str, res: str, candles) -> int:
        rows = [(symbol, res, int(x[0]), x[1], x[2], x[3], x[4], x[5] if len(x) > 5 and x[5] is not None else 0)
                for x in candles]
        with self.conn() as c:
            c.executemany("INSERT OR REPLACE INTO candles VALUES (?,?,?,?,?,?,?,?)", rows)
        return len(rows)

    def candles(self, symbol: str, res: str, start: date | None = None, end: date | None = None):
        q, a = "SELECT ts,o,h,l,c,v FROM candles WHERE symbol=? AND res=?", [symbol, res]
        if start:
            q += " AND ts>=?"; a.append(int(datetime.combine(start, time(0), IST).timestamp()))
        if end:
            q += " AND ts<?"; a.append(int(datetime.combine(end + timedelta(days=1), time(0), IST).timestamp()))
        with self.conn() as c:
            return c.execute(q + " ORDER BY ts", a).fetchall()

    def coverage(self):
        with self.conn() as c:
            rows = c.execute("SELECT symbol,res,COUNT(*),MIN(ts),MAX(ts) FROM candles GROUP BY symbol,res "
                             "ORDER BY symbol,res").fetchall()
        f = lambda ts: datetime.fromtimestamp(ts, IST).strftime("%Y-%m-%d %H:%M")
        return [dict(symbol=s, res=r, bars=n, first=f(a), last=f(b)) for s, r, n, a, b in rows]

    def has_bars(self, symbol: str, res: str, day: date) -> bool:
        return bool(self.candles(symbol, res, day, day))

    # ------------------------------------------------------------- expiries
    def add_expiries(self, underlying: str, days):
        with self.conn() as c:
            c.executemany("INSERT OR IGNORE INTO expiries VALUES (?,?)", [(underlying, d.isoformat()) for d in days])

    def expiries(self, underlying: str = "NIFTY") -> list[date]:
        with self.conn() as c:
            return [date.fromisoformat(r[0]) for r in
                    c.execute("SELECT d FROM expiries WHERE underlying=? ORDER BY d", (underlying,))]

    # ------------------------------------------------------------- jobs
    def job_start(self, kind: str, detail: str) -> int:
        with self.conn() as c:
            cur = c.execute("INSERT INTO jobs(kind,detail,status,created) VALUES (?,?,?,?)",
                            (kind, detail, "running", datetime.now(IST).isoformat(timespec="seconds")))
            return cur.lastrowid

    def job_end(self, jid: int, status: str, message: str):
        with self.conn() as c:
            c.execute("UPDATE jobs SET status=?, message=?, finished=? WHERE id=?",
                      (status, message, datetime.now(IST).isoformat(timespec="seconds"), jid))

    def jobs(self, limit: int = 20):
        with self.conn() as c:
            rows = c.execute("SELECT id,kind,detail,status,message,created,finished FROM jobs ORDER BY id DESC LIMIT ?",
                             (limit,)).fetchall()
        k = ("id", "kind", "detail", "status", "message", "created", "finished")
        return [dict(zip(k, r)) for r in rows]


_store: Store | None = None


def get_store() -> Store:
    global _store
    if _store is None:
        _store = Store()
    return _store
