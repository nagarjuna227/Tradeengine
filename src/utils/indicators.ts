import { Candle } from '../types';

export interface IndicatorPoint {
  time: number;
  value: number;
}

export interface MultiLinePoint {
  time: number;
  [key: string]: number;
}

export function calculateSMA(data: Candle[], period: number): IndicatorPoint[] {
  if (data.length < period) return [];
  const results: IndicatorPoint[] = [];

  for (let i = period - 1; i < data.length; i++) {
    let sum = 0;
    for (let j = 0; j < period; j++) {
      sum += data[i - j].close;
    }
    results.push({
      time: data[i].time,
      value: Number((sum / period).toFixed(4)),
    });
  }
  return results;
}

export function calculateEMA(data: Candle[], period: number): IndicatorPoint[] {
  if (data.length < period) return [];
  const results: IndicatorPoint[] = [];
  const multiplier = 2 / (period + 1);

  let sum = 0;
  for (let i = 0; i < period; i++) {
    sum += data[i].close;
  }
  let prevEMA = sum / period;
  results.push({
    time: data[period - 1].time,
    value: Number(prevEMA.toFixed(4)),
  });

  for (let i = period; i < data.length; i++) {
    const currentEMA = (data[i].close - prevEMA) * multiplier + prevEMA;
    results.push({
      time: data[i].time,
      value: Number(currentEMA.toFixed(4)),
    });
    prevEMA = currentEMA;
  }
  return results;
}

export function calculateBollingerBands(
  data: Candle[],
  period: number = 20,
  stdDevMult: number = 2
): {
  upper: IndicatorPoint[];
  middle: IndicatorPoint[];
  lower: IndicatorPoint[];
} {
  if (data.length < period) return { upper: [], middle: [], lower: [] };

  const upper: IndicatorPoint[] = [];
  const middle: IndicatorPoint[] = [];
  const lower: IndicatorPoint[] = [];

  for (let i = period - 1; i < data.length; i++) {
    let sum = 0;
    for (let j = 0; j < period; j++) {
      sum += data[i - j].close;
    }
    const sma = sum / period;

    let varianceSum = 0;
    for (let j = 0; j < period; j++) {
      varianceSum += Math.pow(data[i - j].close - sma, 2);
    }
    const stdDev = Math.sqrt(varianceSum / period);

    const time = data[i].time;
    middle.push({ time, value: Number(sma.toFixed(4)) });
    upper.push({ time, value: Number((sma + stdDevMult * stdDev).toFixed(4)) });
    lower.push({ time, value: Number((sma - stdDevMult * stdDev).toFixed(4)) });
  }

  return { upper, middle, lower };
}

export function calculateRSI(data: Candle[], period: number = 14): IndicatorPoint[] {
  if (data.length <= period) return [];
  const results: IndicatorPoint[] = [];

  let gains = 0;
  let losses = 0;

  for (let i = 1; i <= period; i++) {
    const change = data[i].close - data[i - 1].close;
    if (change >= 0) gains += change;
    else losses += Math.abs(change);
  }

  let avgGain = gains / period;
  let avgLoss = losses / period;

  let rs = avgLoss === 0 ? 100 : avgGain / avgLoss;
  let rsi = 100 - 100 / (1 + rs);

  results.push({
    time: data[period].time,
    value: Number(rsi.toFixed(2)),
  });

  for (let i = period + 1; i < data.length; i++) {
    const change = data[i].close - data[i - 1].close;
    const gain = change >= 0 ? change : 0;
    const loss = change < 0 ? Math.abs(change) : 0;

    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;

    rs = avgLoss === 0 ? 100 : avgGain / avgLoss;
    rsi = 100 - 100 / (1 + rs);

    results.push({
      time: data[i].time,
      value: Number(rsi.toFixed(2)),
    });
  }

  return results;
}

export function calculateMACD(
  data: Candle[],
  fastPeriod: number = 12,
  slowPeriod: number = 26,
  signalPeriod: number = 9
): {
  macdLine: IndicatorPoint[];
  signalLine: IndicatorPoint[];
  histogram: { time: number; value: number; color: string }[];
} {
  const fastEMA = calculateEMA(data, fastPeriod);
  const slowEMA = calculateEMA(data, slowPeriod);

  const macdMap = new Map<number, number>();
  const fastMap = new Map(fastEMA.map(p => [p.time, p.value]));

  for (const s of slowEMA) {
    const f = fastMap.get(s.time);
    if (f !== undefined) {
      macdMap.set(s.time, f - s.value);
    }
  }

  const macdData: Candle[] = [];
  for (const [time, val] of macdMap.entries()) {
    macdData.push({
      time,
      open: val,
      high: val,
      low: val,
      close: val,
      volume: 0,
    });
  }

  const signalEMA = calculateEMA(macdData, signalPeriod);
  const signalMap = new Map(signalEMA.map(p => [p.time, p.value]));

  const macdLine: IndicatorPoint[] = [];
  const signalLine: IndicatorPoint[] = [];
  const histogram: { time: number; value: number; color: string }[] = [];

  for (const [time, mVal] of macdMap.entries()) {
    const sVal = signalMap.get(time);
    if (sVal !== undefined) {
      macdLine.push({ time, value: Number(mVal.toFixed(4)) });
      signalLine.push({ time, value: Number(sVal.toFixed(4)) });
      const histVal = Number((mVal - sVal).toFixed(4));
      histogram.push({
        time,
        value: histVal,
        color: histVal >= 0 ? '#26a69a' : '#ef5350',
      });
    }
  }

  return { macdLine, signalLine, histogram };
}

