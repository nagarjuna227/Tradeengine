import {
  Candle,
  Timeframe,
  DetectedPattern,
  SupportResistanceLevel,
  REAReasoningResult,
  REAExecutionPlan,
  TradeOrder,
  REAAnalysisMetrics,
  SignalType,
} from '../types';
import {
  calculateEMA,
  calculateRSI,
  calculateMACD,
  calculateBollingerBands,
  calculateATR,
  calculateSupertrend,
} from '../utils/indicators';
import { learnedModelApplies, scoreLearned, LEARNED_MODEL_INFO, LEARNED_WALK_FORWARD } from './reaModel';

/**
 * REA AGENT (Reasoning - Execution - Analysis)
 * Advanced Quantitative & Multi-Pattern Intelligence Engine
 */
export class REAAgent {
  /**
   * 1. REASONING ENGINE
   * Evaluates market structure, candlestick patterns, Smart Money (SMC) gaps,
   * RSI divergences, and multi-indicator consensus.
   */
  public static reason(
    candles: Candle[],
    symbol: string,
    timeframe: Timeframe
  ): REAReasoningResult {
    if (candles.length < 50) {
      return this.getFallbackReasoning(symbol, timeframe, candles);
    }

    const currentCandle = candles[candles.length - 1];
    const currentPrice = currentCandle.close;

    // 1. Calculate technical indicators
    const ema9 = calculateEMA(candles, 9);
    const ema21 = calculateEMA(candles, 21);
    const ema50 = calculateEMA(candles, 50);
    const rsi14 = calculateRSI(candles, 14);
    const macd = calculateMACD(candles, 12, 26, 9);
    const bb = calculateBollingerBands(candles, 20, 2);
    const atr = calculateATR(candles, 14);
    const supertrend = calculateSupertrend(candles, 10, 3);

    const latestEMA9 = ema9[ema9.length - 1]?.value ?? currentPrice;
    const latestEMA21 = ema21[ema21.length - 1]?.value ?? currentPrice;
    const latestEMA50 = ema50[ema50.length - 1]?.value ?? currentPrice;
    const latestRSI = rsi14[rsi14.length - 1]?.value ?? 50;
    const latestMACDHist = macd.histogram[macd.histogram.length - 1]?.value ?? 0;
    const prevMACDHist = macd.histogram[macd.histogram.length - 2]?.value ?? 0;
    const latestBBUpper = bb.upper[bb.upper.length - 1]?.value ?? currentPrice * 1.02;
    const latestBBLower = bb.lower[bb.lower.length - 1]?.value ?? currentPrice * 0.98;
    const latestSTDir = supertrend.direction[supertrend.direction.length - 1]?.dir ?? 1;

    // 2. Trend assessment
    let marketTrend: 'BULLISH' | 'BEARISH' | 'SIDEWAYS' = 'SIDEWAYS';
    let trendStrength = 50;

    if (latestEMA9 > latestEMA21 && latestEMA21 > latestEMA50) {
      marketTrend = 'BULLISH';
      trendStrength = 80;
    } else if (latestEMA9 < latestEMA21 && latestEMA21 < latestEMA50) {
      marketTrend = 'BEARISH';
      trendStrength = 80;
    } else {
      marketTrend = 'SIDEWAYS';
      trendStrength = 40;
    }

    // 3. Multi-indicator consensus scoring (-100 to +100)
    let consensusScore = 0;
    const indicatorBreakdown: REAReasoningResult['indicatorBreakdown'] = [];

    // EMA Trend
    if (latestEMA9 > latestEMA21) {
      consensusScore += 25;
      indicatorBreakdown.push({
        name: 'EMA Ribbon (9/21/50)',
        signal: 'BUY',
        value: `${latestEMA9} > ${latestEMA21}`,
        details: 'EMA 9 is above EMA 21 confirming short-term upside momentum.',
      });
    } else {
      consensusScore -= 25;
      indicatorBreakdown.push({
        name: 'EMA Ribbon (9/21/50)',
        signal: 'SELL',
        value: `${latestEMA9} < ${latestEMA21}`,
        details: 'EMA 9 is below EMA 21 reflecting bearish short-term pressure.',
      });
    }

    // RSI Momentum
    if (latestRSI < 32) {
      consensusScore += 25;
      indicatorBreakdown.push({
        name: 'RSI (14)',
        signal: 'BUY',
        value: latestRSI.toString(),
        details: 'Oversold condition (<32). High probability of mean reversion bounce.',
      });
    } else if (latestRSI > 68) {
      consensusScore -= 25;
      indicatorBreakdown.push({
        name: 'RSI (14)',
        signal: 'SELL',
        value: latestRSI.toString(),
        details: 'Overbought condition (>68). Potential exhaustion or pullback risk.',
      });
    } else if (latestRSI >= 50) {
      consensusScore += 10;
      indicatorBreakdown.push({
        name: 'RSI (14)',
        signal: 'BUY',
        value: latestRSI.toString(),
        details: 'RSI holding in positive bullish territory (>50).',
      });
    } else {
      consensusScore -= 10;
      indicatorBreakdown.push({
        name: 'RSI (14)',
        signal: 'SELL',
        value: latestRSI.toString(),
        details: 'RSI trading in weak bearish territory (<50).',
      });
    }

    // MACD Histogram
    if (latestMACDHist > 0 && latestMACDHist > prevMACDHist) {
      consensusScore += 20;
      indicatorBreakdown.push({
        name: 'MACD (12,26,9)',
        signal: 'BUY',
        value: `+${latestMACDHist}`,
        details: 'Histogram expanding positively; accelerating buyer impulse.',
      });
    } else if (latestMACDHist < 0 && latestMACDHist < prevMACDHist) {
      consensusScore -= 20;
      indicatorBreakdown.push({
        name: 'MACD (12,26,9)',
        signal: 'SELL',
        value: `${latestMACDHist}`,
        details: 'Histogram dropping deeper into negative zone; seller dominance.',
      });
    } else {
      indicatorBreakdown.push({
        name: 'MACD (12,26,9)',
        signal: 'NEUTRAL',
        value: `${latestMACDHist}`,
        details: 'MACD momentum converging with signal line; awaiting decisive shift.',
      });
    }

    // Supertrend
    if (latestSTDir === 1) {
      consensusScore += 15;
      indicatorBreakdown.push({
        name: 'Supertrend (10,3)',
        signal: 'BUY',
        value: 'Bullish',
        details: 'Trailing volatility stop is below price action, protecting trend.',
      });
    } else {
      consensusScore -= 15;
      indicatorBreakdown.push({
        name: 'Supertrend (10,3)',
        signal: 'SELL',
        value: 'Bearish',
        details: 'Trailing volatility stop is above price action, capping rallies.',
      });
    }

    // Bollinger Band Proximity
    const bbBandwidth = latestBBUpper - latestBBLower;
    const bbPosition = (currentPrice - latestBBLower) / (bbBandwidth || 1);
    if (bbPosition < 0.15) {
      consensusScore += 15;
      indicatorBreakdown.push({
        name: 'Bollinger Bands (20,2)',
        signal: 'BUY',
        value: `${(bbPosition * 100).toFixed(0)}% width`,
        details: 'Price touching Lower Bollinger Band, indicating oversold expansion.',
      });
    } else if (bbPosition > 0.85) {
      consensusScore -= 15;
      indicatorBreakdown.push({
        name: 'Bollinger Bands (20,2)',
        signal: 'SELL',
        value: `${(bbPosition * 100).toFixed(0)}% width`,
        details: 'Price touching Upper Bollinger Band, stretched outside standard deviation.',
      });
    }

    // 4. Expanded Pattern & Structural Intelligence Scanner
    const patterns = this.detectExpandedPatterns(candles, rsi14);
    for (const p of patterns) {
      const weight = p.reliability === 'High' ? 20 : 10;
      if (p.type === 'bullish') consensusScore += weight;
      if (p.type === 'bearish') consensusScore -= weight;
    }

    // Clamp consensus score
    consensusScore = Math.max(-100, Math.min(100, consensusScore));

    // 5. Signal classification
    let signal: SignalType = 'NEUTRAL';
    let confidence = Math.abs(consensusScore);
    let learnedNote: string | null = null;

    if (learnedModelApplies(symbol, timeframe)) {
      // Learned weights (training/train_rea.py) replace the hand-set scores here.
      const lr = scoreLearned({
        ema9: latestEMA9,
        ema21: latestEMA21,
        ema50: latestEMA50,
        rsi: latestRSI,
        macdHist: latestMACDHist,
        prevMacdHist: prevMACDHist,
        supertrendDir: latestSTDir,
        bbPosition: bbPosition,
        patterns,
      });
      const best = Math.max(lr.pLong, lr.pShort);
      consensusScore = Math.round(Math.max(-100, Math.min(100, (lr.pLong - lr.pShort) * 200)));
      confidence = Math.round(best * 100);
      if (best >= lr.threshold) {
        const strong = best >= lr.threshold + 0.1;
        signal = lr.pLong >= lr.pShort ? (strong ? 'STRONG_BUY' : 'BUY') : strong ? 'STRONG_SELL' : 'SELL';
      } else {
        signal = 'NEUTRAL';
      }
      const top = [...lr.contributions]
        .map(c => ({ ...c, edge: c.long - c.short }))
        .filter(c => Math.abs(c.edge) > 0.01)
        .sort((a, b) => Math.abs(b.edge) - Math.abs(a.edge))
        .slice(0, 3)
        .map(c => `${c.feature} ${c.edge > 0 ? 'favours long' : 'favours short'}`);
      indicatorBreakdown.unshift({
        name: 'Learned model (Nifty 5m)',
        signal: signal.includes('BUY') ? 'BUY' : signal.includes('SELL') ? 'SELL' : 'NEUTRAL',
        value: `P(long TP1) ${(lr.pLong * 100).toFixed(0)}% · P(short TP1) ${(lr.pShort * 100).toFixed(0)}%`,
        details: `Trade only when either is at least ${(lr.threshold * 100).toFixed(0)}%. ${
          top.length ? 'Strongest inputs: ' + top.join(', ') + '.' : ''
        }`,
      });
      const wf = LEARNED_WALK_FORWARD;
      learnedNote = `Learned weights (trained on ${LEARNED_MODEL_INFO.days} Nifty sessions, ${LEARNED_MODEL_INFO.first} to ${LEARNED_MODEL_INFO.last}). Out of sample ${wf.test_from} to ${wf.test_to}: ${wf.model.trades} trades, ${wf.model.avg_R}R a trade, vs ${wf.rules.avg_R}R for the hand-set rules.`;
    } else if (consensusScore >= 45) {
      signal = consensusScore >= 70 ? 'STRONG_BUY' : 'BUY';
    } else if (consensusScore <= -45) {
      signal = consensusScore <= -70 ? 'STRONG_SELL' : 'SELL';
    } else {
      signal = 'NEUTRAL';
      confidence = 50;
    }

    // 6. Support & Resistance detection
    const levels = this.findSupportResistance(candles);

    // 7. Reasoning narrative
    const reasoningNarrative = this.buildReasoningNarrative(
      symbol,
      timeframe,
      currentPrice,
      marketTrend,
      signal,
      confidence,
      patterns,
      latestRSI,
      levels
    );
    if (learnedNote) reasoningNarrative.push(learnedNote);

    return {
      symbol,
      timeframe,
      timestamp: currentCandle.time,
      currentPrice,
      marketTrend,
      trendStrength,
      signal,
      confidenceScore: Math.round(confidence),
      indicatorConsensusScore: consensusScore,
      indicatorBreakdown,
      patterns,
      levels,
      reasoningNarrative,
    };
  }

