"""Minimal Fyers API v3 client (REST over httpx, no SDK).

Login is the standard OAuth "auth code" flow:
  1. login_url() -> the user signs in on Fyers in the browser
  2. Fyers redirects to FYERS_REDIRECT_URI with ?auth_code=...
  3. exchange_auth_code() swaps it for an access token, kept on the server
Fyers access tokens last for the trading day, so the login is repeated daily.
The token never reaches the browser.
"""
from __future__ import annotations

import hashlib
import json
import secrets
import threading
import time as _time
from datetime import date, datetime, timedelta, timezone

import httpx

from ..config import settings

IST = timezone(timedelta(hours=5, minutes=30))
INTRADAY_MAX_DAYS = 100     # Fyers limit per history request for minute resolutions
DAILY_MAX_DAYS = 366


class FyersError(RuntimeError):
    pass


class FyersAuthError(FyersError):
    pass


class _RateLimiter:
    """Fyers allows ~10 requests/s and 200/min; stay well under both."""

    def __init__(self, per_second: float = 5, per_minute: int = 150):
        self.min_gap = 1 / per_second
        self.per_minute = per_minute
        self.stamps: list[float] = []
        self.lock = threading.Lock()

    def wait(self):
        with self.lock:
            now = _time.monotonic()
            self.stamps = [s for s in self.stamps if now - s < 60]
            if len(self.stamps) >= self.per_minute:
                _time.sleep(60 - (now - self.stamps[0]) + 0.05)
            if self.stamps and now - self.stamps[-1] < self.min_gap:
                _time.sleep(self.min_gap - (now - self.stamps[-1]))
            self.stamps.append(_time.monotonic())


class TokenStore:
    def __init__(self, path):
        self.path = path

    def load(self) -> dict | None:
        try:
            return json.loads(self.path.read_text())
        except (FileNotFoundError, json.JSONDecodeError):
            return None

    def save(self, token: str):
        self.path.write_text(json.dumps(dict(access_token=token, issued_at=datetime.now(IST).isoformat())))

    def clear(self):
        self.path.unlink(missing_ok=True)

    def current(self) -> str | None:
        """Token issued today (IST), else None: Fyers tokens do not survive the day."""
        t = self.load()
        if not t:
            return None
        if datetime.fromisoformat(t["issued_at"]).astimezone(IST).date() != datetime.now(IST).date():
            return None
        return t["access_token"]


class FyersClient:
    def __init__(self):
        self.tokens = TokenStore(settings.token_path)
        self.rl = _RateLimiter()
        self._state: str | None = None
        self.http = httpx.Client(base_url=settings.fyers_api_base, timeout=30)

    # ------------------------------------------------------------------ auth
    def login_url(self) -> str:
        if not settings.fyers_configured:
            raise FyersAuthError("FYERS_APP_ID and FYERS_SECRET_KEY are not set in backend/.env")
        self._state = secrets.token_urlsafe(16)
        q = httpx.QueryParams(client_id=settings.fyers_app_id, redirect_uri=settings.fyers_redirect_uri,
                              response_type="code", state=self._state)
        return f"{settings.fyers_api_base}/api/v3/generate-authcode?{q}"

    def exchange_auth_code(self, auth_code: str, state: str | None):
        if self._state and state != self._state:
            raise FyersAuthError("Login state did not match; start the login again")
        app_hash = hashlib.sha256(f"{settings.fyers_app_id}:{settings.fyers_secret_key}".encode()).hexdigest()
        r = self.http.post("/api/v3/validate-authcode",
                           json=dict(grant_type="authorization_code", appIdHash=app_hash, code=auth_code))
        body = r.json()
        if body.get("s") != "ok" or not body.get("access_token"):
            raise FyersAuthError(f"Fyers refused the login: {body.get('message', body)}")
        self.tokens.save(body["access_token"])
        self._state = None

    def logout(self):
        self.tokens.clear()

    def _headers(self) -> dict:
        tok = self.tokens.current()
        if not tok:
            raise FyersAuthError("Not logged in to Fyers today")
        return {"Authorization": f"{settings.fyers_app_id}:{tok}"}

    def _get(self, path: str, params: dict) -> dict:
        self.rl.wait()
        r = self.http.get(path, params=params, headers=self._headers())
        try:
            body = r.json()
        except ValueError:
            raise FyersError(f"Fyers returned HTTP {r.status_code}")
        if r.status_code in (401, 403) or body.get("code") in (-8, -15, -16, -17):
            self.tokens.clear()
            raise FyersAuthError(f"Fyers session expired: {body.get('message', '')}")
        if body.get("s") not in ("ok", "no_data"):
            raise FyersError(body.get("message") or str(body))
        return body

    def profile(self) -> dict:
        return self._get("/api/v3/profile", {})

    def status(self) -> dict:
        out = dict(configured=settings.fyers_configured, logged_in=False, name=None)
        if not settings.fyers_configured or not self.tokens.current():
            return out
        try:
            p = self.profile().get("data", {})
            out.update(logged_in=True, name=p.get("name") or p.get("fy_id"))
        except FyersError:
            pass
        return out

    # ------------------------------------------------------------------ data
    def history(self, symbol: str, resolution: str, start: date, end: date, cont_flag: bool = False):
        """All candles [ts, o, h, l, c, v] from start..end, split into requests Fyers accepts."""
        span = DAILY_MAX_DAYS if resolution.upper() in ("D", "1D") else INTRADAY_MAX_DAYS
        out, a = [], start
        while a <= end:
            b = min(end, a + timedelta(days=span - 1))
            p = dict(symbol=symbol, resolution=resolution, date_format="1",
                     range_from=a.isoformat(), range_to=b.isoformat())
            if cont_flag:
                p["cont_flag"] = "1"
            out += self._get("/data/history", p).get("candles", [])
            a = b + timedelta(days=1)
        return out

    def option_expiries(self, symbol: str = "NSE:NIFTY50-INDEX") -> list[date]:
        body = self._get("/data/options-chain-v3", dict(symbol=symbol, strikecount=1))
        out = []
        for e in body.get("data", {}).get("expiryData", []):
            out.append(datetime.strptime(e["date"], "%d-%m-%Y").date())
        return sorted(set(out))


fyers = FyersClient()
