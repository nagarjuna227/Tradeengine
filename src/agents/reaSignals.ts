import { Candle } from '../types';
import learnedModel from './reaModel.json';
import holdoutModel from './reaModel.holdout.json';

/**
 * REA Signals: the learned REA Agent strategy exactly as the backtester trades it
 * (backend/app/rea/features.py, backend/app/strategies/library.py Rea,
 * backend/app/backtest/engine.py), so the chart prints the same trades.
 *
 *   Bars     5-minute, 09:15-15:25 IST
 *   Entry    at the close of a bar from firstEntry to lastEntry when
 *            max(P(long), P(short)) >= the model's threshold; the higher side wins
 *   Stop     nearest swing support (long) / resistance (short) of the last 60 bars
 *            -/+ 0.3 ATR, else 1.5 ATR
 *   Target   rr x the stop distance
 *   Exit     stop first, then target, then the close of the flatBy bar
 *   One trade at a time; a new one can start on the bar after an exit.
 */

export type ReaModelName = 'learned' | 'holdout';
export type ReaSides = 'both' | 'long' | 'short';

export interface ReaSignalOptions {
  model: ReaModelName;
  rr: number;
  firstEntry: string; // HH:MM IST
  lastEntry: string;
  flatBy: string; // last bar held; exits at its close
  maxPerDay: number;
  sides: ReaSides;
}

export const DEFAULT_REA_SIGNAL_OPTIONS: ReaSignalOptions = {
  model: 'holdout',
  rr: 1.8,
  firstEntry: '09:20',
  lastEntry: '14:30',
  flatBy: '15:10',
  maxPerDay: 10,
  sides: 'both',
};

export interface ReaSignal {
  side: 1 | -1;
  time: number; // entry bar (unix seconds)
  entry: number;
  stop: number;
  target: number;
  pLong: number;
  pShort: number;
  exitTime: number | null; // null while the trade is still open
  exitPrice: number | null;
  reason: 'target' | 'stop' | 'time' | 'open';
  R: number | null;
}

interface Bar {
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
  day: string; // IST date
  mins: number; // IST minutes since midnight
}

const FEATURES = learnedModel.features;
const MODELS = { learned: learnedModel, holdout: holdoutModel };
const IST_OFFSET_S = 330 * 60;
const SESSION_START = 9 * 60 + 15;
const SESSION_END = 15 * 60 + 25;

const round = (x: number, d: number) => {
  const m = 10 ** d;
  return Math.round(x * m) / m;
};
const r4 = (x: number) => round(x, 4);
const hhmm = (s: string) => {
  const [h, m] = s.split(':').map(Number);
  return h * 60 + m;
};

// ---------------------------------------------------------------- indicators
function ema(values: number[], n: number): (number | null)[] {
  const out: (number | null)[] = new Array(values.length).fill(null);
  if (values.length < n) return out;
  let prev = values.slice(0, n).reduce((a, b) => a + b, 0) / n;
  out[n - 1] = r4(prev);
  const m = 2 / (n + 1);
  for (let i = n; i < values.length; i++) {
    prev = (values[i] - prev) * m + prev;
    out[i] = r4(prev);
  }
  return out;
}

function rsi(closes: number[], n = 14): (number | null)[] {
  const out: (number | null)[] = new Array(closes.length).fill(null);
  if (closes.length <= n) return out;
  let g = 0;
  let l = 0;
  for (let i = 1; i <= n; i++) {
    const ch = closes[i] - closes[i - 1];
    if (ch >= 0) g += ch;
    else l -= ch;
  }
  let ag = g / n;
  let al = l / n;
  let rs = al === 0 ? 100 : ag / al;
  out[n] = round(100 - 100 / (1 + rs), 2);
  for (let i = n + 1; i < closes.length; i++) {
    const ch = closes[i] - closes[i - 1];
    ag = (ag * (n - 1) + (ch >= 0 ? ch : 0)) / n;
    al = (al * (n - 1) + (ch < 0 ? -ch : 0)) / n;
    rs = al === 0 ? 100 : ag / al;
    out[i] = round(100 - 100 / (1 + rs), 2);
  }
  return out;
}

function macdHist(closes: number[]): (number | null)[] {
  const fe = ema(closes, 12);
  const se = ema(closes, 26);
  const idx: number[] = [];
  for (let i = 0; i < closes.length; i++) if (fe[i] !== null && se[i] !== null) idx.push(i);
  const mvals = idx.map(i => (fe[i] as number) - (se[i] as number));
  const sg = ema(mvals, 9);
  const out: (number | null)[] = new Array(closes.length).fill(null);
  idx.forEach((i, j) => {
    if (sg[j] !== null) out[i] = r4(mvals[j] - (sg[j] as number));
  });
  return out;
}