  /**
   * 2. EXECUTION ENGINE
   * Builds an exact trade setup with precise entry, stop-loss, take-profit, R:R, and position size.
   */
  public static execute(
    reasoning: REAReasoningResult,
    candles: Candle[],
    accountBalance: number = 100000,
    riskPercentage: number = 2
  ): REAExecutionPlan | null {
    if (reasoning.signal === 'NEUTRAL') {
      return null;
    }

    const direction: 'LONG' | 'SHORT' =
      reasoning.signal === 'STRONG_BUY' || reasoning.signal === 'BUY' ? 'LONG' : 'SHORT';

    const currentPrice = reasoning.currentPrice;
    const atrList = calculateATR(candles, 14);
    const atrValue = atrList[atrList.length - 1]?.value ?? currentPrice * 0.015;

    let stopLoss = 0;
    let takeProfit1 = 0;
    let takeProfit2 = 0;

    if (direction === 'LONG') {
      const nearbySupport = reasoning.levels
        .filter(l => l.type === 'support' && l.price < currentPrice)
        .sort((a, b) => b.price - a.price)[0];

      const structuralSL = nearbySupport ? nearbySupport.price - atrValue * 0.3 : currentPrice - atrValue * 1.5;
      stopLoss = Number(Math.max(0.0001, structuralSL).toFixed(2));

      const riskDist = currentPrice - stopLoss;
      takeProfit1 = Number((currentPrice + riskDist * 1.8).toFixed(2));
      takeProfit2 = Number((currentPrice + riskDist * 3.0).toFixed(2));
    } else {
      const nearbyResistance = reasoning.levels
        .filter(l => l.type === 'resistance' && l.price > currentPrice)
        .sort((a, b) => a.price - b.price)[0];

      const structuralSL = nearbyResistance ? nearbyResistance.price + atrValue * 0.3 : currentPrice + atrValue * 1.5;
      stopLoss = Number(structuralSL.toFixed(2));

      const riskDist = stopLoss - currentPrice;
      takeProfit1 = Number(Math.max(0.0001, currentPrice - riskDist * 1.8).toFixed(2));
      takeProfit2 = Number(Math.max(0.0001, currentPrice - riskDist * 3.0).toFixed(2));
    }

    const riskPerShare = Math.abs(currentPrice - stopLoss);
    const riskDollarAmount = accountBalance * (riskPercentage / 100);
    const positionSize = riskPerShare > 0 ? Number((riskDollarAmount / riskPerShare).toFixed(4)) : 0;
    const riskRewardRatio = Number((Math.abs(takeProfit1 - currentPrice) / (riskPerShare || 1)).toFixed(2));

    const triggerCondition =
      direction === 'LONG'
        ? `Execute Market LONG on structural confirmation. Invalidate below SL ${stopLoss}.`
        : `Execute Market SHORT on breakdown confirmation. Invalidate above SL ${stopLoss}.`;

    return {
      id: `rea-plan-${Date.now()}`,
      timestamp: Math.floor(Date.now() / 1000),
      symbol: reasoning.symbol,
      direction,
      entryPrice: currentPrice,
      stopLoss,
      takeProfit1,
      takeProfit2,
      riskRewardRatio,
      recommendedPositionSize: positionSize,
      riskAmountUSD: Number(riskDollarAmount.toFixed(2)),
      triggerCondition,
      status: 'PENDING',
    };
  }

