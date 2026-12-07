"""REA Agent features, ported line for line from src/utils/indicators.ts and
src/agents/reaAgent.ts so weights learned here mean the same thing in the app.

Every feature is signed: positive = bullish evidence, negative = bearish.
"""
import math

FEATURES = [
    "ema9_gt_21",        # +1 EMA9 > EMA21 else -1
    "ema_stack",         # +1 9>21>50, -1 9<21<50, 0 otherwise
    "rsi_oversold",      # 1 if RSI < 32
    "rsi_overbought",    # 1 if RSI > 68
    "rsi_side",          # +1 RSI 50-68, -1 RSI 32-50, 0 outside
    "rsi_centered",      # (RSI - 50) / 50
    "macd_expand",       # +1 hist > 0 and rising, -1 hist < 0 and falling, 0 else
    "supertrend",        # +1 / -1
    "bb_low",            # 1 if BB position < 0.15
    "bb_high",           # 1 if BB position > 0.85
    "bb_pos",            # BB position - 0.5
    "rsi_div",           # +1 bullish RSI divergence, -1 bearish
    "fvg",               # +1 bullish FVG, -1 bearish
    "sweep",             # +1 sweep of lows, -1 sweep of highs
    "star",              # +1 morning star, -1 evening star
    "soldiers_crows",    # +1 three white soldiers, -1 three black crows
    "engulfing",         # +1 bullish, -1 bearish
    "pinbar",            # +1 hammer, -1 shooting star (both can fire: net)
    "inside_bar",        # 1 if inside bar (neutral)
    "doji",              # 1 if doji (neutral)
]


def r4(x):
    return round(x, 4)


def ema(closes, n):
    """calculateEMA: SMA seed, toFixed(4) on output only. Returns list aligned to closes (None before)."""
    out = [None] * len(closes)
    if len(closes) < n:
        return out
    prev = sum(closes[:n]) / n
    out[n - 1] = r4(prev)
    m = 2 / (n + 1)
    for i in range(n, len(closes)):
        prev = (closes[i] - prev) * m + prev
        out[i] = r4(prev)
    return out


def rsi(closes, n=14):
    out = [None] * len(closes)
    if len(closes) <= n:
        return out
    g = l = 0.0
    for i in range(1, n + 1):
        ch = closes[i] - closes[i - 1]
        if ch >= 0: g += ch
        else: l -= ch
    ag, al = g / n, l / n
    rs = 100 if al == 0 else ag / al
    out[n] = round(100 - 100 / (1 + rs), 2)
    for i in range(n + 1, len(closes)):
        ch = closes[i] - closes[i - 1]
        ag = (ag * (n - 1) + (ch if ch >= 0 else 0)) / n
        al = (al * (n - 1) + (-ch if ch < 0 else 0)) / n
        rs = 100 if al == 0 else ag / al
        out[i] = round(100 - 100 / (1 + rs), 2)
    return out


def macd_hist(closes, f=12, s=26, sig=9):
    fe, se = ema(closes, f), ema(closes, s)
    idx = [i for i in range(len(closes)) if se[i] is not None and fe[i] is not None]
    mvals = [fe[i] - se[i] for i in idx]
    sg = ema(mvals, sig)
    out = [None] * len(closes)
    for j, i in enumerate(idx):
        if sg[j] is not None:
            out[i] = r4(mvals[j] - sg[j])
    return out


def atr(H, L, C, n=14):
    out = [None] * len(C)
    if len(C) <= n:
        return out
    tr = [H[0] - L[0]] + [max(H[i] - L[i], abs(H[i] - C[i - 1]), abs(L[i] - C[i - 1])) for i in range(1, len(C))]
    a = sum(tr[:n]) / n
    out[n - 1] = r4(a)
    for i in range(n, len(C)):
        a = (a * (n - 1) + tr[i]) / n
        out[i] = r4(a)
    return out


def supertrend_dir(H, L, C, n=10, mult=3):
    A = atr(H, L, C, n)
    out = [None] * len(C)
    pu = pl = pst = 0.0
    pdir = 1
    for i in range(len(C)):
        a = A[i]
        if a is None:
            continue
        hl2 = (H[i] + L[i]) / 2
        bu, bl = hl2 + mult * a, hl2 - mult * a
        fu, fl = bu, bl
        if i > 0 and pu > 0:
            fu = bu if (bu < pu or C[i - 1] > pu) else pu
            fl = bl if (bl > pl or C[i - 1] < pl) else pl
        if pst == pu:
            d = 1 if C[i] > fu else -1
        else:
            d = -1 if C[i] < fl else 1
        stv = fl if d == 1 else fu          # TS keeps the unrounded value for the next comparison
        out[i] = d
        pu, pl, pst, pdir = fu, fl, stv, d
    return out