function atr(H: number[], L: number[], C: number[], n = 14): (number | null)[] {
  const out: (number | null)[] = new Array(C.length).fill(null);
  if (C.length <= n) return out;
  const tr = C.map((_, i) =>
    i === 0 ? H[0] - L[0] : Math.max(H[i] - L[i], Math.abs(H[i] - C[i - 1]), Math.abs(L[i] - C[i - 1]))
  );
  let a = tr.slice(0, n).reduce((x, y) => x + y, 0) / n;
  out[n - 1] = r4(a);
  for (let i = n; i < C.length; i++) {
    a = (a * (n - 1) + tr[i]) / n;
    out[i] = r4(a);
  }
  return out;
}

function supertrendDir(H: number[], L: number[], C: number[], n = 10, mult = 3): (number | null)[] {
  const A = atr(H, L, C, n);
  const out: (number | null)[] = new Array(C.length).fill(null);
  let pu = 0;
  let pl = 0;
  let pst = 0;
  for (let i = 0; i < C.length; i++) {
    const a = A[i];
    if (a === null) continue;
    const hl2 = (H[i] + L[i]) / 2;
    const bu = hl2 + mult * a;
    const bl = hl2 - mult * a;
    let fu = bu;
    let fl = bl;
    if (i > 0 && pu > 0) {
      fu = bu < pu || C[i - 1] > pu ? bu : pu;
      fl = bl > pl || C[i - 1] < pl ? bl : pl;
    }
    const d = pst === pu ? (C[i] > fu ? 1 : -1) : C[i] < fl ? -1 : 1;
    out[i] = d;
    pst = d === 1 ? fl : fu;
    pu = fu;
    pl = fl;
  }
  return out;
}

function bbands(closes: number[], n = 20, k = 2) {
  const up: (number | null)[] = new Array(closes.length).fill(null);
  const lo: (number | null)[] = new Array(closes.length).fill(null);
  for (let i = n - 1; i < closes.length; i++) {
    const w = closes.slice(i - n + 1, i + 1);
    const m = w.reduce((a, b) => a + b, 0) / n;
    const sd = Math.sqrt(w.reduce((a, x) => a + (x - m) ** 2, 0) / n);
    up[i] = r4(m + k * sd);
    lo[i] = r4(m - k * sd);
  }
  return { up, lo };
}

// ---------------------------------------------------------------- candle patterns
function patterns(c: Bar[], i: number, rs: (number | null)[]): Record<string, number> {
  const p: Record<string, number> = {
    rsi_div: 0, fvg: 0, sweep: 0, star: 0, soldiers_crows: 0, engulfing: 0, pinbar: 0, inside_bar: 0, doji: 0,
  };
  if (i < 4) return p;
  const c0 = c[i];
  const c1 = c[i - 1];
  const c2 = c[i - 2];
  const body0 = Math.abs(c0.c - c0.o);
  const body1 = Math.abs(c1.c - c1.o);
  const body2 = Math.abs(c2.c - c2.o);
  const range0 = c0.h - c0.l || 0.0001;
  const lw0 = Math.min(c0.o, c0.c) - c0.l;
  const uw0 = c0.h - Math.max(c0.o, c0.c);

  const rsValid = rs.slice(0, i + 1).filter((v): v is number => v !== null);
  if (rsValid.length >= 15 && i + 1 >= 15) {
    const rr = rsValid.slice(-15);
    const rc = c.slice(i - 14, i + 1);
    let loI = 0;
    let mn = Infinity;
    for (let j = 0; j < rc.length - 2; j++) if (rc[j].l < mn) { mn = rc[j].l; loI = j; }
    const cur = rr[rr.length - 1];
    if (c0.l <= rc[loI].l && cur > rr[loI] + 3 && cur < 45) p.rsi_div += 1;
    let hiI = 0;
    let mx = -Infinity;
    for (let j = 0; j < rc.length - 2; j++) if (rc[j].h > mx) { mx = rc[j].h; hiI = j; }
    if (c0.h >= rc[hiI].h && cur < rr[hiI] - 3 && cur > 55) p.rsi_div -= 1;
  }
  if (c0.l > c2.h && c1.c > c1.o) p.fvg += 1;
  if (c0.h < c2.l && c1.c < c1.o) p.fvg -= 1;
  if (c0.h > c1.h && c0.c < c1.h && uw0 > body0 * 1.5) p.sweep -= 1;
  if (c0.l < c1.l && c0.c > c1.l && lw0 > body0 * 1.5) p.sweep += 1;
  if (c2.c < c2.o && body2 > range0 * 0.4 && body1 < body2 * 0.4 && c0.c > c0.o && c0.c >= (c2.o + c2.c) / 2) p.star += 1;
  if (c2.c > c2.o && body2 > range0 * 0.4 && body1 < body2 * 0.4 && c0.c < c0.o && c0.c <= (c2.o + c2.c) / 2) p.star -= 1;
  if (c0.h <= c1.h && c0.l >= c1.l) p.inside_bar = 1;
  if (c0.c > c0.o && c1.c > c1.o && c2.c > c2.o && c0.c > c1.c && c1.c > c2.c) p.soldiers_crows += 1;
  if (c0.c < c0.o && c1.c < c1.o && c2.c < c2.o && c0.c < c1.c && c1.c < c2.c) p.soldiers_crows -= 1;
  if (c1.c < c1.o && c0.c > c0.o && c0.o <= c1.c && c0.c >= c1.o && body0 > body1) p.engulfing += 1;
  if (c1.c > c1.o && c0.c < c0.o && c0.o >= c1.c && c0.c <= c1.o && body0 > body1) p.engulfing -= 1;
  if (lw0 >= 2 * body0 && uw0 <= body0 * 0.5) p.pinbar += 1;
  if (uw0 >= 2 * body0 && lw0 <= body0 * 0.5) p.pinbar -= 1;
  if (body0 / range0 < 0.1) p.doji = 1;
  return p;
}

