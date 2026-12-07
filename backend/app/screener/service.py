"""Swing screener: strategy cards scanned, backtested and forward tested on NSE daily bars.

The engine is the MIT-licensed marketfeed screener, copied into ./marketfeed and run as a
command-line tool in a background thread (the data download takes about a minute). This
module only starts those runs and reads the JSON files they write:

  <home>/strategies/NAME.json            the cards (seeded from ./strategies on first use)
  <home>/runs/NAME/<date>/scan.json      the latest screen: funnel, trade plans, news
  <home>/backtests/NAME-<stamp>/summary.json
  <home>/forward/NAME/status.json        the frozen forward test

<home> is settings.screener_home (SCREENER_HOME in backend/.env), by default backend/var/screener.
Nothing here places an order.
"""
from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import sys
import threading
from datetime import datetime
from pathlib import Path

from ..config import settings
from ..data.store import IST

ENGINE_DIR = Path(__file__).resolve().parent / "marketfeed"
SEED_DIR = Path(__file__).resolve().parent / "strategies"
NAME_RE = re.compile(r"^[a-z0-9_]{1,64}$")
STEPS = ("data", "backtest", "scan")
MAX_LOG_LINES = 400


class ScreenerError(RuntimeError):
    pass


class NotFound(ScreenerError):
    pass


def home() -> Path:
    h = settings.screener_home or settings.data_dir / "screener"
    (h / "strategies").mkdir(parents=True, exist_ok=True)
    return h


def seed_cards() -> None:
    """Copy the bundled cards into the workspace, never over a card that is already there."""
    dest = home() / "strategies"
    for src in SEED_DIR.glob("*.json"):
        if not (dest / src.name).exists():
            shutil.copyfile(src, dest / src.name)


def _check_name(name: str) -> Path:
    if not NAME_RE.match(name):
        raise NotFound(f"no strategy called {name!r}")
    seed_cards()
    p = home() / "strategies" / f"{name}.json"
    if not p.exists():
        raise NotFound(f"no strategy called {name!r}")
    return p


