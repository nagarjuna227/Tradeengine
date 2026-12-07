import hashlib
import json

import httpx
import pytest

from app.config import settings
from app.fyers import client as fc
from app.main import app


class _Api:
    """Sync wrapper over httpx's ASGI transport (TestClient breaks on httpx>=0.28 with older Starlette)."""

    def _call(self, method, url, **kw):
        import anyio

        async def go():
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t") as c:
                return await c.request(method, url, **kw)
        return anyio.run(go)

    def get(self, url, **kw):
        return self._call("GET", url, **kw)

    def post(self, url, **kw):
        return self._call("POST", url, **kw)


@pytest.fixture()
def api(store):
    return _Api()


def test_health_and_strategy_catalog(api):
    assert api.get("/api/health").json()["ok"]
    cat = api.get("/api/strategies").json()
    keys = {s["key"] for s in cat}
    assert keys == {"rea_agent", "orb_volume", "gap_fade", "first_red_bar", "custom_script"}
    orb = next(s for s in cat if s["key"] == "orb_volume")
    assert "volume_mult" in orb["params_schema"]["properties"]


def test_backtest_errors_are_400(api):
    r = api.post("/api/backtest", json=dict(strategy="nope"))
    assert r.status_code == 400
    r = api.post("/api/backtest", json=dict(strategy="orb_volume"))
    assert r.status_code == 400 and "download" in r.json()["detail"]
    r = api.post("/api/backtest", json=dict(strategy="orb_volume", params=dict(rr=-1)))
    assert r.status_code == 400


def test_download_requires_login(api, monkeypatch):
    monkeypatch.setattr(fc.fyers, "status", lambda: dict(configured=True, logged_in=False))
    r = api.post("/api/data/download", json=dict(start="2026-01-01", end="2026-02-01"))
    assert r.status_code == 401


def test_login_flow_with_mocked_fyers(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "fyers_app_id", "APP-100")
    monkeypatch.setattr(settings, "fyers_secret_key", "SECRET")
    seen = {}

    def handler(req: httpx.Request):
        if req.url.path == "/api/v3/validate-authcode":
            body = json.loads(req.content)
            seen["hash"] = body["appIdHash"]
            return httpx.Response(200, json=dict(s="ok", access_token="TOKEN"))
        if req.url.path == "/data/history":
            seen["auth"] = req.headers["Authorization"]
            return httpx.Response(200, json=dict(s="ok", candles=[[1, 1, 1, 1, 1, 1]]))
        return httpx.Response(404, json={})

    c = fc.FyersClient()
    c.tokens = fc.TokenStore(tmp_path / "tok.json")
    c.http = httpx.Client(base_url="https://x", transport=httpx.MockTransport(handler))
    url = c.login_url()
    assert "client_id=APP-100" in url and "state=" in url
    state = httpx.URL(url).params["state"]
    with pytest.raises(fc.FyersAuthError):
        c.exchange_auth_code("code", "wrong-state")
    c.exchange_auth_code("code", state)
    assert seen["hash"] == hashlib.sha256(b"APP-100:SECRET").hexdigest()
    rows = c.history("NSE:NIFTY50-INDEX", "5", __import__("datetime").date(2026, 1, 1),
                     __import__("datetime").date(2026, 6, 30))
    assert len(rows) == 2                       # 181 days -> two requests of <= 100 days
    assert seen["auth"] == "APP-100:TOKEN"


NSE_CSV = (
    "SYMBOL,NAME OF COMPANY, SERIES, DATE OF LISTING, PAID UP VALUE, MARKET LOT, ISIN NUMBER, FACE VALUE\n"
    "TCS,Tata Consultancy Services Limited,EQ,25-AUG-2004,1,1,INE467B01029,1\n"
    "21STCENMGM,21st Century Management Services Limited,BE,03-MAY-1995,10,1,INE253B01015,10\n"
    "SOMEGS,Some Gov Security,GS,01-JAN-2020,100,1,IN0000000000,100\n"
)


def test_nse_symbols_downloads_then_falls_back_to_cache(api, tmp_path, monkeypatch):
    from app.data import nse_list
    monkeypatch.setattr(nse_list, "CACHE", tmp_path / "nse.csv")
    monkeypatch.setattr(nse_list, "_download", lambda: NSE_CSV)
    body = api.get("/api/symbols/nse").json()
    assert body["count"] == 2 and body["note"] is None           # GS (govt securities) dropped
    assert [s["symbol"] for s in body["symbols"]] == ["21STCENMGM", "TCS"]
    assert body["symbols"][1] == dict(symbol="TCS", name="Tata Consultancy Services Limited", series="EQ")

    def fail():
        raise httpx.ConnectError("offline")
    monkeypatch.setattr(nse_list, "_download", fail)
    body = api.get("/api/symbols/nse?refresh=true").json()        # NSE down: the cached copy is served
    assert body["count"] == 2 and "cached" in body["note"]


def test_nse_symbols_with_no_cache_and_no_network_is_502(api, tmp_path, monkeypatch):
    from app.data import nse_list
    monkeypatch.setattr(nse_list, "CACHE", tmp_path / "missing.csv")

    def fail():
        raise httpx.ConnectError("offline")
    monkeypatch.setattr(nse_list, "_download", fail)
    assert api.get("/api/symbols/nse").status_code == 502


def test_chart_candles(api, monkeypatch):
    monkeypatch.setattr(fc.fyers, "history", lambda *a, **k: [[1796183100, 1.0, 2.0, 0.5, 1.5, 10]])
    r = api.get("/api/chart/candles", params=dict(symbol="NSE:TCS-EQ", res="5", days=3))
    assert r.json() == [dict(time=1796183100, open=1.0, high=2.0, low=0.5, close=1.5, volume=10)]
    assert api.get("/api/chart/candles", params=dict(symbol="javascript:x")).status_code == 422

    def logged_out(*a, **k):
        raise fc.FyersAuthError("Not logged in to Fyers today")
    monkeypatch.setattr(fc.fyers, "history", logged_out)
    assert api.get("/api/chart/candles", params=dict(symbol="NSE:TCS-EQ")).status_code == 401
