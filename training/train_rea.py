"""Learn the REA Agent's indicator weights on real Nifty 5-minute data.

What is learned
  Two logistic regressions on the agent's own signed features (features.py):
    p_long  = P(a LONG from this bar's close hits TP1 before its stop)
    p_short = P(a SHORT ... )
  The trade is exactly what REAAgent.execute() plans: stop at the nearest S/R
  level -/+ 0.3 ATR (else 1.5 ATR), TP1 = 1.8R. A bar that touches both counts
  as a stop; anything open at 15:15 is closed at that bar's close. Costs: COST
  index points per round trip, taken off every trade.

How it is checked
  Walk-forward by month: train on every month before, trade the next month the
  model has never seen, one position at a time. The current hand-set rules
  (score >= 45 long, <= -45 short) are traded the same way for comparison.

Output
  src/agents/reaModel.json  (weights, intercepts, threshold, walk-forward stats)
  training/walkforward.csv  (every out-of-sample trade, model and rules)

Run:  python training/train_rea.py [path-to-nifty-data-dir]
      python training/train_rea.py --train-until 2026-06-30
        Holdout: learn only from sessions up to that date and write
        src/agents/reaModel.holdout.json (the app's own model is left alone), so a
        backtest after the date (REA Agent, mode "holdout") is truly out-of-sample.
"""
import argparse, json, glob, os, sys, csv
from datetime import date, datetime, timezone, timedelta, time
import numpy as np
from sklearn.linear_model import LogisticRegression
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "backend"))
from app.rea.features import FEATURES, build, plan_stop  # noqa: E402  (shared with the backtester)

HERE = os.path.dirname(os.path.abspath(__file__))
DEFAULT_DATA = r"D:\Market Feed Day Trader Skill\india-day-trader-skill\research\nifty_5_strategies\data"
AGENTS = os.path.join(HERE, "..", "src", "agents")
IST = timezone(timedelta(hours=5, minutes=30))
RR = 1.8
COST = 2.0                      # index points per round trip (slippage + charges)
LAST_ENTRY, FLAT = time(14, 30), time(15, 10)
C_REG = 0.1                     # L2 strength (smaller = stronger shrinkage toward 0)
THRESH = [0.36, 0.38, 0.40, 0.42, 0.44, 0.46, 0.48, 0.50, 0.55, 0.60]
MIN_TRADES_PER_DAY = 0.5        # a threshold must leave at least this many training trades a day


def load(data_dir):
    rows = {}
    for f in glob.glob(os.path.join(data_dir, "spot_5m_*.json")):
        for ts, o, h, l, c, v in json.load(open(f))["candles"]:
            dt = datetime.fromtimestamp(ts, IST).replace(tzinfo=None)
            if time(9, 15) <= dt.time() <= time(15, 25):
                rows[dt] = dict(t=dt, o=o, h=h, l=l, c=c)
    return [rows[k] for k in sorted(rows)]


def outcome(cd, i, d, stop):
    """R (after costs) and exit index of a trade entered at the close of bar i."""
    e = cd[i]["c"]; risk = (e - stop) * d
    if risk <= 0:
        return None
    tgt = e + d * RR * risk
    day = cd[i]["t"].date()
    for k in range(i + 1, len(cd)):
        b = cd[k]
        if b["t"].date() != day:
            return ((cd[k - 1]["c"] - e) * d - COST) / risk, k - 1, "time"
        if (b["l"] <= stop) if d > 0 else (b["h"] >= stop):
            x = min(b["o"], stop) if d > 0 else max(b["o"], stop)
            return ((x - e) * d - COST) / risk, k, "stop"
        if (b["h"] >= tgt) if d > 0 else (b["l"] <= tgt):
            return ((tgt - e) * d - COST) / risk, k, "target"
        if b["t"].time() >= FLAT:
            return ((b["c"] - e) * d - COST) / risk, k, "time"
    return None


