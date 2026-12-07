export interface Candle {
  time: number; // Unix timestamp in seconds
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export type Timeframe = '1m' | '5m' | '15m' | '1h' | '4h' | '1D';

export interface SymbolInfo {
  symbol: string;
  name: string;
  category: 'Crypto' | 'Stocks' | 'Forex' | 'Indian Indices' | 'Indian Stocks';
  basePrice: number;
  precision: number;
  minMove: number;
  yahooTicker?: string;
  fyersSymbol?: string; // e.g. NSE:NIFTY50-INDEX, NSE:TCS-EQ
}

export type DataSource = 'fyers' | 'yahoo';

export interface DataStatus {
  source: DataSource | null;
  marketOpen: boolean;
  error: string | null;
  lastBarTime: number | null;
  checkedAt: number | null; // unix seconds of the last successful fetch
}

export type IndicatorType =
  | 'SMA'
  | 'EMA'
  | 'BollingerBands'
  | 'Supertrend'
  | 'VWAP'
  | 'RSI'
  | 'MACD'
  | 'ATR'
  | 'Stochastic'
  | 'REASignals'
  | 'Custom';

export interface IndicatorConfig {
  id: string;
  type: IndicatorType;
  name: string;
  enabled: boolean;
  color: string;
  pane: 'main' | 'sub';
  params: Record<string, number | string | boolean>;
  customScript?: string;
}

export type SignalType = 'STRONG_BUY' | 'BUY' | 'NEUTRAL' | 'SELL' | 'STRONG_SELL';

export interface DetectedPattern {
  name: string;
  type: 'bullish' | 'bearish' | 'neutral';
  reliability: 'High' | 'Medium' | 'Low';
  description: string;
  timestamp: number;
}

export interface SupportResistanceLevel {
  price: number;
  type: 'support' | 'resistance';
  strength: number; // 1 to 5
  touches: number;
}

export interface REAReasoningResult {
  symbol: string;
  timeframe: Timeframe;
  timestamp: number;
  currentPrice: number;
  marketTrend: 'BULLISH' | 'BEARISH' | 'SIDEWAYS';
  trendStrength: number; // 0 - 100
  signal: SignalType;
  confidenceScore: number; // 0 - 100
  indicatorConsensusScore: number; // -100 (extreme bear) to +100 (extreme bull)
  indicatorBreakdown: {
    name: string;
    signal: 'BUY' | 'SELL' | 'NEUTRAL';
    value: string;
    details: string;
  }[];
  patterns: DetectedPattern[];
  levels: SupportResistanceLevel[];
  reasoningNarrative: string[];
}

export interface REAExecutionPlan {
  id: string;
  timestamp: number;
  symbol: string;
  direction: 'LONG' | 'SHORT';
  entryPrice: number;
  stopLoss: number;
  takeProfit1: number;
  takeProfit2: number;
  riskRewardRatio: number;
  recommendedPositionSize: number;
  riskAmountUSD: number;
  triggerCondition: string;
  status: 'PENDING' | 'EXECUTED' | 'DISMISSED';
}

export interface TradeOrder {
  id: string;
  timestamp: number;
  symbol: string;
  type: 'LONG' | 'SHORT';
  entryPrice: number;
  exitPrice?: number;
  currentPrice: number;
  quantity: number;
  stopLoss: number;
  takeProfit: number;
  status: 'OPEN' | 'CLOSED_WIN' | 'CLOSED_LOSS' | 'CANCELLED';
  pnl: number;
  pnlPercent: number;
  closeTimestamp?: number;
  notes?: string;
  openedByREA: boolean;
}

export interface REAAnalysisMetrics {
  totalTrades: number;
  winCount: number;
  lossCount: number;
  winRate: number;
  totalPnL: number;
  totalPnLPercent: number;
  profitFactor: number;
  maxDrawdown: number;
  averageWin: number;
  averageLoss: number;
  expectancy: number;
  sharpeRatio: number;
}