  /**
   * 3. ANALYSIS ENGINE
   * Computes statistical performance metrics on executed trade orders.
   */
  public static analyze(orders: TradeOrder[], initialCapital: number = 100000): REAAnalysisMetrics {
    const closedOrders = orders.filter(
      o => o.status === 'CLOSED_WIN' || o.status === 'CLOSED_LOSS'
    );

    if (closedOrders.length === 0) {
      return {
        totalTrades: 0,
        winCount: 0,
        lossCount: 0,
        winRate: 0,
        totalPnL: 0,
        totalPnLPercent: 0,
        profitFactor: 0,
        maxDrawdown: 0,
        averageWin: 0,
        averageLoss: 0,
        expectancy: 0,
        sharpeRatio: 0,
      };
    }

    const wins = closedOrders.filter(o => o.status === 'CLOSED_WIN');
    const losses = closedOrders.filter(o => o.status === 'CLOSED_LOSS');

    const totalPnL = closedOrders.reduce((sum, o) => sum + o.pnl, 0);
    const totalWinPnL = wins.reduce((sum, o) => sum + o.pnl, 0);
    const totalLossPnL = Math.abs(losses.reduce((sum, o) => sum + o.pnl, 0));

    const winRate = Number(((wins.length / closedOrders.length) * 100).toFixed(1));
    const profitFactor = totalLossPnL > 0 ? Number((totalWinPnL / totalLossPnL).toFixed(2)) : totalWinPnL > 0 ? 99 : 0;
    const averageWin = wins.length > 0 ? Number((totalWinPnL / wins.length).toFixed(2)) : 0;
    const averageLoss = losses.length > 0 ? Number((totalLossPnL / losses.length).toFixed(2)) : 0;

    let peakCapital = initialCapital;
    let currentCapital = initialCapital;
    let maxDrawdown = 0;

    for (const order of closedOrders) {
      currentCapital += order.pnl;
      if (currentCapital > peakCapital) {
        peakCapital = currentCapital;
      }
      const dd = ((peakCapital - currentCapital) / peakCapital) * 100;
      if (dd > maxDrawdown) {
        maxDrawdown = dd;
      }
    }

    const expectancy =
      closedOrders.length > 0
        ? Number(((winRate / 100) * averageWin - ((100 - winRate) / 100) * averageLoss).toFixed(2))
        : 0;

    return {
      totalTrades: closedOrders.length,
      winCount: wins.length,
      lossCount: losses.length,
      winRate,
      totalPnL: Number(totalPnL.toFixed(2)),
      totalPnLPercent: Number(((totalPnL / initialCapital) * 100).toFixed(2)),
      profitFactor,
      maxDrawdown: Number(maxDrawdown.toFixed(2)),
      averageWin,
      averageLoss,
      expectancy,
      sharpeRatio: Number(((expectancy / (averageLoss || 1)) * 1.5).toFixed(2)),
    };
  }

