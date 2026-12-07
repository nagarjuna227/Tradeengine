import React, { useState, useEffect } from 'react';
import {
  REAReasoningResult,
  REAExecutionPlan,
  TradeOrder,
  REAAnalysisMetrics,
} from '../types';
import {
  Brain,
  Crosshair,
  PieChart,
  Bot,
  TrendingUp,
  TrendingDown,
  ShieldAlert,
  Target,
  Send,
  CheckCircle2,
  XCircle,
  X,
  Play,
  RotateCcw,
  Edit2,
  Check,
} from 'lucide-react';

interface REAPanelProps {
  isOpen: boolean;
  onClose: () => void;
  reasoning: REAReasoningResult | null;
  executionPlan: REAExecutionPlan | null;
  orders: TradeOrder[];
  metrics: REAAnalysisMetrics;
  onExecutePlan: (customizedPlan: {
    direction: 'LONG' | 'SHORT';
    symbol: string;
    entryPrice: number;
    stopLoss: number;
    takeProfit: number;
    quantity: number;
  }) => void;
  onCloseOrder: (orderId: string) => void;
  onUpdateOrderSLTP: (orderId: string, newSL: number, newTP: number) => void;
  onResetPortfolio: () => void;
  accountBalance: number;
}

export const REAPanel: React.FC<REAPanelProps> = ({
  isOpen,
  onClose,
  reasoning,
  executionPlan,
  orders,
  metrics,
  onExecutePlan,
  onCloseOrder,
  onUpdateOrderSLTP,
  onResetPortfolio,
  accountBalance,
}) => {
  const [activeTab, setActiveTab] = useState<'reasoning' | 'execution' | 'analysis' | 'copilot'>('reasoning');
  const [riskPercent, setRiskPercent] = useState(2);

  // Editable fields for REA Execution Setup
  const [customSL, setCustomSL] = useState<number>(0);
  const [customTP, setCustomTP] = useState<number>(0);
  const [customQty, setCustomQty] = useState<number>(10);

  // Editing state for open positions
  const [editingOrderId, setEditingOrderId] = useState<string | null>(null);
  const [editOrderSL, setEditOrderSL] = useState<number>(0);
  const [editOrderTP, setEditOrderTP] = useState<number>(0);

  // Sync with execution plan
  useEffect(() => {
    if (executionPlan) {
      setCustomSL(executionPlan.stopLoss);
      setCustomTP(executionPlan.takeProfit1);
      const calculatedQty = executionPlan.recommendedPositionSize > 0
        ? Number(executionPlan.recommendedPositionSize.toFixed(2))
        : 10;
      setCustomQty(calculatedQty);
    }
  }, [executionPlan]);

  const [chatMessages, setChatMessages] = useState<Array<{ sender: 'user' | 'rea'; text: string; time: string }>>([
    {
      sender: 'rea',
      text: 'Greetings. I am your REA Agent (Reasoning, Execution, Analysis). I have evaluated the live price action, candlestick structure, and multi-indicator consensus. Ask me anything or review my execution plan.',
      time: 'Just now',
    },
  ]);
  const [inputQuery, setInputQuery] = useState('');

  if (!isOpen) return null;

  const handleSendMessage = () => {
    if (!inputQuery.trim()) return;

    const userText = inputQuery.trim();
    const newChat = [...chatMessages, { sender: 'user' as const, text: userText, time: 'Just now' }];
    setChatMessages(newChat);
    setInputQuery('');

    setTimeout(() => {
      let reply = '';
      const q = userText.toLowerCase();

      if (q.includes('why') || q.includes('reason') || q.includes('signal')) {
        reply = `My current signal is ${reasoning?.signal ?? 'NEUTRAL'} with ${reasoning?.confidenceScore ?? 50}% confidence. The primary drivers are: 1) ${
          reasoning?.indicatorBreakdown[0]?.details ?? 'EMA momentum'
        }, 2) ${reasoning?.indicatorBreakdown[1]?.details ?? 'RSI state'}, and 3) detected ${
          reasoning?.patterns.length ? reasoning.patterns[0].name : 'consolidation structure'
        }.`;
      } else if (q.includes('quantity') || q.includes('size') || q.includes('units')) {
        reply = `You can customize your buy/sell quantities in the Execute tab or via the Order Ticket. Current recommended size is ${customQty} units based on a ${riskPercent}% risk parameter.`;
      } else if (q.includes('stop') || q.includes('risk') || q.includes('sl')) {
        reply = executionPlan
          ? `Calculated Stop Loss is at ${customSL}. You can adjust this directly in the SL input box before executing.`
          : 'Currently no directional signal is active; maintain cash or wait for high-probability structural confluence.';
      } else if (q.includes('target') || q.includes('tp') || q.includes('profit')) {
        reply = executionPlan
          ? `Calculated Take Profit is at ${customTP}. You can adjust this value anytime.`
          : 'Wait for next execution setup to formulate explicit target boundaries.';
      } else {
        reply = `Market Regime on ${reasoning?.symbol} (${reasoning?.timeframe}) is currently ${reasoning?.marketTrend}. Multi-indicator consensus score is ${reasoning?.indicatorConsensusScore}/100. Always enforce disciplined stop losses!`;
      }

      setChatMessages(prev => [...prev, { sender: 'rea', text: reply, time: 'Just now' }]);
    }, 400);
  };

  const openOrders = orders.filter(o => o.status === 'OPEN');

  const handleConfirmExecute = () => {
    if (!executionPlan) return;
    onExecutePlan({
      direction: executionPlan.direction,
      symbol: executionPlan.symbol,
      entryPrice: executionPlan.entryPrice,
      stopLoss: customSL,
      takeProfit: customTP,
      quantity: customQty,
    });
  };

  const startEditOrder = (order: TradeOrder) => {
    setEditingOrderId(order.id);
    setEditOrderSL(order.stopLoss);
    setEditOrderTP(order.takeProfit);
  };

  const saveEditOrder = (orderId: string) => {
    onUpdateOrderSLTP(orderId, editOrderSL, editOrderTP);
    setEditingOrderId(null);
  };

  return (
    <div className="w-96 bg-[#1e222d] border-l border-[#2a2e39] flex flex-col h-full z-20 shadow-2xl select-none">
      {/* Panel Header */}
      <div className="px-4 py-3 border-b border-[#2a2e39] flex items-center justify-between bg-[#181b24]">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-[#2962ff]/20 border border-[#2962ff]/40 flex items-center justify-center">
            <Bot className="w-4 h-4 text-[#2962ff]" />
          </div>
          <div>
            <div className="font-bold text-white text-xs flex items-center gap-1.5">
              <span>REA AGENT</span>
              <span className="text-[9px] bg-blue-500/20 text-blue-400 border border-blue-500/30 px-1 py-0.2 rounded font-mono">
                v2.4
              </span>
            </div>
            <div className="text-[10px] text-[#787b86]">Reasoning • Execution • Analysis</div>
          </div>
        </div>

        <button
          onClick={onClose}
          className="p-1 rounded hover:bg-[#2a2e39] text-[#787b86] hover:text-white transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-[#2a2e39] bg-[#131722] text-xs font-semibold">
        <button
          onClick={() => setActiveTab('reasoning')}
          className={`flex-1 py-2 flex items-center justify-center gap-1.5 border-b-2 transition-all ${
            activeTab === 'reasoning'
              ? 'border-[#2962ff] text-white bg-[#1e222d]'
              : 'border-transparent text-[#787b86] hover:text-[#d1d4dc]'
          }`}
        >
          <Brain className="w-3.5 h-3.5 text-blue-400" />
          <span>Reason</span>
        </button>
        <button
          onClick={() => setActiveTab('execution')}
          className={`flex-1 py-2 flex items-center justify-center gap-1.5 border-b-2 transition-all ${
            activeTab === 'execution'
              ? 'border-[#2962ff] text-white bg-[#1e222d]'
              : 'border-transparent text-[#787b86] hover:text-[#d1d4dc]'
          }`}
        >
          <Crosshair className="w-3.5 h-3.5 text-emerald-400" />
          <span>Execute</span>
          {openOrders.length > 0 && (
            <span className="w-4 h-4 rounded-full bg-emerald-500 text-black font-bold text-[9px] flex items-center justify-center">
              {openOrders.length}
            </span>
          )}
        </button>
        <button
          onClick={() => setActiveTab('analysis')}
          className={`flex-1 py-2 flex items-center justify-center gap-1.5 border-b-2 transition-all ${
            activeTab === 'analysis'
              ? 'border-[#2962ff] text-white bg-[#1e222d]'
              : 'border-transparent text-[#787b86] hover:text-[#d1d4dc]'
          }`}
        >
          <PieChart className="w-3.5 h-3.5 text-amber-400" />
          <span>Analyze</span>
        </button>
        <button
          onClick={() => setActiveTab('copilot')}
          className={`flex-1 py-2 flex items-center justify-center gap-1.5 border-b-2 transition-all ${
            activeTab === 'copilot'
              ? 'border-[#2962ff] text-white bg-[#1e222d]'
              : 'border-transparent text-[#787b86] hover:text-[#d1d4dc]'
          }`}
        >
          <Bot className="w-3.5 h-3.5 text-purple-400" />
          <span>Copilot</span>
        </button>
      </div>

      {/* Tab Contents */}
      <div className="flex-1 overflow-y-auto p-3 text-xs space-y-3">
        {/* TAB 1: REASONING */}
        {activeTab === 'reasoning' && reasoning && (
          <div className="space-y-3">
            <div className="p-3 bg-[#131722] rounded-lg border border-[#2a2e39] space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] text-[#787b86] font-medium">Algorithmic Stance</span>
                <span className="text-[11px] font-mono text-[#787b86]">{reasoning.timeframe} Frame</span>
              </div>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div
                    className={`text-sm font-extrabold px-2 py-0.5 rounded ${
                      reasoning.signal.includes('BUY')
                        ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                        : reasoning.signal.includes('SELL')
                        ? 'bg-rose-500/20 text-rose-400 border border-rose-500/40'
                        : 'bg-gray-700/40 text-gray-400 border border-gray-600/40'
                    }`}
                  >
                    {reasoning.signal.replace('_', ' ')}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-white font-bold font-mono text-sm">{reasoning.confidenceScore}%</div>
                  <div className="text-[9px] text-[#787b86]">Confidence</div>
                </div>
              </div>

              {/* Consensus Meter */}
              <div className="space-y-1 pt-1">
                <div className="flex justify-between text-[10px] text-[#787b86]">
                  <span>Consensus Bias</span>
                  <span className="font-mono font-bold text-white">
                    {reasoning.indicatorConsensusScore > 0 ? '+' : ''}
                    {reasoning.indicatorConsensusScore}/100
                  </span>
                </div>
                <div className="h-2 w-full bg-[#2a2e39] rounded-full overflow-hidden flex">
                  <div
                    className={`h-full transition-all duration-500 ${
                      reasoning.indicatorConsensusScore >= 0 ? 'bg-[#089981]' : 'bg-[#f23645]'
                    }`}
                    style={{
                      width: `${Math.abs(reasoning.indicatorConsensusScore)}%`,
                      marginLeft: reasoning.indicatorConsensusScore >= 0 ? '50%' : `${50 - Math.abs(reasoning.indicatorConsensusScore) / 2}%`,
                    }}
                  />
                </div>
              </div>
            </div>

            {/* Pattern Recognition Card */}
            {reasoning.patterns.length > 0 && (
              <div className="p-3 bg-[#131722] rounded-lg border border-[#2a2e39] space-y-1.5">
                <span className="text-[11px] text-[#787b86] font-medium block">Detected Patterns & Structure</span>
                {reasoning.patterns.map((p, idx) => (
                  <div key={idx} className="flex items-start justify-between border-b border-[#2a2e39] pb-1.5 last:border-none last:pb-0">
                    <div>
                      <div className="font-bold text-white text-xs flex items-center gap-1.5">
                        <span>{p.name}</span>
                        <span
                          className={`text-[9px] px-1 rounded font-semibold ${
                            p.type === 'bullish' ? 'bg-emerald-500/20 text-emerald-400' : 'bg-rose-500/20 text-rose-400'
                          }`}
                        >
                          {p.reliability}
                        </span>
                      </div>
                      <div className="text-[10px] text-[#787b86]">{p.description}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Multi-Indicator Matrix */}
            <div className="p-3 bg-[#131722] rounded-lg border border-[#2a2e39] space-y-2">
              <span className="text-[11px] text-[#787b86] font-medium block">Technical Consensus Breakdown</span>
              <div className="space-y-1.5">
                {reasoning.indicatorBreakdown.map((item, idx) => (
                  <div key={idx} className="flex items-center justify-between text-[11px] bg-[#1e222d] p-1.5 rounded">
                    <div>
                      <div className="font-semibold text-white">{item.name}</div>
                      <div className="text-[10px] text-[#787b86] line-clamp-1">{item.details}</div>
                    </div>
                    <span
                      className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                        item.signal === 'BUY'
                          ? 'text-emerald-400 bg-emerald-500/10'
                          : item.signal === 'SELL'
                          ? 'text-rose-400 bg-rose-500/10'
                          : 'text-gray-400 bg-gray-500/10'
                      }`}
                    >
                      {item.signal}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Step-by-Step Reasoning Narrative */}
            <div className="p-3 bg-[#131722] rounded-lg border border-[#2a2e39] space-y-1.5">
              <span className="text-[11px] text-[#787b86] font-medium block">Reasoning Narrative</span>
              <ul className="space-y-1 text-[11px] text-[#d1d4dc] list-disc list-inside">
                {reasoning.reasoningNarrative.map((note, idx) => (
                  <li key={idx} className="leading-relaxed">
                    {note}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}

        {/* TAB 2: EXECUTION */}
        {activeTab === 'execution' && (
          <div className="space-y-3">
            {/* Active Execution Setup with FULLY CUSTOMIZABLE QUANTITY, SL & TP */}
            {executionPlan ? (
              <div className="p-3 bg-[#131722] rounded-lg border border-[#2a2e39] space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`text-xs font-bold px-2 py-0.5 rounded ${
                        executionPlan.direction === 'LONG' ? 'bg-[#089981] text-white' : 'bg-[#f23645] text-white'
                      }`}
                    >
                      {executionPlan.direction}
                    </span>
                    <span className="text-white font-bold">{executionPlan.symbol}</span>
                  </div>
                  <div className="text-[11px] text-[#787b86] font-mono">
                    Entry: <span className="text-white font-bold">{executionPlan.entryPrice}</span>
                  </div>
                </div>

                {/* Editable Quantity */}
                <div>
                  <div className="flex justify-between items-center text-[10px] text-[#787b86] mb-1">
                    <span>Order Quantity (Units / Shares)</span>
                    <span className="font-mono text-white">Value: ${(customQty * executionPlan.entryPrice).toFixed(0)}</span>
                  </div>
                  <input
                    type="number"
                    step="any"
                    value={customQty}
                    onChange={e => setCustomQty(Math.max(0.0001, Number(e.target.value)))}
                    className="w-full bg-[#1e222d] border border-[#2a2e39] px-2.5 py-1.5 rounded text-white font-mono font-bold text-xs outline-none focus:border-[#2962ff]"
                  />
                </div>

                {/* Editable SL and TP inputs */}
                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <div className="bg-[#1e222d] p-2 rounded border border-[#2a2e39] space-y-1">
                    <label className="text-rose-400 block text-[10px] flex items-center gap-1 font-semibold">
                      <ShieldAlert className="w-3 h-3" /> Custom Stop Loss
                    </label>
                    <input
                      type="number"
                      step="any"
                      value={customSL}
                      onChange={e => setCustomSL(Number(e.target.value))}
                      className="w-full bg-[#131722] border border-[#2a2e39] px-2 py-1 rounded text-rose-400 font-mono font-bold text-xs outline-none focus:border-rose-500"
                    />
                    <div className="text-[9px] text-rose-400/80 font-mono">
                      Risk: -${(Math.abs(executionPlan.entryPrice - customSL) * customQty).toFixed(1)}
                    </div>
                  </div>

                  <div className="bg-[#1e222d] p-2 rounded border border-[#2a2e39] space-y-1">
                    <label className="text-emerald-400 block text-[10px] flex items-center gap-1 font-semibold">
                      <Target className="w-3 h-3" /> Custom Take Profit
                    </label>
                    <input
                      type="number"
                      step="any"
                      value={customTP}
                      onChange={e => setCustomTP(Number(e.target.value))}
                      className="w-full bg-[#131722] border border-[#2a2e39] px-2 py-1 rounded text-emerald-400 font-mono font-bold text-xs outline-none focus:border-emerald-500"
                    />
                    <div className="text-[9px] text-emerald-400/80 font-mono">
                      Target: +${(Math.abs(customTP - executionPlan.entryPrice) * customQty).toFixed(1)}
                    </div>
                  </div>
                </div>

                {/* 1-Click Execution Button */}
                <button
                  onClick={handleConfirmExecute}
                  className={`w-full py-2.5 rounded-lg text-white font-bold text-xs flex items-center justify-center gap-2 transition-all shadow-lg ${
                    executionPlan.direction === 'LONG'
                      ? 'bg-[#089981] hover:bg-[#07806c] shadow-emerald-500/20'
                      : 'bg-[#f23645] hover:bg-[#d62837] shadow-rose-500/20'
                  }`}
                >
                  <Play className="w-4 h-4 fill-white" /> Execute {executionPlan.direction} ({customQty} Units)
                </button>
              </div>
            ) : (
              <div className="text-center py-6 bg-[#131722] rounded-lg border border-[#2a2e39] text-[#787b86]">
                No directional plan currently active. Awaiting high-confluence setup.
              </div>
            )}

            {/* Active Open Positions with SL/TP editing */}
            <div className="space-y-2">
              <span className="text-[11px] text-[#787b86] font-medium block">
                Active Open Positions ({openOrders.length})
              </span>
              {openOrders.length === 0 ? (
                <div className="text-center py-4 bg-[#131722] rounded-lg border border-[#2a2e39] text-[#787b86] text-[11px]">
                  No open positions. Use the order ticket or execute button to enter.
                </div>
              ) : (
                openOrders.map(o => {
                  const isEditing = editingOrderId === o.id;

                  return (
                    <div key={o.id} className="p-2.5 bg-[#131722] rounded-lg border border-[#2a2e39] space-y-1.5">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`text-[10px] font-bold px-1.5 py-0.2 rounded ${
                              o.type === 'LONG' ? 'bg-[#089981] text-white' : 'bg-[#f23645] text-white'
                            }`}
                          >
                            {o.type}
                          </span>
                          <span className="font-bold text-white text-xs">{o.symbol}</span>
                          <span className="text-[10px] text-[#787b86] font-mono">({o.quantity} units)</span>
                        </div>
                        <div
                          className={`font-mono font-bold text-xs ${
                            o.pnl >= 0 ? 'text-[#089981]' : 'text-[#f23645]'
                          }`}
                        >
                          {o.pnl >= 0 ? '+' : ''}${o.pnl.toFixed(2)} ({o.pnlPercent.toFixed(2)}%)
                        </div>
                      </div>

                      <div className="flex justify-between text-[10px] text-[#787b86] font-mono">
                        <span>Entry: {o.entryPrice}</span>
                        <span>Now: {o.currentPrice}</span>
                      </div>

                      {/* SL & TP Display or Edit Mode */}
                      {isEditing ? (
                        <div className="space-y-1.5 pt-1 border-t border-[#2a2e39]">
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <span className="text-[9px] text-rose-400 block">Edit Stop Loss</span>
                              <input
                                type="number"
                                step="any"
                                value={editOrderSL}
                                onChange={e => setEditOrderSL(Number(e.target.value))}
                                className="w-full bg-[#1e222d] border border-[#2a2e39] px-2 py-1 rounded text-rose-400 font-mono text-xs outline-none focus:border-rose-500"
                              />
                            </div>
                            <div>
                              <span className="text-[9px] text-emerald-400 block">Edit Take Profit</span>
                              <input
                                type="number"
                                step="any"
                                value={editOrderTP}
                                onChange={e => setEditOrderTP(Number(e.target.value))}
                                className="w-full bg-[#1e222d] border border-[#2a2e39] px-2 py-1 rounded text-emerald-400 font-mono text-xs outline-none focus:border-emerald-500"
                              />
                            </div>
                          </div>
                          <div className="flex gap-1.5 pt-1">
                            <button
                              onClick={() => saveEditOrder(o.id)}
                              className="flex-1 py-1 bg-[#089981] hover:bg-[#07806c] text-white rounded font-bold text-[10px] flex items-center justify-center gap-1"
                            >
                              <Check className="w-3 h-3" /> Save SL/TP
                            </button>
                            <button
                              onClick={() => setEditingOrderId(null)}
                              className="px-2 py-1 bg-[#2a2e39] text-[#787b86] rounded text-[10px]"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex justify-between items-center text-[10px] text-[#787b86] font-mono">
                          <span>SL: {o.stopLoss} | TP: {o.takeProfit}</span>
                          <button
                            onClick={() => startEditOrder(o)}
                            className="hover:text-white flex items-center gap-0.5 text-[9px] text-[#2962ff] transition-colors"
                          >
                            <Edit2 className="w-3 h-3" /> Modify
                          </button>
                        </div>
                      )}

                      <button
                        onClick={() => onCloseOrder(o.id)}
                        className="w-full mt-1 py-1 rounded bg-[#2a2e39] hover:bg-rose-500/20 hover:text-rose-400 text-white text-[11px] font-semibold transition-colors"
                      >
                        Market Close Position
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* TAB 3: ANALYSIS */}
        {activeTab === 'analysis' && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="bg-[#131722] p-2.5 rounded-lg border border-[#2a2e39]">
                <span className="text-[#787b86] text-[10px] block">Win Rate</span>
                <span className="font-mono font-bold text-base text-white">{metrics.winRate}%</span>
                <span className="text-[9px] text-[#787b86] block">
                  {metrics.winCount}W / {metrics.lossCount}L
                </span>
              </div>

              <div className="bg-[#131722] p-2.5 rounded-lg border border-[#2a2e39]">
                <span className="text-[#787b86] text-[10px] block">Net Realized P&L</span>
                <span
                  className={`font-mono font-bold text-base ${
                    metrics.totalPnL >= 0 ? 'text-[#089981]' : 'text-[#f23645]'
                  }`}
                >
                  {metrics.totalPnL >= 0 ? '+' : ''}${metrics.totalPnL.toFixed(2)}
                </span>
                <span className="text-[9px] text-[#787b86] block">
                  {metrics.totalPnLPercent >= 0 ? '+' : ''}{metrics.totalPnLPercent}% return
                </span>
              </div>

              <div className="bg-[#131722] p-2.5 rounded-lg border border-[#2a2e39]">
                <span className="text-[#787b86] text-[10px] block">Profit Factor</span>
                <span className="font-mono font-bold text-base text-white">{metrics.profitFactor}</span>
                <span className="text-[9px] text-[#787b86] block">Gross Win / Gross Loss</span>
              </div>

              <div className="bg-[#131722] p-2.5 rounded-lg border border-[#2a2e39]">
                <span className="text-[#787b86] text-[10px] block">Max Drawdown</span>
                <span className="font-mono font-bold text-base text-rose-400">-{metrics.maxDrawdown}%</span>
                <span className="text-[9px] text-[#787b86] block">Peak-to-valley risk</span>
              </div>

              <div className="bg-[#131722] p-2.5 rounded-lg border border-[#2a2e39]">
                <span className="text-[#787b86] text-[10px] block">Avg Win / Avg Loss</span>
                <span className="font-mono font-bold text-xs text-white">
                  ${metrics.averageWin.toFixed(0)} / ${metrics.averageLoss.toFixed(0)}
                </span>
                <span className="text-[9px] text-[#787b86] block">Per-trade distribution</span>
              </div>

              <div className="bg-[#131722] p-2.5 rounded-lg border border-[#2a2e39]">
                <span className="text-[#787b86] text-[10px] block">Sharpe Ratio</span>
                <span className="font-mono font-bold text-base text-white">{metrics.sharpeRatio}</span>
                <span className="text-[9px] text-[#787b86] block">Risk-adjusted return</span>
              </div>
            </div>

            <div className="p-3 bg-[#131722] rounded-lg border border-[#2a2e39] space-y-1.5">
              <span className="text-[11px] text-[#787b86] font-medium block">REA Algorithmic Post-Mortem</span>
              <p className="text-[11px] text-[#d1d4dc] leading-relaxed">
                {metrics.totalTrades === 0
                  ? 'No executed trades recorded yet. Run paper trades to produce quantitative statistical distribution curves.'
                  : metrics.winRate >= 50
                  ? `Exceptional edge demonstrated. System maintained a ${metrics.winRate}% win rate across ${metrics.totalTrades} completed orders. Strategy adheres tightly to favorable risk-reward ratios.`
                  : `Drawdown contained within ${metrics.maxDrawdown}%. Adjust stop loss placement or wait for higher confluence score (>60) before executing.`}
              </p>
            </div>

            <button
              onClick={onResetPortfolio}
              className="w-full py-2 rounded bg-[#2a2e39] hover:bg-rose-500/20 hover:text-rose-400 text-[#787b86] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset Simulation & Stats
            </button>
          </div>
        )}

        {/* TAB 4: COPILOT CHAT */}
        {activeTab === 'copilot' && (
          <div className="flex flex-col h-full space-y-2">
            <div className="flex-1 overflow-y-auto space-y-2 p-1 min-h-[300px]">
              {chatMessages.map((msg, i) => (
                <div
                  key={i}
                  className={`p-2.5 rounded-lg text-xs leading-relaxed ${
                    msg.sender === 'user'
                      ? 'bg-[#2962ff]/20 text-white ml-6 border border-[#2962ff]/40'
                      : 'bg-[#131722] text-[#d1d4dc] mr-4 border border-[#2a2e39]'
                  }`}
                >
                  <div className="text-[9px] text-[#787b86] font-bold mb-1 uppercase">
                    {msg.sender === 'user' ? 'You' : 'REA Agent'}
                  </div>
                  <div>{msg.text}</div>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap gap-1">
              {[
                'Why is the signal active?',
                'How do I size my position?',
                'Show support/resistance',
              ].map(q => (
                <button
                  key={q}
                  onClick={() => {
                    setInputQuery(q);
                  }}
                  className="text-[10px] bg-[#131722] hover:bg-[#2a2e39] text-[#787b86] hover:text-white px-2 py-1 rounded border border-[#2a2e39] transition-colors"
                >
                  {q}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5 bg-[#131722] border border-[#2a2e39] p-1.5 rounded-lg">
              <input
                type="text"
                placeholder="Ask REA Agent anything..."
                value={inputQuery}
                onChange={e => setInputQuery(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && handleSendMessage()}
                className="bg-transparent text-white text-xs outline-none flex-1 px-1.5 placeholder-[#787b86]"
              />
              <button
                onClick={handleSendMessage}
                className="p-1.5 bg-[#2962ff] hover:bg-[#1e53e5] text-white rounded transition-colors"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
