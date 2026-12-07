import os
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

RESEARCH_DATA = os.environ.get(
    "NIFTY_RESEARCH_DATA", r"D:\Market Feed Day Trader Skill\india-day-trader-skill\research\nifty_5_strategies\data")


@pytest.fixture()
def store(tmp_path, monkeypatch):
    """A fresh SQLite store, installed as the app-wide store."""
    from app.data import store as store_mod
    s = store_mod.Store(tmp_path / "test.db")
    monkeypatch.setattr(store_mod, "_store", s)
    return s


@pytest.fixture(scope="session")
def research_store(tmp_path_factory):
    if not os.path.isdir(RESEARCH_DATA):
        pytest.skip("Nifty research data folder not available")
    from app.data import store as store_mod
    from app.data.service import import_research_dir
    s = store_mod.Store(tmp_path_factory.mktemp("research") / "r.db")
    old = store_mod._store
    store_mod._store = s
    import_research_dir(RESEARCH_DATA)
    yield s
    store_mod._store = old