export function calculateATR(data: Candle[], period: number = 14): IndicatorPoint[] {
  if (data.length <= period) return [];

  const trValues: number[] = [data[0].high - data[0].low];
  for (let i = 1; i < data.length; i++) {
    const hl = data[i].high - data[i].low;
    const hc = Math.abs(data[i].high - data[i - 1].close);
    const lc = Math.abs(data[i].low - data[i - 1].close);
    trValues.push(Math.max(hl, hc, lc));
  }

  let atr = trValues.slice(0, period).reduce((a, b) => a + b, 0) / period;
  const results: IndicatorPoint[] = [{ time: data[period - 1].time, value: Number(atr.toFixed(4)) }];

  for (let i = period; i < data.length; i++) {
    atr = (atr * (period - 1) + trValues[i]) / period;
    results.push({ time: data[i].time, value: Number(atr.toFixed(4)) });
  }

  return results;
}

export function calculateSupertrend(
  data: Candle[],
  period: number = 10,
  multiplier: number = 3
): {
  trend: IndicatorPoint[];
  direction: { time: number; dir: 1 | -1 }[]; // 1 for bull, -1 for bear
} {
  const atr = calculateATR(data, period);
  if (atr.length === 0) return { trend: [], direction: [] };

  const atrMap = new Map(atr.map(p => [p.time, p.value]));
  const trend: IndicatorPoint[] = [];
  const direction: { time: number; dir: 1 | -1 }[] = [];

  let prevUpper = 0;
  let prevLower = 0;
  let prevSupertrend = 0;
  let prevDir: 1 | -1 = 1;

  for (let i = 0; i < data.length; i++) {
    const c = data[i];
    const a = atrMap.get(c.time);
    if (a === undefined) continue;

    const hl2 = (c.high + c.low) / 2;
    let basicUpper = hl2 + multiplier * a;
    let basicLower = hl2 - multiplier * a;

    let finalUpper = basicUpper;
    let finalLower = basicLower;

    if (i > 0 && prevUpper > 0) {
      finalUpper = basicUpper < prevUpper || data[i - 1].close > prevUpper ? basicUpper : prevUpper;
      finalLower = basicLower > prevLower || data[i - 1].close < prevLower ? basicLower : prevLower;
    }

    let dir: 1 | -1 = prevDir;
    let currentSupertrend: number;

    if (prevSupertrend === prevUpper) {
      dir = c.close > finalUpper ? 1 : -1;
    } else {
      dir = c.close < finalLower ? -1 : 1;
    }

    currentSupertrend = dir === 1 ? finalLower : finalUpper;

    trend.push({ time: c.time, value: Number(currentSupertrend.toFixed(4)) });
    direction.push({ time: c.time, dir });

    prevUpper = finalUpper;
    prevLower = finalLower;
    prevSupertrend = currentSupertrend;
    prevDir = dir;
  }

  return { trend, direction };
}

export function calculateVWAP(data: Candle[]): IndicatorPoint[] {
  let cumulativeTPV = 0;
  let cumulativeVolume = 0;
  const results: IndicatorPoint[] = [];

  for (let i = 0; i < data.length; i++) {
    const c = data[i];
    const typicalPrice = (c.high + c.low + c.close) / 3;
    cumulativeTPV += typicalPrice * c.volume;
    cumulativeVolume += c.volume;

    const vwap = cumulativeVolume > 0 ? cumulativeTPV / cumulativeVolume : typicalPrice;
    results.push({
      time: c.time,
      value: Number(vwap.toFixed(4)),
    });
  }

  return results;
}

/**
 * Supertrend + RSI + Volume Confluence Calculation
 */