def main():
    ap = argparse.ArgumentParser(description="Learn the REA Agent's weights on Nifty 5-minute data.")
    ap.add_argument("data", nargs="?", default=DEFAULT_DATA, help="folder of spot_5m_*.json files")
    ap.add_argument("--train-until", type=date.fromisoformat, metavar="YYYY-MM-DD",
                    help="holdout: use only sessions up to this date; writes reaModel.holdout.json")
    args = ap.parse_args()
    holdout = args.train_until is not None
    out_json = os.path.join(AGENTS, "reaModel.holdout.json" if holdout else "reaModel.json")
    out_csv = os.path.join(HERE, "walkforward.holdout.csv" if holdout else "walkforward.csv")

    cd = load(args.data)
    feats = build(cd)
    S = []                                     # samples: one per eligible bar
    for i, fr in enumerate(feats):
        if fr is None or cd[i]["t"].time() > LAST_ENTRY or cd[i]["t"].time() < time(9, 20):
            continue
        ol = outcome(cd, i, 1, plan_stop(cd, i, fr["atr"], 1))
        os_ = outcome(cd, i, -1, plan_stop(cd, i, fr["atr"], -1))
        if not ol or not os_:
            continue
        if holdout and cd[i]["t"].date() > args.train_until:
            break                              # bars are time-ordered: nothing after the cutoff is seen
        S.append(dict(i=i, t=cd[i]["t"], m=cd[i]["t"].strftime("%Y-%m"), x=[fr["f"][k] for k in FEATURES],
                      rule=fr["rule"], L=ol, Sh=os_))
    months = sorted({s["m"] for s in S})
    days = sorted({s["t"].date() for s in S})
    print(f"bars {len(cd)}  samples {len(S)}  days {len(days)}  {days[0]}..{days[-1]}  months {len(months)}")
    print(f"base rate: long hits TP1 {np.mean([s['L'][2]=='target' for s in S]):.1%}, "
          f"short {np.mean([s['Sh'][2]=='target' for s in S]):.1%}; "
          f"avg R if you took every bar: long {np.mean([s['L'][0] for s in S]):+.3f}, short {np.mean([s['Sh'][0] for s in S]):+.3f}")

    def fit(sub):
        X = np.array([s["x"] for s in sub])
        mL = LogisticRegression(C=C_REG, max_iter=2000).fit(X, [s["L"][0] > 0 for s in sub])
        mS = LogisticRegression(C=C_REG, max_iter=2000).fit(X, [s["Sh"][0] > 0 for s in sub])
        return mL, mS

    def trade(sub, decide):
        """One position at a time through the bars of `sub` (time-ordered)."""
        out, busy_until = [], -1
        for s in sub:
            if s["i"] <= busy_until:
                continue
            d = decide(s)
            if not d:
                continue
            r, k, why = s["L"] if d > 0 else s["Sh"]
            out.append(dict(t=s["t"], d=d, R=r, why=why)); busy_until = k
        return out

    def probs(models, sub):
        X = np.array([s["x"] for s in sub])
        return models[0].predict_proba(X)[:, 1], models[1].predict_proba(X)[:, 1]

    def model_decider(models, sub, thr):
        pl, ps = probs(models, sub)
        P = {id(s): (a, b) for s, a, b in zip(sub, pl, ps)}
        def dec(s):
            a, b = P[id(s)]
            if max(a, b) < thr: return 0
            return 1 if a >= b else -1
        return dec

    rule_dec = lambda s: 1 if s["rule"] >= 45 else (-1 if s["rule"] <= -45 else 0)

    def pick_thr(models, sub):
        nd = len({s["t"].date() for s in sub})
        best = None
        for thr in THRESH:
            tr = trade(sub, model_decider(models, sub, thr))
            if len(tr) < MIN_TRADES_PER_DAY * nd:
                continue
            ex = np.mean([x["R"] for x in tr])
            if best is None or ex > best[1]:
                best = (thr, ex, len(tr))
        return best or (THRESH[0], None, 0)

    # ---------------- walk-forward
    WARM = 4
    wf_model, wf_rule, log = [], [], []
    for j in range(WARM, len(months)):
        tr_s = [s for s in S if s["m"] < months[j]]
        te_s = [s for s in S if s["m"] == months[j]]
        mods = fit(tr_s)
        thr, ex_in, _ = pick_thr(mods, tr_s)
        tm = trade(te_s, model_decider(mods, te_s, thr)); tr_ = trade(te_s, rule_dec)
        wf_model += tm; wf_rule += tr_
        f = lambda t: f"{len(t):3d} tr {np.mean([x['R'] for x in t]) if t else 0:+.3f}R"
        print(f"  test {months[j]}  thr {thr:.2f}  model {f(tm)}   rules {f(tr_)}")
        log += [["model", months[j], x["t"], x["d"], round(x["R"], 3), x["why"]] for x in tm]
        log += [["rules", months[j], x["t"], x["d"], round(x["R"], 3), x["why"]] for x in tr_]

    def summ(t, n_days):
        if not t: return dict(trades=0)
        R = [x["R"] for x in t]
        eq = pk = dd = 0.0
        for r in R:
            eq += r; pk = max(pk, eq); dd = min(dd, eq - pk)
        return dict(trades=len(t), per_day=round(len(t) / n_days, 2), win_pct=round(100 * np.mean([r > 0 for r in R]), 1),
                    avg_R=round(float(np.mean(R)), 3), total_R=round(float(sum(R)), 1), max_dd_R=round(dd, 1),
                    long=sum(x["d"] > 0 for x in t), short=sum(x["d"] < 0 for x in t))
    oos_days = len({s["t"].date() for s in S if s["m"] >= months[WARM]})
    SM, SR = summ(wf_model, oos_days), summ(wf_rule, oos_days)
    print(f"\nOUT-OF-SAMPLE {months[WARM]}..{months[-1]} ({oos_days} days)")
    print(f"  learned model : {SM}")
    print(f"  current rules : {SR}")

    # ---------------- final model on all data
    mods = fit(S)
    thr, ex_in, n_in = pick_thr(mods, S)
    wL, wS = mods[0].coef_[0], mods[1].coef_[0]
    print(f"\nfinal model: threshold {thr}  (in-sample {n_in} trades, {ex_in:+.3f}R)")
    print(f"  {'feature':16s} {'long':>7s} {'short':>7s}")
    for k, a, b in zip(FEATURES, wL, wS):
        print(f"  {k:16s} {a:+7.3f} {b:+7.3f}")
    print(f"  {'intercept':16s} {mods[0].intercept_[0]:+7.3f} {mods[1].intercept_[0]:+7.3f}")

    json.dump(dict(
        version=1,
        trained_on=dict(symbol="NIFTY 50", timeframe="5m", first=str(days[0]), last=str(days[-1]),
                        days=len(days), samples=len(S), source="FYERS NSE:NIFTY50-INDEX 5-min"),
        trade=dict(rr=RR, cost_points=COST, stop="nearest S/R -/+0.3 ATR, else 1.5 ATR",
                   last_entry=LAST_ENTRY.strftime("%H:%M"), flat=FLAT.strftime("%H:%M")),
        features=FEATURES,
        long=dict(intercept=float(mods[0].intercept_[0]), weights=[float(x) for x in wL]),
        short=dict(intercept=float(mods[1].intercept_[0]), weights=[float(x) for x in wS]),
        threshold=thr,
        holdout=dict(train_until=str(args.train_until)) if holdout else None,
        walk_forward=dict(test_from=months[WARM], test_to=months[-1], days=oos_days, model=SM, rules=SR),
        trained_at=datetime.now().isoformat(timespec="seconds"),
    ), open(out_json, "w"), indent=1)
    with open(out_csv, "w", newline="") as fh:
        w = csv.writer(fh); w.writerow(["who", "test_month", "time", "dir", "R", "exit"]); w.writerows(log)
    print(f"\nwrote {os.path.normpath(out_json)}")


if __name__ == "__main__":
    main()