  // --- EXPANDED PATTERN SCANNER ---

  private static detectExpandedPatterns(
    candles: Candle[],
    rsiSeries: { time: number; value: number }[]
  ): DetectedPattern[] {
    const patterns: DetectedPattern[] = [];
    const len = candles.length;
    if (len < 5) return patterns;

    const c0 = candles[len - 1]; // current bar
    const c1 = candles[len - 2]; // 1 bar ago
    const c2 = candles[len - 3]; // 2 bars ago
    const c3 = candles[len - 4]; // 3 bars ago

    const body0 = Math.abs(c0.close - c0.open);
    const body1 = Math.abs(c1.close - c1.open);
    const body2 = Math.abs(c2.close - c2.open);
    const range0 = c0.high - c0.low || 0.0001;
    const lowerWick0 = Math.min(c0.open, c0.close) - c0.low;
    const upperWick0 = c0.high - Math.max(c0.open, c0.close);

    // 1. RSI Divergence Scanner (High Reliability Leading Indicator)
    if (rsiSeries.length >= 15 && len >= 15) {
      const recentRSI = rsiSeries.slice(-15);
      const recentCandles = candles.slice(-15);

      // Find local swing lows in price & RSI
      let lowestPriceIdx = 0;
      let secondLowestPriceIdx = 0;
      let minPrice = Infinity;

      for (let i = 0; i < recentCandles.length - 2; i++) {
        if (recentCandles[i].low < minPrice) {
          minPrice = recentCandles[i].low;
          lowestPriceIdx = i;
        }
      }

      // Check Regular Bullish Divergence (Price Lower Low + RSI Higher Low)
      const currentLow = c0.low;
      const currentRsi = recentRSI[recentRSI.length - 1]?.value ?? 50;
      const priorLowPrice = recentCandles[lowestPriceIdx]?.low ?? currentLow;
      const priorRsi = recentRSI[lowestPriceIdx]?.value ?? currentRsi;

      if (currentLow <= priorLowPrice && currentRsi > priorRsi + 3 && currentRsi < 45) {
        patterns.push({
          name: 'Bullish RSI Divergence',
          type: 'bullish',
          reliability: 'High',
          description: `Price reached new low (${currentLow}) but RSI formed higher low (${currentRsi.toFixed(1)} vs ${priorRsi.toFixed(1)}).`,
          timestamp: c0.time,
        });
      }

      // Check Regular Bearish Divergence (Price Higher High + RSI Lower High)
      let highestPriceIdx = 0;
      let maxPrice = -Infinity;
      for (let i = 0; i < recentCandles.length - 2; i++) {
        if (recentCandles[i].high > maxPrice) {
          maxPrice = recentCandles[i].high;
          highestPriceIdx = i;
        }
      }

      const currentHigh = c0.high;
      const priorHighPrice = recentCandles[highestPriceIdx]?.high ?? currentHigh;
      const priorHighRsi = recentRSI[highestPriceIdx]?.value ?? currentRsi;

      if (currentHigh >= priorHighPrice && currentRsi < priorHighRsi - 3 && currentRsi > 55) {
        patterns.push({
          name: 'Bearish RSI Divergence',
          type: 'bearish',
          reliability: 'High',
          description: `Price made new high (${currentHigh}) but RSI failed to confirm with lower peak (${currentRsi.toFixed(1)} vs ${priorHighRsi.toFixed(1)}).`,
          timestamp: c0.time,
        });
      }
    }

    // 2. Smart Money Concepts (SMC) — Fair Value Gap (FVG)
    // Bullish FVG: Low of candle 0 is higher than High of candle 2 (leaves unfilled gap)
    if (c0.low > c2.high && c1.close > c1.open) {
      patterns.push({
        name: 'Bullish Fair Value Gap (FVG)',
        type: 'bullish',
        reliability: 'High',
        description: `Institutional liquidity gap detected between ${c2.high} and ${c0.low}. High support zone.`,
        timestamp: c0.time,
      });
    }

    // Bearish FVG: High of candle 0 is lower than Low of candle 2 (leaves unfilled gap)
    if (c0.high < c2.low && c1.close < c1.open) {
      patterns.push({
        name: 'Bearish Fair Value Gap (FVG)',
        type: 'bearish',
        reliability: 'High',
        description: `Institutional liquidity gap detected between ${c0.high} and ${c2.low}. High resistance zone.`,
        timestamp: c0.time,
      });
    }

    // 3. Smart Money Concepts — Liquidity Sweep / Stop Hunt
    // Price sweeps above previous swing high but closes back below it
    if (c0.high > c1.high && c0.close < c1.high && upperWick0 > body0 * 1.5) {
      patterns.push({
        name: 'Liquidity Sweep (Stop Hunt Highs)',
        type: 'bearish',
        reliability: 'High',
        description: `Price swept buy-side liquidity above ${c1.high} and aggressively rejected lower.`,
        timestamp: c0.time,
      });
    }

    // Price sweeps below previous swing low but closes back above it
    if (c0.low < c1.low && c0.close > c1.low && lowerWick0 > body0 * 1.5) {
      patterns.push({
        name: 'Liquidity Sweep (Stop Hunt Lows)',
        type: 'bullish',
        reliability: 'High',
        description: `Price swept sell-side liquidity below ${c1.low} and violently bounced back inside range.`,
        timestamp: c0.time,
      });
    }

    // 4. Multi-Candle Reversals: Morning Star & Evening Star
    // Morning Star: Large Bearish bar -> Small Doji/Star -> Strong Bullish bar closing > 50% of bar 2
    if (
      c2.close < c2.open &&
      body2 > range0 * 0.4 &&
      body1 < body2 * 0.4 &&
      c0.close > c0.open &&
      c0.close >= (c2.open + c2.close) / 2
    ) {
      patterns.push({
        name: 'Morning Star Reversal',
        type: 'bullish',
        reliability: 'High',
        description: 'Classic 3-candle bottom reversal: Bearish cascade -> Star base -> Strong bullish takeover.',
        timestamp: c0.time,
      });
    }

    // Evening Star: Large Bullish bar -> Small Star -> Strong Bearish waterfall closing > 50% into bar 2
    if (
      c2.close > c2.open &&
      body2 > range0 * 0.4 &&
      body1 < body2 * 0.4 &&
      c0.close < c0.open &&
      c0.close <= (c2.open + c2.close) / 2
    ) {
      patterns.push({
        name: 'Evening Star Reversal',
        type: 'bearish',
        reliability: 'High',
        description: 'Classic 3-candle top reversal: Bullish rally -> Top star -> Violent bearish rejection.',
        timestamp: c0.time,
      });
    }

    // 5. Inside Bar / Harami (Volatility Compression & Breakout Squeeze)
    if (c0.high <= c1.high && c0.low >= c1.low) {
      patterns.push({
        name: 'Inside Bar (Volatility Squeeze)',
        type: 'neutral',
        reliability: 'Medium',
        description: `Range contraction completely enclosed within previous bar (${c1.low} - ${c1.high}). Watch for imminent breakout.`,
        timestamp: c0.time,
      });
    }

    // 6. Three White Soldiers & Three Black Crows
    if (
      c0.close > c0.open &&
      c1.close > c1.open &&
      c2.close > c2.open &&
      c0.close > c1.close &&
      c1.close > c2.close
    ) {
      patterns.push({
        name: 'Three White Soldiers',
        type: 'bullish',
        reliability: 'High',
        description: 'Consecutive strong bullish closes confirming persistent institutional accumulation.',
        timestamp: c0.time,
      });
    }

    if (
      c0.close < c0.open &&
      c1.close < c1.open &&
      c2.close < c2.open &&
      c0.close < c1.close &&
      c1.close < c2.close
    ) {
      patterns.push({
        name: 'Three Black Crows',
        type: 'bearish',
        reliability: 'High',
        description: 'Consecutive heavy bearish waterfall closes indicating strong institutional distribution.',
        timestamp: c0.time,
      });
    }

    // 7. Bullish & Bearish Engulfing
    if (c1.close < c1.open && c0.close > c0.open && c0.open <= c1.close && c0.close >= c1.open && body0 > body1) {
      patterns.push({
        name: 'Bullish Engulfing',
        type: 'bullish',
        reliability: 'High',
        description: 'Strong buyer takeover engulfing the preceding bearish body.',
        timestamp: c0.time,
      });
    }

    if (c1.close > c1.open && c0.close < c0.open && c0.open >= c1.close && c0.close <= c1.open && body0 > body1) {
      patterns.push({
        name: 'Bearish Engulfing',
        type: 'bearish',
        reliability: 'High',
        description: 'Sellers overwhelmed buyers, completely engulfing the prior candle.',
        timestamp: c0.time,
      });
    }

    // 8. Hammer / Pinbar & Shooting Star
    if (lowerWick0 >= 2 * body0 && upperWick0 <= body0 * 0.5) {
      patterns.push({
        name: 'Hammer / Bullish Pinbar',
        type: 'bullish',
        reliability: 'Medium',
        description: 'Aggressive price rejection from lows indicating buying support.',
        timestamp: c0.time,
      });
    }

    if (upperWick0 >= 2 * body0 && lowerWick0 <= body0 * 0.5) {
      patterns.push({
        name: 'Shooting Star / Bearish Pinbar',
        type: 'bearish',
        reliability: 'Medium',
        description: 'Sellers defended highs aggressively, leaving a long upper shadow.',
        timestamp: c0.time,
      });
    }

    // 9. Doji
    if (body0 / range0 < 0.1) {
      patterns.push({
        name: 'Doji',
        type: 'neutral',
        reliability: 'Medium',
        description: 'Indecision candle with near equal open and close prices.',
        timestamp: c0.time,
      });
    }

    return patterns;
  }