def bbands(closes, n=20, k=2):
    up = [None] * len(closes); lo = [None] * len(closes)
    for i in range(n - 1, len(closes)):
        w = closes[i - n + 1:i + 1]
        m = sum(w) / n
        sd = math.sqrt(sum((x - m) ** 2 for x in w) / n)
        up[i] = r4(m + k * sd); lo[i] = r4(m - k * sd)
    return up, lo


def patterns(c, i, rsi_s):
    """detectExpandedPatterns on candles[..i]. c = list of dict(o,h,l,c). Returns dict of signed flags."""
    p = dict(rsi_div=0, fvg=0, sweep=0, star=0, soldiers_crows=0, engulfing=0, pinbar=0, inside_bar=0, doji=0)
    if i < 4:
        return p
    c0, c1, c2 = c[i], c[i - 1], c[i - 2]
    body0 = abs(c0["c"] - c0["o"]); body1 = abs(c1["c"] - c1["o"]); body2 = abs(c2["c"] - c2["o"])
    range0 = (c0["h"] - c0["l"]) or 0.0001
    lw0 = min(c0["o"], c0["c"]) - c0["l"]; uw0 = c0["h"] - max(c0["o"], c0["c"])
    # RSI divergence on the last 15 candles / last 15 RSI values (aligned at the end)
    rs_valid = [v for v in rsi_s[:i + 1] if v is not None]
    if len(rs_valid) >= 15 and i + 1 >= 15:
        rr = rs_valid[-15:]; rc = c[i - 14:i + 1]
        lo_i, mn = 0, math.inf
        for j in range(len(rc) - 2):
            if rc[j]["l"] < mn: mn, lo_i = rc[j]["l"], j
        cur_r = rr[-1]
        if c0["l"] <= rc[lo_i]["l"] and cur_r > rr[lo_i] + 3 and cur_r < 45:
            p["rsi_div"] += 1
        hi_i, mx = 0, -math.inf
        for j in range(len(rc) - 2):
            if rc[j]["h"] > mx: mx, hi_i = rc[j]["h"], j
        if c0["h"] >= rc[hi_i]["h"] and cur_r < rr[hi_i] - 3 and cur_r > 55:
            p["rsi_div"] -= 1
    if c0["l"] > c2["h"] and c1["c"] > c1["o"]: p["fvg"] += 1
    if c0["h"] < c2["l"] and c1["c"] < c1["o"]: p["fvg"] -= 1
    if c0["h"] > c1["h"] and c0["c"] < c1["h"] and uw0 > body0 * 1.5: p["sweep"] -= 1
    if c0["l"] < c1["l"] and c0["c"] > c1["l"] and lw0 > body0 * 1.5: p["sweep"] += 1
    if c2["c"] < c2["o"] and body2 > range0 * 0.4 and body1 < body2 * 0.4 and c0["c"] > c0["o"] and c0["c"] >= (c2["o"] + c2["c"]) / 2:
        p["star"] += 1
    if c2["c"] > c2["o"] and body2 > range0 * 0.4 and body1 < body2 * 0.4 and c0["c"] < c0["o"] and c0["c"] <= (c2["o"] + c2["c"]) / 2:
        p["star"] -= 1
    if c0["h"] <= c1["h"] and c0["l"] >= c1["l"]: p["inside_bar"] = 1
    if c0["c"] > c0["o"] and c1["c"] > c1["o"] and c2["c"] > c2["o"] and c0["c"] > c1["c"] > c2["c"]: p["soldiers_crows"] += 1
    if c0["c"] < c0["o"] and c1["c"] < c1["o"] and c2["c"] < c2["o"] and c0["c"] < c1["c"] < c2["c"]: p["soldiers_crows"] -= 1
    if c1["c"] < c1["o"] and c0["c"] > c0["o"] and c0["o"] <= c1["c"] and c0["c"] >= c1["o"] and body0 > body1: p["engulfing"] += 1
    if c1["c"] > c1["o"] and c0["c"] < c0["o"] and c0["o"] >= c1["c"] and c0["c"] <= c1["o"] and body0 > body1: p["engulfing"] -= 1
    if lw0 >= 2 * body0 and uw0 <= body0 * 0.5: p["pinbar"] += 1
    if uw0 >= 2 * body0 and lw0 <= body0 * 0.5: p["pinbar"] -= 1
    if body0 / range0 < 0.1: p["doji"] = 1
    return p