def _read_json(p: Path):
    try:
        return json.loads(p.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


# ------------------------------------------------------------------ reading results
def _latest_scan_dir(name: str) -> Path | None:
    d = home() / "runs" / name
    if not d.exists():
        return None
    runs = sorted(x for x in d.iterdir() if x.is_dir() and (x / "scan.json").exists() and re.match(r"^\d{4}-\d{2}-\d{2}", x.name))
    return runs[-1] if runs else None


def _latest_backtest_dir(name: str) -> Path | None:
    d = home() / "backtests"
    if not d.exists():
        return None
    pat = re.compile(rf"^{re.escape(name)}-\d{{8}}-\d{{4}}$")
    runs = sorted(x for x in d.iterdir() if x.is_dir() and pat.match(x.name) and (x / "summary.json").exists())
    return runs[-1] if runs else None


def _rules_text(card: dict) -> dict:
    entry, ex = card.get("entry") or {}, card.get("exit") or {}
    f = card.get("filters") or {}
    rr = f.get("regime_risk") or {}
    gate = None
    if f.get("regime"):
        gate = "new trades only when the market is " + " or ".join(
            k for k in ("bullish", "neutral", "bearish") if rr.get(k, 1) > 0) if rr else "regime gate on"
    return dict(when=entry.get("when", []), order=entry.get("order"), price=entry.get("price"),
                valid_bars=entry.get("valid_bars"), stop=card.get("stop"), target=card.get("target"),
                exit_when=ex.get("exit_when"), breakeven_at_r=ex.get("breakeven_at_r"), time_bars=ex.get("time_bars"),
                gate=gate, score=entry.get("score"))


def list_cards() -> list[dict]:
    seed_cards()
    out = []
    for p in sorted((home() / "strategies").glob("*.json")):
        if p.name.startswith("_"):
            continue
        card = _read_json(p)
        if not card:
            continue
        name = p.stem
        scan_dir, bt_dir = _latest_scan_dir(name), _latest_backtest_dir(name)
        bt = _read_json(bt_dir / "summary.json") if bt_dir else None
        fwd = _read_json(home() / "forward" / name / "meta.json")
        out.append(dict(
            name=name, title=card.get("title") or name, description=card.get("description", ""),
            universe=card.get("universe"), timeframe=card.get("timeframe"), capital=card.get("capital", {}),
            rules=_rules_text(card),
            last_scan=scan_dir.name if scan_dir else None,
            last_backtest=bt_dir.name if bt_dir else None,
            verdict=(bt or {}).get("verdict"),
            forward_since=(fwd or {}).get("start"),
        ))
    return out


def _news_brief(news: dict | None, sym: str) -> dict | None:
    st = ((news or {}).get("stocks") or {}).get(sym)
    if not st:
        return None
    filings = [dict(subject=f.get("subject"), time=f.get("time_ist"), link=f.get("link"), tags=f.get("tags", []),
                    important=bool(f.get("important")))
               for f in st.get("filings", []) if not f.get("routine")][:5]
    heads = [dict(title=h.get("title"), publisher=h.get("publisher"), time=h.get("time_ist") or h.get("date"),
                  link=h.get("link")) for h in st.get("headlines", [])][:4]
    return dict(filings=filings, headlines=heads)


def get_scan(name: str) -> dict | None:
    _check_name(name)
    d = _latest_scan_dir(name)
    if not d:
        return None
    s = _read_json(d / "scan.json") or {}
    news = s.get("news")
    plans = []
    for c in s.get("candidates", []):
        c = {k: v for k, v in c.items() if k != "chart"}
        c["news"] = _news_brief(news, c["symbol"])
        plans.append(c)
    total = None
    near = []
    for w in s.get("watchlist", []):
        total = w.get("rules_total")
        if total and w.get("rules_true") == total - 1:
            near.append({k: v for k, v in w.items() if k != "chart"})
    near.sort(key=lambda w: -(w.get("rs_rank") or 0))
    regime = s.get("regime") or {}
    return dict(
        date=d.name, asof=s.get("asof"), generated=s.get("generated"), title=s.get("title"),
        universe_label=s.get("universe_label"), timeframe=s.get("timeframe"),
        regime={k: regime.get(k) for k in ("state", "label", "risk_multiplier", "facts", "gate", "close", "sma50",
                                            "sma200", "breadth50", "breadth200", "vix")},
        layers=s.get("layers", []), plans=plans, near_misses=near[:20], warnings=s.get("warnings", []),
        profile=s.get("profile"), news_checked=(news or {}).get("checked"),
    )


def get_backtest(name: str) -> dict | None:
    _check_name(name)
    d = _latest_backtest_dir(name)
    if not d:
        return None
    b = _read_json(d / "summary.json") or {}
    b.pop("profile", None)
    b["id"] = d.name
    return b


def get_forward(name: str) -> dict | None:
    _check_name(name)
    d = home() / "forward" / name
    meta = _read_json(d / "meta.json")
    if not meta:
        return None
    return dict(meta=meta, status=_read_json(d / "status.json"))


# ------------------------------------------------------------------ running the engine
class _Jobs:
    def __init__(self):
        self.lock = threading.Lock()
        self.jobs: dict[int, dict] = {}
        self.next_id = 1
        self.busy: dict[str, int] = {}     # strategy -> running job id

    def view(self, job: dict) -> dict:
        return {k: v for k, v in job.items() if k != "proc"}


JOBS = _Jobs()


def _cli(*args: str) -> list[str]:
    return [sys.executable, str(ENGINE_DIR / "screener.py"), "--home", str(home()), *args]


def _env() -> dict:
    env = dict(os.environ)
    env["PYTHONIOENCODING"] = "utf-8"
    env["PYTHONUTF8"] = "1"
    env["PYTHONUNBUFFERED"] = "1"     # progress lines reach the job log as they are printed
    return env


def run_cli(*args: str, timeout: int = 120) -> str:
    """A quick engine command (card show, forward start), run in the request."""
    r = subprocess.run(_cli(*args), cwd=ENGINE_DIR, env=_env(), capture_output=True, text=True,
                       encoding="utf-8", errors="replace", timeout=timeout)
    out = (r.stdout + r.stderr).strip()
    if r.returncode != 0:
        raise ScreenerError(out.splitlines()[-1] if out else f"engine exited {r.returncode}")
    return out


def card_text(name: str) -> str:
    _check_name(name)
    return run_cli("card", "show", name)


def forward_start(name: str, restart: bool = False) -> str:
    _check_name(name)
    args = ["forward", "start", "--strategy", name] + (["--restart"] if restart else [])
    return run_cli(*args)


def start_run(name: str, steps: list[str], news: bool = True) -> dict:
    _check_name(name)
    steps = [s for s in STEPS if s in steps]
    if not steps:
        raise ScreenerError(f"pick at least one step of {', '.join(STEPS)}")
    with JOBS.lock:
        running = JOBS.busy.get(name)
        if running is not None:
            raise ScreenerError(f"{name} is already running (job {running})")
        jid = JOBS.next_id
        JOBS.next_id += 1
        job = dict(id=jid, strategy=name, steps=steps, step=None, status="running", log=[], error=None,
                   started=datetime.now(IST).isoformat(timespec="seconds"), finished=None)
        JOBS.jobs[jid] = job
        JOBS.busy[name] = jid
    threading.Thread(target=_run, args=(job, news), daemon=True).start()
    return JOBS.view(job)


def _run(job: dict, news: bool) -> None:
    name = job["strategy"]
    try:
        for step in job["steps"]:
            job["step"] = step
            args = [step, "--strategy", name]
            if step == "scan" and not news:
                args.append("--no-news")
            job["log"].append(f"$ screener {' '.join(args)}")
            proc = subprocess.Popen(_cli(*args), cwd=ENGINE_DIR, env=_env(), stdout=subprocess.PIPE,
                                    stderr=subprocess.STDOUT, text=True, encoding="utf-8", errors="replace")
            for line in proc.stdout:
                line = line.rstrip()
                if line:
                    job["log"].append(line)
                    del job["log"][:-MAX_LOG_LINES]
            if proc.wait() != 0:
                raise ScreenerError(f"{step} failed: {job['log'][-1] if job['log'] else 'no output'}")
        job["status"] = "done"
    except Exception as e:  # noqa: BLE001 - reported to the UI
        job["status"] = "failed"
        job["error"] = str(e)
    finally:
        job["step"] = None
        job["finished"] = datetime.now(IST).isoformat(timespec="seconds")
        with JOBS.lock:
            JOBS.busy.pop(name, None)


def get_job(jid: int) -> dict:
    job = JOBS.jobs.get(jid)
    if not job:
        raise NotFound(f"no job {jid}")
    return JOBS.view(job)


def list_jobs(name: str | None = None) -> list[dict]:
    jobs = [JOBS.view(j) for j in JOBS.jobs.values() if name is None or j["strategy"] == name]
    return sorted(jobs, key=lambda j: -j["id"])[:20]
