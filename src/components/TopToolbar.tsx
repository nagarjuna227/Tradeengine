import React, { useState } from 'react';
import {
  Search,
  SlidersHorizontal,
  Code2,
  Bot,
  FlaskConical,
  Database,
  TrendingUp,
  TrendingDown,
  BarChart2,
  Activity,
  History,
  Sparkles,
  ChevronDown, Radar } from 'lucide-react';
import { SymbolInfo, Timeframe, Candle, SignalType, DataStatus } from '../types';
import { SUPPORTED_SYMBOLS } from '../utils/marketData';

const MAX_RESULTS = 60;

/** Exact symbol, then symbol prefix, then symbol contains, then name contains. */
function searchSymbols(all: SymbolInfo[], query: string): SymbolInfo[] {
  const q = query.trim().toUpperCase();
  if (!q) return SUPPORTED_SYMBOLS;
  const rank = (s: SymbolInfo) => {
    const sym = s.symbol.toUpperCase();
    if (sym === q) return 0;
    if (sym.startsWith(q)) return 1;
    if (sym.includes(q)) return 2;
    if (s.name.toUpperCase().includes(q)) return 3;
    return -1;
  };
  return all
    .map(s => [s, rank(s)] as const)
    .filter(([, r]) => r >= 0)
    .sort((a, b) => a[1] - b[1] || a[0].symbol.localeCompare(b[0].symbol))
    .slice(0, MAX_RESULTS)
    .map(([s]) => s);
}

