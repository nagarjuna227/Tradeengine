import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  SymbolInfo,
  Timeframe,
  Candle,
  IndicatorConfig,
  TradeOrder,
  REAReasoningResult,
  REAExecutionPlan,
  REAAnalysisMetrics,
  DataStatus,
} from './types';
import { SUPPORTED_SYMBOLS, fetchChartData, loadNseSymbols, nseStock } from './utils/marketData';
import { REAAgent } from './agents/reaAgent';
import { TopToolbar } from './components/TopToolbar';
import { DrawingToolbar } from './components/DrawingToolbar';
import { TradingChart } from './components/TradingChart';
import { SubIndicatorChart } from './components/SubIndicatorChart';
import { IndicatorModal } from './components/IndicatorModal';
import { CustomScriptStudio } from './components/CustomScriptStudio';
import { REAPanel } from './components/REAPanel';
import { TradeHistoryModal } from './components/TradeHistoryModal';
import { OrderTicketModal } from './components/OrderTicketModal';
import { BacktestWorkspace } from './components/backtest/BacktestWorkspace';
import { DataPanel } from './components/DataPanel';
import { SwingScreener, SwingPlanLines } from './components/screener/SwingScreener';
import { api, FyersStatus } from './api/client';

const DEFAULT_INDICATORS: IndicatorConfig[] = [
  {
    id: 'ind-rea-signals',
    type: 'REASignals',
    name: 'REA Signals (learned Nifty 5m strategy)',
    enabled: true,
    color: '#f5b800',
    pane: 'main',
    params: {
      model: 'holdout',
      sides: 'both',
      rr: 1.8,
      firstEntry: '09:20',
      lastEntry: '14:30',
      flatBy: '15:10',
      maxPerDay: 10,
      showExits: true,
    },
  },
  {
    id: 'ind-ema-20',
    type: 'EMA',
    name: 'EMA 20 (Fast Trend)',
    enabled: true,
    color: '#2962ff',
    pane: 'main',
    params: { period: 20 },
  },
  {
    id: 'ind-ema-50',
    type: 'EMA',
    name: 'EMA 50 (Slow Trend)',
    enabled: true,
    color: '#ff9800',
    pane: 'main',
    params: { period: 50 },
  },
  {
    id: 'ind-supertrend',
    type: 'Supertrend',
    name: 'Supertrend (10, 3)',
    enabled: false,
    color: '#00e676',
    pane: 'main',
    params: { period: 10, multiplier: 3 },
  },
  {
    id: 'ind-bb',
    type: 'BollingerBands',
    name: 'Bollinger Bands (20, 2)',
    enabled: false,
    color: '#ab47bc',
    pane: 'main',
    params: { period: 20, stdDev: 2 },
  },
  {
    id: 'ind-vwap',
    type: 'VWAP',
    name: 'VWAP (Volume Weighted)',
    enabled: false,
    color: '#ff4081',
    pane: 'main',
    params: {},
  },
  {
    id: 'ind-rsi',
    type: 'RSI',
    name: 'RSI (14)',
    enabled: true,
    color: '#7e57c2',
    pane: 'sub',
    params: { period: 14 },
  },
  {
    id: 'ind-macd',
    type: 'MACD',
    name: 'MACD (12, 26, 9)',
    enabled: false,
    color: '#2962ff',
    pane: 'sub',
    params: { fastPeriod: 12, slowPeriod: 26, signalPeriod: 9 },
  },
  {
    id: 'ind-atr',
    type: 'ATR',
    name: 'ATR (14)',
    enabled: false,
    color: '#ff9800',
    pane: 'sub',
    params: { period: 14 },
  },
  {
    id: 'ind-st-rsi-vol',
    type: 'Custom',
    name: 'Supertrend + RSI + Volume Confluence',
    enabled: false,
    color: '#00e676',
    pane: 'sub',
    params: {},
    customScript: `// Supertrend + RSI + Volume Confluence Oscillator (-100 to +100)
const st = supertrend(10, 3);
const r = rsi(14);
const vSMA = volSMA(20);

return candles.map((c, i) => {
  const dir = st.direction[i]?.dir || 0;
  const rVal = r[i] || 50;
  const isVolSurge = c.volume > (vSMA[i] || 0) * 1.15;

  let score = 0;
  score += dir * 40;
  if (rVal >= 55) score += 30;
  else if (rVal <= 45) score -= 30;
  if (isVolSurge) score += dir * 30;
  return score;
});`,
  },
];

