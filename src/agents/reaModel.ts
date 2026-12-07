import model from './reaModel.json';
import { DetectedPattern, Timeframe } from '../types';

/**
 * Learned REA weights (training/train_rea.py). Two logistic regressions over the
 * agent's own signed features: P(LONG hits TP1 first) and P(SHORT hits TP1 first).
 * Used only on the symbol + timeframe they were trained on; elsewhere the
 * hand-written consensus rules apply.
 */
export interface LearnedInputs {
  ema9: number;
  ema21: number;
  ema50: number;
  rsi: number;
  macdHist: number;
  prevMacdHist: number;
  supertrendDir: number;
  bbPosition: number; // (price - lower) / (upper - lower)
  patterns: DetectedPattern[];
}

export interface LearnedResult {
  pLong: number;
  pShort: number;
  threshold: number;
  contributions: { feature: string; long: number; short: number }[];
}

// Pattern name (reaAgent.ts) -> feature key; the sign comes from pattern.type.
const PATTERN_FEATURE: Record<string, string> = {
  'Bullish RSI Divergence': 'rsi_div',
  'Bearish RSI Divergence': 'rsi_div',
  'Bullish Fair Value Gap (FVG)': 'fvg',
  'Bearish Fair Value Gap (FVG)': 'fvg',
  'Liquidity Sweep (Stop Hunt Highs)': 'sweep',
  'Liquidity Sweep (Stop Hunt Lows)': 'sweep',
  'Morning Star Reversal': 'star',
  'Evening Star Reversal': 'star',
  'Three White Soldiers': 'soldiers_crows',
  'Three Black Crows': 'soldiers_crows',
  'Bullish Engulfing': 'engulfing',
  'Bearish Engulfing': 'engulfing',
  'Hammer / Bullish Pinbar': 'pinbar',
  'Shooting Star / Bearish Pinbar': 'pinbar',
  'Inside Bar (Volatility Squeeze)': 'inside_bar',
  Doji: 'doji',
};

export const LEARNED_MODEL_INFO = model.trained_on;
export const LEARNED_WALK_FORWARD = model.walk_forward;

export function learnedModelApplies(symbol: string, timeframe: Timeframe): boolean {
  return symbol === model.trained_on.symbol && timeframe === model.trained_on.timeframe;
}

export function buildFeatures(x: LearnedInputs): Record<string, number> {
  const r = x.rsi;
  const f: Record<string, number> = {
    ema9_gt_21: x.ema9 > x.ema21 ? 1 : -1,
    ema_stack: x.ema9 > x.ema21 && x.ema21 > x.ema50 ? 1 : x.ema9 < x.ema21 && x.ema21 < x.ema50 ? -1 : 0,
    rsi_oversold: r < 32 ? 1 : 0,
    rsi_overbought: r > 68 ? 1 : 0,
    rsi_side: r < 32 || r > 68 ? 0 : r >= 50 ? 1 : -1,
    rsi_centered: (r - 50) / 50,
    macd_expand:
      x.macdHist > 0 && x.macdHist > x.prevMacdHist ? 1 : x.macdHist < 0 && x.macdHist < x.prevMacdHist ? -1 : 0,
    supertrend: x.supertrendDir,
    bb_low: x.bbPosition < 0.15 ? 1 : 0,
    bb_high: x.bbPosition > 0.85 ? 1 : 0,
    bb_pos: x.bbPosition - 0.5,
    rsi_div: 0,
    fvg: 0,
    sweep: 0,
    star: 0,
    soldiers_crows: 0,
    engulfing: 0,
    pinbar: 0,
    inside_bar: 0,
    doji: 0,
  };
  for (const p of x.patterns) {
    const key = PATTERN_FEATURE[p.name];
    if (!key) continue;
    if (key === 'inside_bar' || key === 'doji') f[key] = 1;
    else f[key] += p.type === 'bullish' ? 1 : p.type === 'bearish' ? -1 : 0;
  }
  return f;
}

const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));

export function scoreLearned(x: LearnedInputs): LearnedResult {
  const f = buildFeatures(x);
  let zL = model.long.intercept;
  let zS = model.short.intercept;
  const contributions = model.features.map((name, i) => {
    const v = f[name] ?? 0;
    const cl = v * model.long.weights[i];
    const cs = v * model.short.weights[i];
    zL += cl;
    zS += cs;
    return { feature: name, long: cl, short: cs };
  });
  return { pLong: sigmoid(zL), pShort: sigmoid(zS), threshold: model.threshold, contributions };
}
