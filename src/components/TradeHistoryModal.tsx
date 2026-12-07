import React from 'react';
import { TradeOrder } from '../types';
import { X, History, Download, Trash2, ArrowUpRight, ArrowDownRight } from 'lucide-react';

interface TradeHistoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  orders: TradeOrder[];
  onClearHistory: () => void;
}

export const TradeHistoryModal: React.FC<TradeHistoryModalProps> = ({
  isOpen,
  onClose,
  orders,
  onClearHistory,
}) => {
  if (!isOpen) return null;

  const exportCSV = () => {
    const headers = ['ID', 'Symbol', 'Type', 'Entry Price', 'Exit Price', 'PnL ($)', 'PnL (%)', 'Status', 'Opened By'];
    const rows = orders.map(o => [
      o.id,
      o.symbol,
      o.type,
      o.entryPrice,
      o.exitPrice ?? '',
      o.pnl.toFixed(2),
      o.pnlPercent.toFixed(2),
      o.status,
      o.openedByREA ? 'REA Agent' : 'Manual',
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers, ...rows].map(e => e.join(',')).join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `tradeengine_history_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4 select-none">
      <div className="bg-[#1e222d] border border-[#363a45] rounded-xl w-full max-w-4xl h-[560px] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-[#2a2e39] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <History className="w-5 h-5 text-[#2962ff]" />
            <h2 className="text-base font-bold text-white">Paper Trading Ledger & Execution History</h2>
          </div>
          <div className="flex items-center gap-2">
            {orders.length > 0 && (
              <>
                <button
                  onClick={exportCSV}
                  className="px-3 py-1.5 rounded bg-[#2a2e39] hover:bg-[#363a45] text-white text-xs font-semibold flex items-center gap-1.5 transition-colors"
                >
                  <Download className="w-3.5 h-3.5" /> Export CSV
                </button>
                <button
                  onClick={onClearHistory}
                  className="px-3 py-1.5 rounded bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 text-xs font-semibold flex items-center gap-1.5 border border-rose-500/30 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Clear History
                </button>
              </>
            )}
            <button
              onClick={onClose}
              className="p-1 rounded hover:bg-[#2a2e39] text-[#787b86] hover:text-white transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Content Table */}
        <div className="flex-1 overflow-y-auto p-4">
          {orders.length === 0 ? (
            <div className="text-center py-20 text-[#787b86] text-xs">
              No orders have been recorded yet. Execute trades using REA Agent or the Quick Trade buttons.
            </div>
          ) : (
            <table className="w-full text-left text-xs text-[#d1d4dc]">
              <thead>
                <tr className="border-b border-[#2a2e39] text-[#787b86] text-[11px] uppercase">
                  <th className="pb-2">Time</th>
                  <th className="pb-2">Asset</th>
                  <th className="pb-2">Side</th>
                  <th className="pb-2">Entry</th>
                  <th className="pb-2">Exit</th>
                  <th className="pb-2">SL / TP</th>
                  <th className="pb-2">Realized PnL</th>
                  <th className="pb-2">Status</th>
                  <th className="pb-2">Source</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#2a2e39]/60">
                {orders.map(o => (
                  <tr key={o.id} className="hover:bg-[#2a2e39]/40 transition-colors">
                    <td className="py-2.5 font-mono text-[11px] text-[#787b86]">
                      {new Date(o.timestamp * 1000).toLocaleTimeString()}
                    </td>
                    <td className="py-2.5 font-bold text-white">{o.symbol}</td>
                    <td className="py-2.5">
                      <span
                        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold ${
                          o.type === 'LONG'
                            ? 'bg-emerald-500/20 text-emerald-400'
                            : 'bg-rose-500/20 text-rose-400'
                        }`}
                      >
                        {o.type === 'LONG' ? <ArrowUpRight className="w-3 h-3" /> : <ArrowDownRight className="w-3 h-3" />}
                        {o.type}
                      </span>
                    </td>
                    <td className="py-2.5 font-mono">{o.entryPrice}</td>
                    <td className="py-2.5 font-mono">{o.exitPrice ?? '-'}</td>
                    <td className="py-2.5 font-mono text-[11px] text-[#787b86]">
                      {o.stopLoss} / {o.takeProfit}
                    </td>
                    <td className="py-2.5 font-mono font-bold">
                      <span className={o.pnl >= 0 ? 'text-[#089981]' : 'text-[#f23645]'}>
                        {o.pnl >= 0 ? '+' : ''}${o.pnl.toFixed(2)} ({o.pnlPercent.toFixed(2)}%)
                      </span>
                    </td>
                    <td className="py-2.5">
                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded ${
                          o.status === 'CLOSED_WIN'
                            ? 'bg-[#089981]/20 text-[#089981]'
                            : o.status === 'CLOSED_LOSS'
                            ? 'bg-[#f23645]/20 text-[#f23645]'
                            : 'bg-blue-500/20 text-blue-400'
                        }`}
                      >
                        {o.status.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="py-2.5 text-[11px] text-[#787b86]">
                      {o.openedByREA ? 'REA Agent' : 'Manual'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
};
