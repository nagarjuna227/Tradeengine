"""Summary statistics for a list of priced trades."""
from __future__ import annotations

import statistics as st
from collections import defaultdict


def summarize(trades: list[dict], kind: str) -> dict:
    n = len(trades)
    if not n:
        return dict(trades=0)
    money = kind != "index"
    val = [t["net"] if money else t["pts"] for t in trades]
    R = [t["R"] for t in trades]
    eq = pk = dd = 0.0
    curve = []
    for t, v in zip(trades, val):
        eq += v; pk = max(pk, eq); dd = min(dd, eq - pk)
        curve.append(dict(time=int(t["t_out"].timestamp()), value=round(eq, 2)))
    gw = sum(v for v in val if v > 0); gl = -sum(v for v in val if v < 0)
    split = int(n * 0.7)
    first, last = val[:split], val[split:]
    monthly = defaultdict(float)
    for t, v in zip(trades, val):
        monthly[t["t_in"].strftime("%Y-%m")] += v
    days = len({t["t_in"].date() for t in trades})
    out = dict(
        trades=n, unit="₹" if money else "pts", trading_days=days,
        win_pct=round(100 * sum(v > 0 for v in val) / n, 1),
        win_pct_R=round(100 * sum(r > 0 for r in R) / n, 1),
        avg_R=round(st.mean(R), 3), total_R=round(sum(R), 2),
        net=round(sum(val), 2), per_trade=round(sum(val) / n, 2),
        gross=round(sum(t.get("gross", 0) for t in trades), 2),
        charges=round(sum(t.get("charges", 0) for t in trades), 2),
        profit_factor=round(gw / gl, 2) if gl else None,
        avg_win=round(gw / max(1, sum(v > 0 for v in val)), 2),
        avg_loss=round(-gl / max(1, sum(v < 0 for v in val)), 2),
        max_drawdown=round(dd, 2),
        first70_per_trade=round(sum(first) / len(first), 2) if first else None,
        last30_per_trade=round(sum(last) / len(last), 2) if last else None,
        longs=sum(t["side"] > 0 for t in trades), shorts=sum(t["side"] < 0 for t in trades),
        exits={r: sum(t["reason"] == r for t in trades) for r in ("target", "stop", "trail", "time")},
        monthly={k: round(v, 2) for k, v in sorted(monthly.items())},
        equity=curve,
    )
    if kind == "options":
        out["premium_sources"] = {s: sum(t.get("premium_source") == s for t in trades) for s in ("real", "model")}
    return out