def rule_score(f, pat_weights):
    """The current hand-written consensus score (reaAgent.ts), for the baseline."""
    s = 25 if f["ema9_gt_21"] > 0 else -25
    if f["rsi_oversold"]: s += 25
    elif f["rsi_overbought"]: s -= 25
    else: s += 10 * f["rsi_side"] if f["rsi_side"] else -10   # rsi >= 50 -> +10, else -10
    s += 20 * f["macd_expand"]
    s += 15 * f["supertrend"]
    if f["bb_low"]: s += 15
    elif f["bb_high"]: s -= 15
    s += pat_weights
    return max(-100, min(100, s))


PAT_W = dict(rsi_div=20, fvg=20, sweep=20, star=20, soldiers_crows=20, engulfing=20, pinbar=10)


def build(candles):
    """candles: list of dict(t, o, h, l, c). Returns per-bar feature dicts (None during warm-up)
    plus ATR(14) and the rule-based score."""
    C = [x["c"] for x in candles]; H = [x["h"] for x in candles]; L = [x["l"] for x in candles]
    e9, e21, e50 = ema(C, 9), ema(C, 21), ema(C, 50)
    rs = rsi(C, 14); mh = macd_hist(C); a14 = atr(H, L, C, 14); sd = supertrend_dir(H, L, C)
    bu, bl = bbands(C)
    rows = []
    for i in range(len(candles)):
        if i < 60 or None in (e50[i], rs[i], mh[i], mh[i - 1], a14[i], sd[i], bu[i]):
            rows.append(None); continue
        r = rs[i]
        f = {}
        f["ema9_gt_21"] = 1 if e9[i] > e21[i] else -1
        f["ema_stack"] = 1 if e9[i] > e21[i] > e50[i] else (-1 if e9[i] < e21[i] < e50[i] else 0)
        f["rsi_oversold"] = 1 if r < 32 else 0
        f["rsi_overbought"] = 1 if r > 68 else 0
        f["rsi_side"] = 0 if (r < 32 or r > 68) else (1 if r >= 50 else -1)
        f["rsi_centered"] = (r - 50) / 50
        f["macd_expand"] = 1 if (mh[i] > 0 and mh[i] > mh[i - 1]) else (-1 if (mh[i] < 0 and mh[i] < mh[i - 1]) else 0)
        f["supertrend"] = sd[i]
        w = bu[i] - bl[i]
        pos = (C[i] - bl[i]) / (w or 1)
        f["bb_low"] = 1 if pos < 0.15 else 0
        f["bb_high"] = 1 if pos > 0.85 else 0
        f["bb_pos"] = pos - 0.5
        pt = patterns(candles, i, rs)
        f.update(pt)
        pw = sum(PAT_W[k] * pt[k] for k in PAT_W)
        rows.append(dict(f=f, atr=a14[i], rule=rule_score(f, pw)))
    return rows


def sr_levels(candles, i, lookback=60):
    """findSupportResistance on candles[..i]."""
    rec = candles[max(0, i + 1 - lookback):i + 1]
    lv = []
    for j in range(2, len(rec) - 2):
        cu = rec[j]
        if all(cu["h"] > rec[j + d]["h"] for d in (-2, -1, 1, 2)):
            lv.append([round(cu["h"], 2), "resistance"])
        if all(cu["l"] < rec[j + d]["l"] for d in (-2, -1, 1, 2)):
            lv.append([round(cu["l"], 2), "support"])
    cl = []
    for p, t in lv:
        if not any(abs(c[0] - p) / p < 0.004 for c in cl):
            cl.append([p, t])
    return cl[-6:]


def plan_stop(candles, i, atr_v, direction):
    """REAAgent.execute stop: nearest S/R level -0.3 ATR, else 1.5 ATR."""
    px = candles[i]["c"]
    lv = sr_levels(candles, i)
    if direction > 0:
        s = sorted([p for p, t in lv if t == "support" and p < px], reverse=True)
        return round(s[0] - atr_v * 0.3, 2) if s else round(px - atr_v * 1.5, 2)
    r = sorted([p for p, t in lv if t == "resistance" and p > px])
    return round(r[0] + atr_v * 0.3, 2) if r else round(px + atr_v * 1.5, 2)