export const App: React.FC = () => {
  const [currentSymbol, setCurrentSymbol] = useState<SymbolInfo>(SUPPORTED_SYMBOLS[0]);
  const [timeframe, setTimeframe] = useState<Timeframe>('15m');
  const [chartType, setChartType] = useState<'candles' | 'line' | 'area'>('candles');
  const [candles, setCandles] = useState<Candle[]>([]);
  const [activeCandle, setActiveCandle] = useState<Candle | null>(null);
  const [dataStatus, setDataStatus] = useState<DataStatus>({
    source: null, marketOpen: false, error: null, lastBarTime: null, checkedAt: null,
  });
  const [allSymbols, setAllSymbols] = useState<SymbolInfo[]>(SUPPORTED_SYMBOLS);
  const [nseCount, setNseCount] = useState<number | null>(null);

  const [indicators, setIndicators] = useState<IndicatorConfig[]>(DEFAULT_INDICATORS);

  const [reasoning, setReasoning] = useState<REAReasoningResult | null>(null);
  const [executionPlan, setExecutionPlan] = useState<REAExecutionPlan | null>(null);
  const [orders, setOrders] = useState<TradeOrder[]>([]);
  const [accountBalance, setAccountBalance] = useState<number>(100000);
  const [metrics, setMetrics] = useState<REAAnalysisMetrics>(REAAgent.analyze([]));

  // Modals & Panels
  const [isREAPanelOpen, setIsREAPanelOpen] = useState(true);
  const [isIndicatorModalOpen, setIsIndicatorModalOpen] = useState(false);
  const [isScriptStudioOpen, setIsScriptStudioOpen] = useState(false);
  const [isHistoryModalOpen, setIsHistoryModalOpen] = useState(false);
  const [isBacktestOpen, setIsBacktestOpen] = useState(false);
  const [isDataOpen, setIsDataOpen] = useState(false);
  const [isScreenerOpen, setIsScreenerOpen] = useState(false);
  const [swingPlan, setSwingPlan] = useState<SwingPlanLines | null>(null);
  const [fyers, setFyers] = useState<FyersStatus | null>(null);

  // Backend / Fyers status; the Fyers login redirects back with ?fyers=connected|error
  useEffect(() => {
    api.fyersStatus().then(setFyers).catch(() => setFyers(null));
    const q = new URLSearchParams(window.location.search);
    if (q.get('fyers')) {
      setIsDataOpen(true);
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, []);

  // Order Ticket Modal State
  const [isOrderTicketOpen, setIsOrderTicketOpen] = useState(false);
  const [ticketDirection, setTicketDirection] = useState<'LONG' | 'SHORT'>('LONG');

  const [activeTool, setActiveTool] = useState('cursor');
  const [isMagnetActive, setIsMagnetActive] = useState(true);


  // Every NSE equity for the symbol search (NSE's own list, through the backend)
  useEffect(() => {
    loadNseSymbols()
      .then(({ symbols }) => {
        const have = new Set(SUPPORTED_SYMBOLS.map(x => x.symbol));
        setAllSymbols([...SUPPORTED_SYMBOLS, ...symbols.filter(x => !have.has(x.symbol))]);
        setNseCount(symbols.length);
      })
      .catch(() => setNseCount(null)); // the search still offers the built-in symbols
  }, []);

  // Paper orders: mark to the latest real price, close at stop / target
  const applyLivePrice = useCallback((currentPrice: number, time: number) => {
    setOrders(prevOrders => {
      let hasClosedOrders = false;
      const updatedOrders = prevOrders.map(order => {
        if (order.status !== 'OPEN' || order.symbol !== currentSymbol.symbol) {
          return order;
        }
        const isLong = order.type === 'LONG';
        const pnlAt = (px: number) => (isLong ? px - order.entryPrice : order.entryPrice - px) * order.quantity;
        const pctAt = (px: number) =>
          ((isLong ? px - order.entryPrice : order.entryPrice - px) / order.entryPrice) * 100;

        if (order.takeProfit > 0 && (isLong ? currentPrice >= order.takeProfit : currentPrice <= order.takeProfit)) {
          hasClosedOrders = true;
          return {
            ...order, currentPrice, exitPrice: order.takeProfit, status: 'CLOSED_WIN' as const,
            closeTimestamp: time, pnl: pnlAt(order.takeProfit), pnlPercent: pctAt(order.takeProfit),
          };
        }
        if (order.stopLoss > 0 && (isLong ? currentPrice <= order.stopLoss : currentPrice >= order.stopLoss)) {
          hasClosedOrders = true;
          return {
            ...order, currentPrice, exitPrice: order.stopLoss, status: 'CLOSED_LOSS' as const,
            closeTimestamp: time, pnl: pnlAt(order.stopLoss), pnlPercent: pctAt(order.stopLoss),
          };
        }
        return { ...order, currentPrice, pnl: pnlAt(currentPrice), pnlPercent: pctAt(currentPrice) };
      });
      if (hasClosedOrders) {
        setTimeout(() => setMetrics(REAAgent.analyze(updatedOrders)), 0);
      }
      return updatedOrders;
    });
  }, [currentSymbol]);

  // Real bars only: load, then refresh every 10 s while the market is open (60 s when closed).
  // Fyers when signed in, else Yahoo; on failure the chart shows the error, never made-up bars.
  const fyersSignedIn = !!fyers?.logged_in;
  useEffect(() => {
    let cancelled = false;
    let timer: number | undefined;
    let shown: Candle[] = []; // bars on screen for this symbol + timeframe
    setCandles([]);
    setActiveCandle(null);
    setDataStatus({ source: null, marketOpen: false, error: null, lastBarTime: null, checkedAt: null });

    async function refresh() {
      let open = false;
      try {
        const data = await fetchChartData(currentSymbol, timeframe, fyersSignedIn);
        if (cancelled) return;
        open = data.marketOpen;
        const next = data.candles;
        const last = next[next.length - 1];
        const prev = shown;
        const prevLast = prev[prev.length - 1];
        const changed =
          prev.length !== next.length ||
          !prevLast ||
          prevLast.time !== last.time ||
          prevLast.close !== last.close ||
          prevLast.high !== last.high ||
          prevLast.low !== last.low;
        if (changed) {
          shown = next;
          setCandles(next);
          setActiveCandle(last);
          const r = REAAgent.reason(next, currentSymbol.symbol, timeframe);
          setReasoning(r);
          setExecutionPlan(REAAgent.execute(r, next, accountBalance, 2));
          applyLivePrice(last.close, last.time);
        }
        setDataStatus({
          source: data.source, marketOpen: data.marketOpen, error: null,
          lastBarTime: last.time, checkedAt: Math.floor(Date.now() / 1000),
        });
      } catch (e) {
        if (cancelled) return;
        const msg = e instanceof Error ? e.message : String(e);
        setDataStatus(s => ({ ...s, error: msg })); // keep showing the last real bars, if any
      }
      if (!cancelled) timer = window.setTimeout(refresh, open ? 10_000 : 60_000);
    }

    refresh();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [currentSymbol, timeframe, fyersSignedIn, applyLivePrice]);

  // Execute an REA Plan with user-customized Quantity, SL, and TP
  const handleExecutePlan = useCallback(
    (customizedPlan: {
      direction: 'LONG' | 'SHORT';
      symbol: string;
      entryPrice: number;
      stopLoss: number;
      takeProfit: number;
      quantity: number;
    }) => {
      const currentPrice = activeCandle?.close || customizedPlan.entryPrice;

      const newOrder: TradeOrder = {
        id: `rea-order-${Date.now()}`,
        timestamp: Math.floor(Date.now() / 1000),
        symbol: customizedPlan.symbol,
        type: customizedPlan.direction,
        entryPrice: currentPrice,
        currentPrice,
        quantity: customizedPlan.quantity,
        stopLoss: customizedPlan.stopLoss,
        takeProfit: customizedPlan.takeProfit,
        status: 'OPEN',
        pnl: 0,
        pnlPercent: 0,
        openedByREA: true,
      };

      setOrders(prev => [newOrder, ...prev]);
    },
    [activeCandle]
  );

  // Place custom order from Order Ticket Modal
  const handlePlaceTicketOrder = useCallback(
    (orderData: {
      type: 'LONG' | 'SHORT';
      quantity: number;
      entryPrice: number;
      stopLoss: number;
      takeProfit: number;
    }) => {
      const newOrder: TradeOrder = {
        id: `ticket-${Date.now()}`,
        timestamp: Math.floor(Date.now() / 1000),
        symbol: currentSymbol.symbol,
        type: orderData.type,
        entryPrice: orderData.entryPrice,
        currentPrice: orderData.entryPrice,
        quantity: orderData.quantity,
        stopLoss: orderData.stopLoss,
        takeProfit: orderData.takeProfit,
        status: 'OPEN',
        pnl: 0,
        pnlPercent: 0,
        openedByREA: false,
      };

      setOrders(prev => [newOrder, ...prev]);
    },
    [currentSymbol]
  );

  // Open Order Ticket for Buy/Sell
  const handleOpenOrderTicket = useCallback((dir: 'LONG' | 'SHORT') => {
    setTicketDirection(dir);
    setIsOrderTicketOpen(true);
  }, []);

  // Update SL and TP on an already open trade
  const handleUpdateOrderSLTP = useCallback((orderId: string, newSL: number, newTP: number) => {
    setOrders(prev =>
      prev.map(o => (o.id === orderId ? { ...o, stopLoss: newSL, takeProfit: newTP } : o))
    );
  }, []);

  // Close specific position manually
  const handleCloseOrder = useCallback(
    (orderId: string) => {
      setOrders(prev => {
        const nextOrders = prev.map(o => {
          if (o.id === orderId && o.status === 'OPEN') {
            const isWin = o.pnl >= 0;
            return {
              ...o,
              exitPrice: o.currentPrice,
              status: (isWin ? 'CLOSED_WIN' : 'CLOSED_LOSS') as any,
              closeTimestamp: Math.floor(Date.now() / 1000),
            };
          }
          return o;
        });
        setMetrics(REAAgent.analyze(nextOrders));
        return nextOrders;
      });
    },
    []
  );

  const handleResetPortfolio = useCallback(() => {
    setOrders([]);
    setAccountBalance(100000);
    setMetrics(REAAgent.analyze([]));
  }, []);

  const handleToggleIndicator = (id: string) => {
    setIndicators(prev =>
      prev.map(ind => (ind.id === id ? { ...ind, enabled: !ind.enabled } : ind))
    );
  };

  const handleUpdateParams = (id: string, params: Record<string, any>) => {
    setIndicators(prev =>
      prev.map(ind => (ind.id === id ? { ...ind, params } : ind))
    );
  };

  const handleUpdateColor = (id: string, color: string) => {
    setIndicators(prev =>
      prev.map(ind => (ind.id === id ? { ...ind, color } : ind))
    );
  };

  const handleAddCustomIndicator = (config: IndicatorConfig) => {
    setIndicators(prev => [...prev, config]);
  };

  const handleRemoveIndicator = (id: string) => {
    setIndicators(prev =>
      prev.map(ind => (ind.id === id ? { ...ind, enabled: false } : ind))
    );
  };

  // A stock picked in the swing screener: its daily chart, with the plan's entry / stop / target
  const handleOpenSwingChart = useCallback(
    (plan: SwingPlanLines) => {
      const sym = allSymbols.find(s => s.symbol === plan.symbol && s.category === 'Indian Stocks') || nseStock(plan.symbol, '', 'EQ');
      setCurrentSymbol(sym);
      setTimeframe('1D');
      setSwingPlan(plan);
    },
    [allSymbols]
  );
  const planLines = useMemo(() => {
    if (!swingPlan || swingPlan.symbol !== currentSymbol.symbol) return undefined;
    const lines = [
      { price: swingPlan.entry, color: '#2962ff', title: 'Swing entry (buy-stop)' },
      { price: swingPlan.stop, color: '#f23645', title: 'Swing stop' },
    ];
    if (swingPlan.target !== null) lines.push({ price: swingPlan.target, color: '#089981', title: 'Swing target' });
    return lines;
  }, [swingPlan, currentSymbol]);

  const subIndicators = indicators.filter(ind => ind.enabled && ind.pane === 'sub');
  const activeCount = indicators.filter(ind => ind.enabled).length;

  const openPnL = orders
    .filter(o => o.status === 'OPEN')
    .reduce((sum, o) => sum + o.pnl, 0);

  return (
    <div className="flex flex-col h-screen w-screen bg-[#131722] text-[#d1d4dc] overflow-hidden">
      <TopToolbar
        currentSymbol={currentSymbol}
        onSelectSymbol={setCurrentSymbol}
        timeframe={timeframe}
        onSelectTimeframe={setTimeframe}
        chartType={chartType}
        onChangeChartType={setChartType}
        onOpenIndicators={() => setIsIndicatorModalOpen(true)}
        activeIndicatorCount={activeCount}
        onOpenScriptStudio={() => setIsScriptStudioOpen(true)}
        isREAPanelOpen={isREAPanelOpen}
        onToggleREAPanel={() => setIsREAPanelOpen(!isREAPanelOpen)}
        reaSignal={reasoning?.signal || 'NEUTRAL'}
        reaConfidence={reasoning?.confidenceScore || 50}
        activeCandle={activeCandle}
        prevCandle={candles.length > 1 ? candles[candles.length - 2] : null}
        onOpenTradeHistory={() => setIsHistoryModalOpen(true)}
        accountBalance={accountBalance + metrics.totalPnL}
        openPnL={openPnL}
        onOpenOrderTicket={handleOpenOrderTicket}
        onOpenBacktest={() => setIsBacktestOpen(true)}
        onOpenScreener={() => setIsScreenerOpen(true)}
        onOpenData={() => setIsDataOpen(true)}
        fyersConnected={fyers ? fyers.logged_in : null}
        symbols={allSymbols}
        nseCount={nseCount}
        dataStatus={dataStatus}
      />

      <div className="flex-1 flex overflow-hidden relative">
        <DrawingToolbar
          activeTool={activeTool}
          onSelectTool={setActiveTool}
          onClearDrawings={() => {}}
          isMagnetActive={isMagnetActive}
          onToggleMagnet={() => setIsMagnetActive(!isMagnetActive)}
          onResetZoom={() => {}}
        />

        <div className="flex-1 flex flex-col h-full overflow-hidden bg-[#131722] relative">
          <div className="flex-1 w-full h-full relative">
            {dataStatus.error && candles.length === 0 && (
              <div className="absolute inset-0 z-10 flex items-center justify-center p-6">
                <div className="max-w-md bg-[#1e222d] border border-rose-500/40 rounded-lg p-4 text-xs text-[#d1d4dc]">
                  <div className="font-semibold text-rose-400 mb-1">No market data for {currentSymbol.symbol}</div>
                  <div className="text-[#b2b5be] break-words">{dataStatus.error}</div>
                  <div className="text-[#787b86] mt-2">Retrying every minute. Nothing is simulated.</div>
                </div>
              </div>
            )}
            {!dataStatus.error && candles.length === 0 && (
              <div className="absolute inset-0 z-10 flex items-center justify-center text-xs text-[#787b86]">
                Loading {currentSymbol.symbol}…
              </div>
            )}
            <TradingChart
              candles={candles}
              activeCandle={activeCandle}
              liveBarOpen={dataStatus.marketOpen}
              indicators={indicators}
              activePlan={executionPlan}
              orders={orders}
              patterns={reasoning?.patterns || []}
              chartType={chartType}
              drawingsTool={activeTool}
              planLines={planLines}
            />
          </div>

          {subIndicators.map(ind => (
            <SubIndicatorChart
              key={ind.id}
              candles={candles}
              indicator={ind}
              onRemove={handleRemoveIndicator}
              onOpenSettings={() => setIsIndicatorModalOpen(true)}
            />
          ))}
        </div>

        {isREAPanelOpen && (
          <REAPanel
            isOpen={isREAPanelOpen}
            onClose={() => setIsREAPanelOpen(false)}
            reasoning={reasoning}
            executionPlan={executionPlan}
            orders={orders}
            metrics={metrics}
            onExecutePlan={handleExecutePlan}
            onCloseOrder={handleCloseOrder}
            onUpdateOrderSLTP={handleUpdateOrderSLTP}
            onResetPortfolio={handleResetPortfolio}
            accountBalance={accountBalance + metrics.totalPnL}
          />
        )}
      </div>

      {/* Order Ticket Modal (Customize Quantity, SL, TP) */}
      <OrderTicketModal
        isOpen={isOrderTicketOpen}
        onClose={() => setIsOrderTicketOpen(false)}
        direction={ticketDirection}
        currentSymbol={currentSymbol}
        activeCandle={activeCandle}
        accountBalance={accountBalance + metrics.totalPnL}
        onPlaceOrder={handlePlaceTicketOrder}
      />

      <IndicatorModal
        isOpen={isIndicatorModalOpen}
        onClose={() => setIsIndicatorModalOpen(false)}
        indicators={indicators}
        onToggleIndicator={handleToggleIndicator}
        onUpdateParams={handleUpdateParams}
        onUpdateColor={handleUpdateColor}
      />

      <CustomScriptStudio
        isOpen={isScriptStudioOpen}
        onClose={() => setIsScriptStudioOpen(false)}
        candles={candles}
        onAddCustomIndicator={handleAddCustomIndicator}
      />

      <BacktestWorkspace isOpen={isBacktestOpen} onClose={() => setIsBacktestOpen(false)} />

      <SwingScreener
        isOpen={isScreenerOpen}
        onClose={() => setIsScreenerOpen(false)}
        onOpenChart={handleOpenSwingChart}
      />

      <DataPanel isOpen={isDataOpen} onClose={() => setIsDataOpen(false)} onStatus={setFyers} />

      <TradeHistoryModal
        isOpen={isHistoryModalOpen}
        onClose={() => setIsHistoryModalOpen(false)}
        orders={orders}
        onClearHistory={handleResetPortfolio}
      />
    </div>
  );
};

export default App;