interface FeatureRow {
  f: Record<string, number>;
  atr: number;
}

function buildFeatures(bars: Bar[]): (FeatureRow | null)[] {
  const C = bars.map(b => b.c);
  const H = bars.map(b => b.h);
  const L = bars.map(b => b.l);
  const e9 = ema(C, 9);
  const e21 = ema(C, 21);
  const e50 = ema(C, 50);
  const rs = rsi(C, 14);
  const mh = macdHist(C);
  const a14 = atr(H, L, C, 14);
  const sd = supertrendDir(H, L, C);
  const { up: bu, lo: bl } = bbands(C);
  return bars.map((_, i) => {
    if (i < 60 || [e50[i], rs[i], mh[i], mh[i - 1], a14[i], sd[i], bu[i]].some(v => v === null)) return null;
    const r = rs[i] as number;
    const E9 = e9[i] as number;
    const E21 = e21[i] as number;
    const E50 = e50[i] as number;
    const h = mh[i] as number;
    const hp = mh[i - 1] as number;
    const w = (bu[i] as number) - (bl[i] as number);
    const pos = (C[i] - (bl[i] as number)) / (w || 1);
    const f: Record<string, number> = {
      ema9_gt_21: E9 > E21 ? 1 : -1,
      ema_stack: E9 > E21 && E21 > E50 ? 1 : E9 < E21 && E21 < E50 ? -1 : 0,
      rsi_oversold: r < 32 ? 1 : 0,
      rsi_overbought: r > 68 ? 1 : 0,
      rsi_side: r < 32 || r > 68 ? 0 : r >= 50 ? 1 : -1,
      rsi_centered: (r - 50) / 50,
      macd_expand: h > 0 && h > hp ? 1 : h < 0 && h < hp ? -1 : 0,
      supertrend: sd[i] as number,
      bb_low: pos < 0.15 ? 1 : 0,
      bb_high: pos > 0.85 ? 1 : 0,
      bb_pos: pos - 0.5,
      ...patterns(bars, i, rs),
    };
    return { f, atr: a14[i] as number };
  });
}

// ---------------------------------------------------------------- stop
function srLevels(bars: Bar[], i: number, lookback = 60): [number, 'support' | 'resistance'][] {
  const rec = bars.slice(Math.max(0, i + 1 - lookback), i + 1);
  const lv: [number, 'support' | 'resistance'][] = [];
  for (let j = 2; j < rec.length - 2; j++) {
    const cu = rec[j];
    if ([-2, -1, 1, 2].every(d => cu.h > rec[j + d].h)) lv.push([round(cu.h, 2), 'resistance']);
    if ([-2, -1, 1, 2].every(d => cu.l < rec[j + d].l)) lv.push([round(cu.l, 2), 'support']);
  }
  const cl: [number, 'support' | 'resistance'][] = [];
  for (const [p, t] of lv) if (!cl.some(c => Math.abs(c[0] - p) / p < 0.004)) cl.push([p, t]);
  return cl.slice(-6);
}