  private static findSupportResistance(candles: Candle[], lookback: number = 60): SupportResistanceLevel[] {
    const levels: SupportResistanceLevel[] = [];
    const recent = candles.slice(-lookback);

    for (let i = 2; i < recent.length - 2; i++) {
      const prev2 = recent[i - 2];
      const prev1 = recent[i - 1];
      const curr = recent[i];
      const next1 = recent[i + 1];
      const next2 = recent[i + 2];

      if (curr.high > prev1.high && curr.high > prev2.high && curr.high > next1.high && curr.high > next2.high) {
        levels.push({
          price: Number(curr.high.toFixed(2)),
          type: 'resistance',
          strength: 3,
          touches: 1,
        });
      }

      if (curr.low < prev1.low && curr.low < prev2.low && curr.low < next1.low && curr.low < next2.low) {
        levels.push({
          price: Number(curr.low.toFixed(2)),
          type: 'support',
          strength: 3,
          touches: 1,
        });
      }
    }

    const clustered: SupportResistanceLevel[] = [];
    for (const lvl of levels) {
      const existing = clustered.find(c => Math.abs(c.price - lvl.price) / lvl.price < 0.004);
      if (existing) {
        existing.touches += 1;
        existing.strength = Math.min(5, existing.strength + 1);
      } else {
        clustered.push(lvl);
      }
    }

    return clustered.slice(-6);
  }

