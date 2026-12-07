import { Candle, DataSource, SymbolInfo, Timeframe } from '../types';
import { api, NseSymbolList } from '../api/client';

/**
 * Real market data only. Bars come from Fyers (through the backend) when you are
 * signed in and the symbol is an Indian one, otherwise from Yahoo Finance (through
 * the Vite proxy). Nothing is simulated: if neither source answers, the caller gets
 * an error to show, not made-up candles.
 */

const POPULAR_NAMES: Record<string, string> = {
  RELIANCE: 'Reliance Industries Limited',
  TCS: 'Tata Consultancy Services Limited',
  HDFCBANK: 'HDFC Bank Limited',
  INFY: 'Infosys Limited',
  ICICIBANK: 'ICICI Bank Limited',
  SBIN: 'State Bank of India',
  ITC: 'ITC Limited',
  TMPV: 'Tata Motors Passenger Vehicles Limited',
};

// Indices and popular symbols, shown before you type. Every other NSE stock comes
// from NSE's own list (loadNseSymbols).
export const SUPPORTED_SYMBOLS: SymbolInfo[] = [
  // Indian Indices
  { symbol: 'NIFTY 50', name: 'NIFTY 50 Index', category: 'Indian Indices', basePrice: 0, precision: 2, minMove: 0.05, yahooTicker: '^NSEI', fyersSymbol: 'NSE:NIFTY50-INDEX' },
  { symbol: 'BANK NIFTY', name: 'Nifty Bank Index', category: 'Indian Indices', basePrice: 0, precision: 2, minMove: 0.05, yahooTicker: '^NSEBANK', fyersSymbol: 'NSE:NIFTYBANK-INDEX' },
  { symbol: 'SENSEX', name: 'BSE Sensex 30', category: 'Indian Indices', basePrice: 0, precision: 2, minMove: 0.05, yahooTicker: '^BSESN', fyersSymbol: 'BSE:SENSEX-INDEX' },

  // Popular NSE stocks
  ...['RELIANCE', 'TCS', 'HDFCBANK', 'INFY', 'ICICIBANK', 'SBIN', 'ITC', 'TMPV'].map(s =>
    nseStock(s, '', 'EQ')
  ),

  // Global & Crypto
  { symbol: 'BTC/USDT', name: 'Bitcoin', category: 'Crypto', basePrice: 0, precision: 2, minMove: 0.1, yahooTicker: 'BTC-USD' },
  { symbol: 'ETH/USDT', name: 'Ethereum', category: 'Crypto', basePrice: 0, precision: 2, minMove: 0.05, yahooTicker: 'ETH-USD' },
  { symbol: 'SOL/USDT', name: 'Solana', category: 'Crypto', basePrice: 0, precision: 2, minMove: 0.01, yahooTicker: 'SOL-USD' },
  { symbol: 'NVDA', name: 'NVIDIA Corp', category: 'Stocks', basePrice: 0, precision: 2, minMove: 0.01, yahooTicker: 'NVDA' },
  { symbol: 'AAPL', name: 'Apple Inc', category: 'Stocks', basePrice: 0, precision: 2, minMove: 0.01, yahooTicker: 'AAPL' },
  { symbol: 'TSLA', name: 'Tesla Inc', category: 'Stocks', basePrice: 0, precision: 2, minMove: 0.01, yahooTicker: 'TSLA' },
  { symbol: 'EUR/USD', name: 'Euro / US Dollar', category: 'Forex', basePrice: 0, precision: 5, minMove: 0.00001, yahooTicker: 'EURUSD=X' },
];


/** An NSE equity as a chart symbol (Yahoo SYMBOL.NS, Fyers NSE:SYMBOL-SERIES). */
export function nseStock(symbol: string, name: string, series: string): SymbolInfo {
  return {
    symbol,
    name: name || POPULAR_NAMES[symbol] || symbol,
    category: 'Indian Stocks',
    basePrice: 0,
    precision: 2,
    minMove: 0.05,
    yahooTicker: `${symbol}.NS`,
    fyersSymbol: `NSE:${symbol}-${series}`,
  };
}

/** Every NSE equity from NSE's EQUITY_L.csv (via the backend). */
export async function loadNseSymbols(): Promise<{ symbols: SymbolInfo[]; info: Omit<NseSymbolList, 'symbols'> }> {
  const list = await api.nseSymbols();
  const { symbols, ...info } = list;
  return { symbols: symbols.map(s => nseStock(s.symbol, s.name, s.series)), info };
}

export function getTimeframeSeconds(tf: Timeframe): number {
  switch (tf) {
    case '1m': return 60;
    case '5m': return 300;
    case '15m': return 900;
    case '1h': return 3600;
    case '4h': return 14400;
    case '1D': return 86400;
  }
}