function statusPill(st: DataStatus): { text: string; title: string; cls: string } {
  const at = st.checkedAt ? new Date(st.checkedAt * 1000).toLocaleTimeString() : '';
  const src = st.source === 'fyers' ? 'Fyers' : 'Yahoo';
  if (st.error && !st.source) return { text: 'No data', title: st.error, cls: 'bg-rose-500/15 text-rose-400 border-rose-500/40' };
  if (!st.source) return { text: 'Loading…', title: '', cls: 'bg-[#2a2e39] text-[#787b86] border-[#363a45]' };
  if (st.error) return { text: `${src} · retrying`, title: `${st.error} (showing the last real bars)`, cls: 'bg-amber-500/15 text-amber-400 border-amber-500/40' };
  if (!st.marketOpen) return { text: `${src} · market closed`, title: `Real bars; last checked ${at}`, cls: 'bg-[#2a2e39] text-[#b2b5be] border-[#363a45]' };
  return st.source === 'fyers'
    ? { text: 'LIVE · Fyers', title: `Refreshed every 10 s; last ${at}`, cls: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/40' }
    : { text: 'Yahoo · may be delayed', title: `Refreshed every 10 s; last ${at}. Sign in to Fyers for exchange data.`, cls: 'bg-amber-500/15 text-amber-400 border-amber-500/40' };
}

interface TopToolbarProps {
  currentSymbol: SymbolInfo;
  onSelectSymbol: (symbol: SymbolInfo) => void;
  timeframe: Timeframe;
  onSelectTimeframe: (tf: Timeframe) => void;
  chartType: 'candles' | 'line' | 'area';
  onChangeChartType: (type: 'candles' | 'line' | 'area') => void;
  onOpenIndicators: () => void;
  activeIndicatorCount: number;
  onOpenScriptStudio: () => void;
  isREAPanelOpen: boolean;
  onToggleREAPanel: () => void;
  reaSignal: SignalType;
  reaConfidence: number;
  activeCandle: Candle | null;
  prevCandle: Candle | null;
  onOpenTradeHistory: () => void;
  accountBalance: number;
  openPnL: number;
  onOpenOrderTicket: (direction: 'LONG' | 'SHORT') => void;
  onOpenBacktest: () => void;
  onOpenScreener: () => void;
  onOpenData: () => void;
  fyersConnected: boolean | null; // null = backend not reachable
  symbols: SymbolInfo[];
  nseCount: number | null; // NSE equities loaded into the search, null if the list failed
  dataStatus: DataStatus;
}

export const TopToolbar: React.FC<TopToolbarProps> = ({
  currentSymbol,
  onSelectSymbol,
  timeframe,
  onSelectTimeframe,
  chartType,
  onChangeChartType,
  onOpenIndicators,
  activeIndicatorCount,
  onOpenScriptStudio,
  isREAPanelOpen,
  onToggleREAPanel,
  reaSignal,
  reaConfidence,
  activeCandle,
  prevCandle,
  onOpenTradeHistory,
  accountBalance,
  openPnL,
  onOpenOrderTicket,
  onOpenBacktest,
  onOpenScreener,
  onOpenData,
  fyersConnected,
  symbols,
  nseCount,
  dataStatus,
}) => {
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const timeframes: Timeframe[] = ['1m', '5m', '15m', '1h', '4h', '1D'];

  const currentPrice = activeCandle?.close ?? currentSymbol.basePrice;
  const startPrice = prevCandle?.open ?? currentPrice;
  const priceChange = currentPrice - startPrice;
  const priceChangePercent = (priceChange / (startPrice || 1)) * 100;
  const isPositive = priceChange >= 0;

  const filteredSymbols = searchSymbols(symbols, searchQuery);
  const pill = statusPill(dataStatus);

  const getSignalBadgeColor = (sig: SignalType) => {
    switch (sig) {
      case 'STRONG_BUY':
        return 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40 animate-pulse';
      case 'BUY':
        return 'bg-green-500/20 text-green-400 border-green-500/40';
      case 'STRONG_SELL':
        return 'bg-rose-500/20 text-rose-400 border-rose-500/40 animate-pulse';
      case 'SELL':
        return 'bg-red-500/20 text-red-400 border-red-500/40';
      default:
        return 'bg-gray-700/40 text-gray-400 border-gray-600/40';
    }
  };

  return (
    <header className="h-12 bg-[#1e222d] border-b border-[#2a2e39] flex items-center justify-between px-3 text-xs select-none relative z-30">
      {/* Left section: Symbol, Timeframes, Chart Type */}
      <div className="flex items-center gap-2">
        {/* Symbol Selector */}
        <div className="relative">
          <button
            onClick={() => setIsSearchOpen(!isSearchOpen)}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded hover:bg-[#2a2e39] text-white font-semibold transition-colors"
          >
            <span className="text-sm font-bold tracking-wide">{currentSymbol.symbol}</span>
            <span className="text-[10px] text-[#787b86] font-normal uppercase bg-[#2a2e39] px-1.5 py-0.5 rounded">
              {currentSymbol.category}
            </span>
            <ChevronDown className="w-3.5 h-3.5 text-[#787b86]" />
          </button>

          {/* Search Dropdown */}
          {isSearchOpen && (
            <div className="absolute top-11 left-0 w-72 bg-[#1e222d] border border-[#363a45] rounded-md shadow-2xl p-2 z-50">
              <div className="flex items-center gap-2 px-2 py-1.5 bg-[#131722] rounded border border-[#2a2e39] mb-2">
                <Search className="w-3.5 h-3.5 text-[#787b86]" />
                <input
                  type="text"
                  placeholder={nseCount ? `Search ${nseCount.toLocaleString()} NSE stocks, NIFTY, BTC...` : 'Search NIFTY, TCS, BTC...'}
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  className="bg-transparent text-white text-xs outline-none w-full placeholder-[#787b86]"
                  autoFocus
                />
              </div>
              <div className="max-h-64 overflow-y-auto space-y-1">
                {filteredSymbols.map(sym => (
                  <button
                    key={`${sym.category}:${sym.symbol}`}
                    onClick={() => {
                      onSelectSymbol(sym);
                      setIsSearchOpen(false);
                      setSearchQuery('');
                    }}
                    className={`w-full text-left px-2 py-1.5 rounded flex items-center justify-between hover:bg-[#2a2e39] transition-colors ${
                      sym.symbol === currentSymbol.symbol ? 'bg-[#2962ff]/20 text-[#2962ff]' : 'text-[#d1d4dc]'
                    }`}
                  >
                    <div>
                      <div className="font-semibold text-xs">{sym.symbol}</div>
                      <div className="text-[10px] text-[#787b86]">{sym.name}</div>
                    </div>
                    <span className="text-[10px] text-[#787b86] bg-[#131722] px-1.5 py-0.5 rounded">
                      {sym.category}
                    </span>
                  </button>
                ))}
                {filteredSymbols.length === 0 && (
                  <div className="px-2 py-3 text-[11px] text-[#787b86]">No symbol matches "{searchQuery}".</div>
                )}
              </div>
              <div className="mt-2 pt-2 border-t border-[#2a2e39] text-[10px] text-[#787b86]">
                {searchQuery.trim()
                  ? filteredSymbols.length === MAX_RESULTS
                    ? `First ${MAX_RESULTS} matches; type more to narrow down`
                    : `${filteredSymbols.length} match${filteredSymbols.length === 1 ? '' : 'es'}`
                  : nseCount
                    ? `Type to search all ${nseCount.toLocaleString()} NSE stocks (NSE equity list)`
                    : 'NSE stock list unavailable (backend not reachable); showing built-in symbols'}
              </div>
            </div>
          )}
        </div>

        <span title={pill.title} className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold whitespace-nowrap ${pill.cls}`}>
          {pill.text}
        </span>

        <div className="h-5 w-[1px] bg-[#2a2e39] mx-1" />

        {/* Timeframes */}
        <div className="flex items-center gap-0.5">
          {timeframes.map(tf => (
            <button
              key={tf}
              onClick={() => onSelectTimeframe(tf)}
              className={`px-2 py-1 rounded font-medium transition-colors ${
                timeframe === tf
                  ? 'bg-[#2962ff] text-white font-semibold'
                  : 'text-[#787b86] hover:text-[#d1d4dc] hover:bg-[#2a2e39]'
              }`}
            >
              {tf}
            </button>
          ))}
        </div>

        <div className="h-5 w-[1px] bg-[#2a2e39] mx-1" />

        {/* Chart Type */}
        <div className="flex items-center gap-1">
          <button
            onClick={() => onChangeChartType('candles')}
            title="Candlestick Chart"
            className={`p-1.5 rounded transition-colors ${
              chartType === 'candles' ? 'bg-[#2a2e39] text-[#2962ff]' : 'text-[#787b86] hover:text-[#d1d4dc]'
            }`}
          >
            <BarChart2 className="w-4 h-4" />
          </button>
          <button
            onClick={() => onChangeChartType('line')}
            title="Line Chart"
            className={`p-1.5 rounded transition-colors ${
              chartType === 'line' ? 'bg-[#2a2e39] text-[#2962ff]' : 'text-[#787b86] hover:text-[#d1d4dc]'
            }`}
          >
            <Activity className="w-4 h-4" />
          </button>
        </div>

        <div className="h-5 w-[1px] bg-[#2a2e39] mx-1" />

        {/* Indicators Trigger */}
        <button
          onClick={onOpenIndicators}
          className="flex items-center gap-1.5 px-2.5 py-1 rounded hover:bg-[#2a2e39] text-[#d1d4dc] transition-colors"
        >
          <SlidersHorizontal className="w-3.5 h-3.5 text-[#2962ff]" />
          <span>Indicators</span>
          {activeIndicatorCount > 0 && (
            <span className="bg-[#2962ff] text-white font-bold text-[10px] w-4 h-4 rounded-full flex items-center justify-center">
              {activeIndicatorCount}
            </span>
          )}
        </button>

        {/* Custom Script Studio */}
        <button
          onClick={onOpenScriptStudio}
          className="flex items-center gap-1.5 px-2.5 py-1 rounded hover:bg-[#2a2e39] text-[#d1d4dc] transition-colors border border-transparent hover:border-[#363a45]"
          title="Custom Indicator Studio (Pine-style custom script)"
        >
          <Code2 className="w-3.5 h-3.5 text-purple-400" />
          <span>Script Studio</span>
        </button>

        {/* Backtester */}
        <button
          onClick={onOpenBacktest}
          className="flex items-center gap-1.5 px-2.5 py-1 rounded hover:bg-[#2a2e39] text-[#d1d4dc] transition-colors border border-transparent hover:border-[#363a45]"
          title="Backtest strategies on stored Fyers data"
        >
          <FlaskConical className="w-3.5 h-3.5 text-[#2962ff]" />
          <span>Backtest</span>
        </button>

        {/* Swing screener */}
        <button
          onClick={onOpenScreener}
          className="flex items-center gap-1.5 px-2.5 py-1 rounded hover:bg-[#2a2e39] text-[#d1d4dc] transition-colors border border-transparent hover:border-[#363a45]"
          title="Swing screener: scan, backtest and forward test strategy cards on NSE daily charts"
        >
          <Radar className="w-3.5 h-3.5 text-[#089981]" />
          <span>Screener</span>
        </button>

        {/* Market data / Fyers connection */}
        <button
          onClick={onOpenData}
          className="flex items-center gap-1.5 px-2.5 py-1 rounded hover:bg-[#2a2e39] text-[#d1d4dc] transition-colors border border-transparent hover:border-[#363a45]"
          title={
            fyersConnected === null
              ? 'Backend not reachable'
              : fyersConnected
              ? 'Fyers connected'
              : 'Fyers not signed in today'
          }
        >
          <Database className="w-3.5 h-3.5 text-[#787b86]" />
          <span>Data</span>
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              fyersConnected === null ? 'bg-[#787b86]' : fyersConnected ? 'bg-[#089981]' : 'bg-[#f0b90b]'
            }`}
          />
        </button>
      </div>

      {/* Middle section: Real-time price display */}
      <div className="hidden lg:flex items-center gap-4">
        <div className="flex items-baseline gap-2">
          <span className="text-base font-bold font-mono text-white">
            {currentPrice.toFixed(currentSymbol.precision)}
          </span>
          <span
            className={`flex items-center text-xs font-mono font-semibold ${
              isPositive ? 'text-[#089981]' : 'text-[#f23645]'
            }`}
          >
            {isPositive ? <TrendingUp className="w-3.5 h-3.5 mr-0.5 inline" /> : <TrendingDown className="w-3.5 h-3.5 mr-0.5 inline" />}
            {isPositive ? '+' : ''}
            {priceChange.toFixed(currentSymbol.precision)} ({priceChangePercent.toFixed(2)}%)
          </span>
        </div>

        <div className="flex items-center gap-3 text-[11px] text-[#787b86]">
          <span>
            H: <span className="text-[#d1d4dc] font-mono">{activeCandle?.high ?? currentPrice}</span>
          </span>
          <span>
            L: <span className="text-[#d1d4dc] font-mono">{activeCandle?.low ?? currentPrice}</span>
          </span>
          <span>
            Vol: <span className="text-[#d1d4dc] font-mono">{activeCandle?.volume ?? 0}</span>
          </span>
        </div>
      </div>

      {/* Right section: Order Ticket Triggers, Portfolio & REA */}
      <div className="flex items-center gap-2">
        {/* BUY / SELL Order Ticket Buttons */}
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => onOpenOrderTicket('LONG')}
            className="px-3 py-1 rounded bg-[#089981] hover:bg-[#07806c] text-white font-bold transition-all shadow-sm flex items-center gap-1"
            title="Open Buy Order Ticket (Customize Quantity, SL, TP)"
          >
            BUY / LONG
          </button>
          <button
            onClick={() => onOpenOrderTicket('SHORT')}
            className="px-3 py-1 rounded bg-[#f23645] hover:bg-[#d62837] text-white font-bold transition-all shadow-sm flex items-center gap-1"
            title="Open Sell Order Ticket (Customize Quantity, SL, TP)"
          >
            SELL / SHORT
          </button>
        </div>

        <div className="h-5 w-[1px] bg-[#2a2e39] mx-1" />

        {/* Paper Portfolio Quick Status */}
        <div
          onClick={onOpenTradeHistory}
          className="cursor-pointer px-2 py-1 rounded hover:bg-[#2a2e39] flex items-center gap-2 text-right transition-colors"
          title="Click to view Paper Trading History"
        >
          <div>
            <div className="text-[10px] text-[#787b86]">Balance</div>
            <div className="font-mono font-bold text-white text-xs">${accountBalance.toFixed(0)}</div>
          </div>
          {openPnL !== 0 && (
            <div className={`font-mono text-[11px] font-semibold ${openPnL >= 0 ? 'text-[#089981]' : 'text-[#f23645]'}`}>
              {openPnL >= 0 ? '+' : ''}${openPnL.toFixed(1)}
            </div>
          )}
          <History className="w-3.5 h-3.5 text-[#787b86]" />
        </div>

        <div className="h-5 w-[1px] bg-[#2a2e39] mx-1" />

        {/* REA Agent Toggle Button */}
        <button
          onClick={onToggleREAPanel}
          className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border font-semibold transition-all ${
            isREAPanelOpen
              ? 'bg-[#2962ff]/20 text-[#2962ff] border-[#2962ff] shadow-[0_0_12px_rgba(41,98,255,0.3)]'
              : 'bg-[#131722] text-white border-[#363a45] hover:border-[#2962ff]'
          }`}
        >
          <div className="relative flex items-center">
            <Bot className="w-4 h-4 text-[#2962ff]" />
            <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
          </div>
          <div className="text-left">
            <div className="flex items-center gap-1 font-bold">
              <span>REA AGENT</span>
              <Sparkles className="w-3 h-3 text-amber-400" />
            </div>
          </div>
          <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${getSignalBadgeColor(reaSignal)}`}>
            {reaSignal.replace('_', ' ')}
          </span>
        </button>
      </div>
    </header>
  );
};