  private static buildReasoningNarrative(
    symbol: string,
    timeframe: Timeframe,
    currentPrice: number,
    marketTrend: string,
    signal: SignalType,
    confidence: number,
    patterns: DetectedPattern[],
    rsi: number,
    levels: SupportResistanceLevel[]
  ): string[] {
    const notes: string[] = [];

    notes.push(
      `Market Structure: ${symbol} is exhibiting a ${marketTrend.toLowerCase()} bias on the ${timeframe} timeframe.`
    );

    if (patterns.length > 0) {
      notes.push(
        `Pattern Analysis: Detected ${patterns.map(p => `"${p.name}" (${p.reliability} reliability)`).join(', ')}.`
      );
    } else {
      notes.push(`Candle Behavior: Consolidating around current price of ${currentPrice}.`);
    }

    notes.push(
      `Momentum Context: RSI(14) at ${rsi.toFixed(1)} confirms ${
        rsi > 70 ? 'overbought stretch' : rsi < 30 ? 'oversold absorption' : 'balanced momentum equilibrium'
      }.`
    );

    const nearestRes = levels.find(l => l.type === 'resistance');
    const nearestSup = levels.find(l => l.type === 'support');
    if (nearestRes || nearestSup) {
      notes.push(
        `Key Structural Zones: Resistance identified near ${nearestRes?.price ?? 'N/A'}, Support near ${
          nearestSup?.price ?? 'N/A'
        }.`
      );
    }

    notes.push(
      `Synthesized Recommendation: ${signal} with ${confidence}% algorithmic confidence score.`
    );

    return notes;
  }

  private static getFallbackReasoning(
    symbol: string,
    timeframe: Timeframe,
    candles: Candle[]
  ): REAReasoningResult {
    const lastPrice = candles[candles.length - 1]?.close ?? 100;
    return {
      symbol,
      timeframe,
      timestamp: Math.floor(Date.now() / 1000),
      currentPrice: lastPrice,
      marketTrend: 'SIDEWAYS',
      trendStrength: 50,
      signal: 'NEUTRAL',
      confidenceScore: 50,
      indicatorConsensusScore: 0,
      indicatorBreakdown: [],
      patterns: [],
      levels: [],
      reasoningNarrative: ['Initializing price feeds... accumulating historical bars for comprehensive analysis.'],
    };
  }
}
