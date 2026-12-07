"""Loads the learned REA weights (src/agents/reaModel.json, written by
training/train_rea.py) and scores feature rows, exactly as reaModel.ts does.

"holdout" is the same model fitted only on sessions up to a cutoff
(train_rea.py --train-until), for out-of-sample backtests after that date."""
from __future__ import annotations

import json
import math
from functools import lru_cache
from pathlib import Path

AGENTS = Path(__file__).resolve().parents[3] / "src" / "agents"
MODEL_FILES = {"learned": "reaModel.json", "holdout": "reaModel.holdout.json"}
MODEL_PATH = AGENTS / MODEL_FILES["learned"]


class ModelMissing(FileNotFoundError):
    pass


@lru_cache(maxsize=4)
def load_model(which: str = "learned") -> dict:
    path = AGENTS / MODEL_FILES[which]
    if not path.exists():
        raise ModelMissing(f"{path.name} not found; run: python training/train_rea.py --train-until YYYY-MM-DD")
    return json.loads(path.read_text())


def probabilities(f: dict, which: str = "learned") -> tuple[float, float]:
    m = load_model(which)
    zl = m["long"]["intercept"] + sum(f[k] * w for k, w in zip(m["features"], m["long"]["weights"]))
    zs = m["short"]["intercept"] + sum(f[k] * w for k, w in zip(m["features"], m["short"]["weights"]))
    return 1 / (1 + math.exp(-zl)), 1 / (1 + math.exp(-zs))