function planStop(bars: Bar[], i: number, atrV: number, dir: 1 | -1): number {
  const px = bars[i].c;
  const lv = srLevels(bars, i);
  if (dir > 0) {
    const s = lv.filter(([p, t]) => t === 'support' && p < px).map(x => x[0]).sort((a, b) => b - a);
    return s.length ? round(s[0] - atrV * 0.3, 2) : round(px - atrV * 1.5, 2);
  }
  const r = lv.filter(([p, t]) => t === 'resistance' && p > px).map(x => x[0]).sort((a, b) => a - b);
  return r.length ? round(r[0] + atrV * 0.3, 2) : round(px + atrV * 1.5, 2);
}

function probabilities(f: Record<string, number>, model: ReaModelName): [number, number] {
  const m = MODELS[model];
  let zl = m.long.intercept;
  let zs = m.short.intercept;
  FEATURES.forEach((k, j) => {
    zl += f[k] * m.long.weights[j];
    zs += f[k] * m.short.weights[j];
  });
  return [1 / (1 + Math.exp(-zl)), 1 / (1 + Math.exp(-zs))];
}

export function modelThreshold(model: ReaModelName): number {
  return MODELS[model].threshold;
}

// ---------------------------------------------------------------- signals
/** Closed 5-minute candles in, every trade the strategy would have taken out.
 *  The last trade has reason 'open' if it has not exited by the last candle. */
export function computeReaSignals(candles: Candle[], opts: ReaSignalOptions = DEFAULT_REA_SIGNAL_OPTIONS): ReaSignal[] {
  const bars: Bar[] = [];
  for (const k of candles) {
    const d = new Date((k.time + IST_OFFSET_S) * 1000);
    const mins = d.getUTCHours() * 60 + d.getUTCMinutes();
    if (mins < SESSION_START || mins > SESSION_END) continue;
    bars.push({ t: k.time, o: k.open, h: k.high, l: k.low, c: k.close, day: d.toISOString().slice(0, 10), mins });
  }
  if (bars.length < 62) return [];

  const rows = buildFeatures(bars);
  const thr = modelThreshold(opts.model);
  const first = hhmm(opts.firstEntry);
  const last = hhmm(opts.lastEntry);
  const flat = hhmm(opts.flatBy);

  const days = new Map<string, number[]>();
  bars.forEach((b, i) => {
    const list = days.get(b.day);
    if (list) list.push(i);
    else days.set(b.day, [i]);
  });
  const lastDay = bars[bars.length - 1].day;

  const out: ReaSignal[] = [];
  for (const [day, idx] of days) {
    let n = 0;
    let k = 0;
    while (k < idx.length && n < opts.maxPerDay) {
      const gi = idx[k];
      const b = bars[gi];
      const fr = rows[gi];
      k += 1;
      if (!fr || b.mins < first || b.mins > last) continue;
      const [pl, ps] = probabilities(fr.f, opts.model);
      if (Math.max(pl, ps) < thr) continue;
      const side: 1 | -1 = pl >= ps ? 1 : -1;
      if ((opts.sides === 'long' && side < 0) || (opts.sides === 'short' && side > 0)) continue;
      const stop = planStop(bars, gi, fr.atr, side);
      const entry = b.c;
      const risk = (entry - stop) * side;
      if (risk <= 0) continue;
      const target = entry + side * opts.rr * risk;
      if (k >= idx.length && day !== lastDay) continue; // the engine never enters on a session's last bar

      // manage from the next bar: stop first, then target, then the flat-by bar's close
      let exit: { price: number; reason: ReaSignal['reason']; pos: number } | null = null;
      for (let kk = k; kk < idx.length; kk++) {
        const x = bars[idx[kk]];
        if (side > 0 ? x.l <= stop : x.h >= stop) {
          exit = { price: side > 0 ? Math.min(x.o, stop) : Math.max(x.o, stop), reason: 'stop', pos: kk };
          break;
        }
        if (side > 0 ? x.h >= target : x.l <= target) {
          exit = { price: side > 0 ? Math.max(x.o, target) : Math.min(x.o, target), reason: 'target', pos: kk };
          break;
        }
        if (x.mins >= flat) {
          exit = { price: x.c, reason: 'time', pos: kk };
          break;
        }
      }
      if (!exit && day !== lastDay) {
        exit = { price: bars[idx[idx.length - 1]].c, reason: 'time', pos: idx.length - 1 };
      }
      n += 1;
      out.push({
        side,
        time: b.t,
        entry,
        stop,
        target,
        pLong: pl,
        pShort: ps,
        exitTime: exit ? bars[idx[exit.pos]].t : null,
        exitPrice: exit ? exit.price : null,
        reason: exit ? exit.reason : 'open',
        R: exit ? ((exit.price - entry) * side) / risk : null,
      });
      if (!exit) break; // still open on the latest bar: nothing more today
      k = exit.pos + 1;
    }
  }
  return out;
}