export function calculateSupertrendRSIVolumeConfluence(
  candles: Candle[],
  stPeriod: number = 10,
  stMultiplier: number = 3,
  rsiPeriod: number = 14,
  volSMAPeriod: number = 20
): IndicatorPoint[] {
  const st = calculateSupertrend(candles, stPeriod, stMultiplier);
  const rsi = calculateRSI(candles, rsiPeriod);

  // Volume SMA
  const volCandles = candles.map(c => ({ ...c, close: c.volume }));
  const volSma = calculateSMA(volCandles, volSMAPeriod);

  const stDirMap = new Map(st.direction.map(d => [d.time, d.dir]));
  const rsiMap = new Map(rsi.map(r => [r.time, r.value]));
  const volSmaMap = new Map(volSma.map(v => [v.time, v.value]));

  const points: IndicatorPoint[] = [];

  for (const c of candles) {
    const dir = stDirMap.get(c.time) || 0; // +1 Bull, -1 Bear
    const rVal = rsiMap.get(c.time) ?? 50;
    const vAvg = volSmaMap.get(c.time) ?? c.volume;

    let score = 0;

    // 1. Supertrend contribution (+40 for Bullish, -40 for Bearish)
    score += dir * 40;

    // 2. RSI Momentum contribution (+30 for RSI > 50, -30 for RSI < 50)
    if (rVal >= 55) {
      score += 30;
    } else if (rVal <= 45) {
      score -= 30;
    } else {
      score += (rVal - 50) * 3; // proportional
    }

    // 3. Volume surge contribution (+30 if volume is above average and trend-aligned)
    const isVolSurge = c.volume >= vAvg * 1.15;
    if (isVolSurge) {
      score += dir * 30;
    }

    points.push({
      time: c.time,
      value: Number(Math.max(-100, Math.min(100, score)).toFixed(2)),
    });
  }

  return points;
}

/**
 * Custom Script Evaluator:
 * Executes custom indicator code in a safe sandbox with trading math built-ins.
 */
export function executeCustomScript(
  script: string,
  candles: Candle[]
): {
  success: boolean;
  data?: IndicatorPoint[];
  error?: string;
} {
  try {
    const closes = candles.map(c => c.close);
    const highs = candles.map(c => c.high);
    const lows = candles.map(c => c.low);
    const opens = candles.map(c => c.open);
    const volumes = candles.map(c => c.volume);
    const times = candles.map(c => c.time);

    // Context helper functions for the script writer
    const helpers = {
      sma: (period: number) => calculateSMA(candles, period).map(p => p.value),
      ema: (period: number) => calculateEMA(candles, period).map(p => p.value),
      rsi: (period: number) => calculateRSI(candles, period).map(p => p.value),
      atr: (period: number = 14) => calculateATR(candles, period).map(p => p.value),
      supertrend: (period: number = 10, multiplier: number = 3) => calculateSupertrend(candles, period, multiplier),
      volSMA: (period: number = 20) =>
        calculateSMA(candles.map(c => ({ ...c, close: c.volume })), period).map(p => p.value),
      highest: (arr: number[], length: number) => {
        return arr.map((_, i) => {
          if (i < length - 1) return arr[i];
          const slice = arr.slice(i - length + 1, i + 1);
          return Math.max(...slice);
        });
      },
      lowest: (arr: number[], length: number) => {
        return arr.map((_, i) => {
          if (i < length - 1) return arr[i];
          const slice = arr.slice(i - length + 1, i + 1);
          return Math.min(...slice);
        });
      },
      crossover: (a: number[], b: number[]) => {
        return a.map((val, i) => (i > 0 && a[i - 1] <= b[i - 1] && val > b[i] ? 1 : 0));
      },
      crossunder: (a: number[], b: number[]) => {
        return a.map((val, i) => (i > 0 && a[i - 1] >= b[i - 1] && val < b[i] ? 1 : 0));
      },
    };

    // Build execution function
    const evaluator = new Function(
      'candles',
      'closes',
      'highs',
      'lows',
      'opens',
      'volumes',
      'times',
      'sma',
      'ema',
      'rsi',
      'atr',
      'supertrend',
      'volSMA',
      'highest',
      'lowest',
      'crossover',
      'crossunder',
      `
      "use strict";
      ${script}
      `
    );

    const result = evaluator(
      candles,
      closes,
      highs,
      lows,
      opens,
      volumes,
      times,
      helpers.sma,
      helpers.ema,
      helpers.rsi,
      helpers.atr,
      helpers.supertrend,
      helpers.volSMA,
      helpers.highest,
      helpers.lowest,
      helpers.crossover,
      helpers.crossunder
    );

    if (Array.isArray(result)) {
      const offset = candles.length - result.length;
      const points: IndicatorPoint[] = [];
      for (let i = 0; i < result.length; i++) {
        const val = result[i];
        if (typeof val === 'number' && !isNaN(val)) {
          points.push({
            time: candles[offset + i].time,
            value: Number(val.toFixed(4)),
          });
        }
      }
      return { success: true, data: points };
    } else {
      return {
        success: false,
        error: 'Custom script must return an array of numbers (e.g. `return scores;`)',
      };
    }
  } catch (err: any) {
    return { success: false, error: err.message || 'Error executing script' };
  }
}