export interface ChartData {
  candles: Candle[];
  source: DataSource;
  marketOpen: boolean;
}

const IST_OFFSET_S = 330 * 60;
const istDay = (unix: number) => new Date((unix + IST_OFFSET_S) * 1000).toISOString().slice(0, 10);
const nowS = () => Math.floor(Date.now() / 1000);

/** NSE / BSE regular session, 09:15-15:30 IST on a weekday, and the data has a bar from today
 *  (no bar today = a holiday or not yet open). */
function indianMarketOpen(candles: Candle[]): boolean {
  const now = nowS();
  const d = new Date((now + IST_OFFSET_S) * 1000);
  const mins = d.getUTCHours() * 60 + d.getUTCMinutes();
  const weekday = d.getUTCDay() >= 1 && d.getUTCDay() <= 5;
  const last = candles[candles.length - 1];
  return weekday && mins >= 9 * 60 + 15 && mins < 15 * 60 + 30 && !!last && istDay(last.time) === istDay(now);
}

const FYERS_RES: Record<Timeframe, { res: string; days: number }> = {
  '1m': { res: '1', days: 3 },
  '5m': { res: '5', days: 7 },
  '15m': { res: '15', days: 20 },
  '1h': { res: '60', days: 60 },
  '4h': { res: '240', days: 120 },
  '1D': { res: 'D', days: 365 },
};

async function fetchFyers(sym: SymbolInfo, tf: Timeframe): Promise<ChartData> {
  const { res, days } = FYERS_RES[tf];
  const rows = await api.chartCandles(sym.fyersSymbol as string, res, days);
  if (rows.length === 0) throw new Error(`Fyers returned no ${tf} bars for ${sym.symbol}`);
  const candles = rows.map(r => ({ ...r, volume: r.volume || 0 }));
  return { candles, source: 'fyers', marketOpen: indianMarketOpen(candles) };
}

const YAHOO_RANGE: Record<Timeframe, { interval: string; range: string }> = {
  '1m': { interval: '1m', range: '1d' },
  '5m': { interval: '5m', range: '5d' },
  '15m': { interval: '15m', range: '5d' },
  '1h': { interval: '60m', range: '1mo' },
  '4h': { interval: '60m', range: '1mo' },
  '1D': { interval: '1d', range: '1y' },
};

async function fetchYahoo(sym: SymbolInfo, tf: Timeframe): Promise<ChartData> {
  if (!sym.yahooTicker) throw new Error(`${sym.symbol} has no Yahoo ticker`);
  const { interval, range } = YAHOO_RANGE[tf];
  const url = `/api/yahoo/v8/finance/chart/${encodeURIComponent(sym.yahooTicker)}?interval=${interval}&range=${range}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Yahoo Finance answered HTTP ${res.status} for ${sym.yahooTicker}`);
  const data = await res.json();
  const result = data?.chart?.result?.[0];
  if (!result) throw new Error(data?.chart?.error?.description || `Yahoo Finance has no data for ${sym.yahooTicker}`);

  const ts: number[] = result.timestamp || [];
  const q = result.indicators?.quote?.[0] || {};
  const p = sym.precision;
  const candles: Candle[] = [];
  for (let i = 0; i < ts.length; i++) {
    const o = q.open?.[i], h = q.high?.[i], l = q.low?.[i], c = q.close?.[i];
    if ([o, h, l, c].some(v => v === null || v === undefined || Number.isNaN(v))) continue;
    candles.push({
      time: ts[i],
      open: Number(o.toFixed(p)),
      high: Number(h.toFixed(p)),
      low: Number(l.toFixed(p)),
      close: Number(c.toFixed(p)),
      volume: q.volume?.[i] || 0,
    });
  }
  if (candles.length === 0) throw new Error(`Yahoo Finance returned no bars for ${sym.yahooTicker}`);

  const reg = result.meta?.currentTradingPeriod?.regular;
  const now = nowS();
  const marketOpen = sym.category.startsWith('Indian')
    ? indianMarketOpen(candles)
    : !!reg && now >= reg.start && now < reg.end;
  return { candles, source: 'yahoo', marketOpen };
}

/** Real bars for a symbol: Fyers first when signed in, else Yahoo. Throws if neither works. */
export async function fetchChartData(sym: SymbolInfo, tf: Timeframe, fyersSignedIn: boolean): Promise<ChartData> {
  let fyersError: string | null = null;
  if (fyersSignedIn && sym.fyersSymbol) {
    try {
      return await fetchFyers(sym, tf);
    } catch (e) {
      fyersError = e instanceof Error ? e.message : String(e);
    }
  }
  try {
    return await fetchYahoo(sym, tf);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    throw new Error(fyersError ? `Fyers: ${fyersError}. Yahoo: ${msg}` : msg);
  }
}
