import React, { useState, useEffect } from 'react';
import { SymbolInfo, Candle, TradeOrder } from '../types';
import { X, ArrowUpRight, ArrowDownRight, ShieldAlert, Target, DollarSign, Calculator } from 'lucide-react';

interface OrderTicketModalProps {
  isOpen: boolean;
  onClose: () => void;
  direction: 'LONG' | 'SHORT';
  currentSymbol: SymbolInfo;
  activeCandle: Candle | null;
  accountBalance: number;
  onPlaceOrder: (order: {
    type: 'LONG' | 'SHORT';
    quantity: number;
    entryPrice: number;
    stopLoss: number;
    takeProfit: number;
  }) => void;
}

export const OrderTicketModal: React.FC<OrderTicketModalProps> = ({
  isOpen,
  onClose,
  direction: initialDirection,
  currentSymbol,
  activeCandle,
  accountBalance,
  onPlaceOrder,
}) => {
  const [direction, setDirection] = useState<'LONG' | 'SHORT'>(initialDirection);
  const currentPrice = activeCandle?.close ?? currentSymbol.basePrice;

  // Form states
  const [orderType, setOrderType] = useState<'MARKET' | 'LIMIT'>('MARKET');
  const [limitPrice, setLimitPrice] = useState<number>(currentPrice);
  const [quantity, setQuantity] = useState<number>(10);
  const [enableSL, setEnableSL] = useState<boolean>(true);
  const [enableTP, setEnableTP] = useState<boolean>(true);
  const [stopLoss, setStopLoss] = useState<number>(0);
  const [takeProfit, setTakeProfit] = useState<number>(0);

  useEffect(() => {
    setDirection(initialDirection);
  }, [initialDirection]);

  // Recalculate default SL & TP whenever price or direction changes
  useEffect(() => {
    const entry = orderType === 'MARKET' ? currentPrice : limitPrice;
    const atrOffset = entry * 0.015; // 1.5% ATR default

    if (direction === 'LONG') {
      setStopLoss(Number((entry - atrOffset).toFixed(currentSymbol.precision)));
      setTakeProfit(Number((entry + atrOffset * 2).toFixed(currentSymbol.precision)));
    } else {
      setStopLoss(Number((entry + atrOffset).toFixed(currentSymbol.precision)));
      setTakeProfit(Number((entry - atrOffset * 2).toFixed(currentSymbol.precision)));
    }
    setLimitPrice(currentPrice);
  }, [currentPrice, direction, orderType, currentSymbol]);

  if (!isOpen) return null;

  const effectiveEntry = orderType === 'MARKET' ? currentPrice : limitPrice;
  const isLong = direction === 'LONG';

  // Risk and Reward calculations
  const riskPerUnit = enableSL ? Math.abs(effectiveEntry - stopLoss) : 0;
  const totalRiskUSD = Number((riskPerUnit * quantity).toFixed(2));
  const riskPercentOfAccount = Number(((totalRiskUSD / (accountBalance || 1)) * 100).toFixed(2));

  const rewardPerUnit = enableTP ? Math.abs(takeProfit - effectiveEntry) : 0;
  const totalRewardUSD = Number((rewardPerUnit * quantity).toFixed(2));
  const rewardPercentOfAccount = Number(((totalRewardUSD / (accountBalance || 1)) * 100).toFixed(2));

  const riskRewardRatio = riskPerUnit > 0 ? Number((rewardPerUnit / riskPerUnit).toFixed(2)) : 0;
  const totalOrderValue = Number((effectiveEntry * quantity).toFixed(2));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (quantity <= 0) return;

    onPlaceOrder({
      type: direction,
      entryPrice: effectiveEntry,
      quantity,
      stopLoss: enableSL ? stopLoss : 0,
      takeProfit: enableTP ? takeProfit : 0,
    });

    onClose();
  };

  const setQtyPreset = (multiplier: number) => {
    // calculate quantity based on percentage of available account balance
    const available = accountBalance * multiplier;
    const units = Math.max(1, Math.floor(available / effectiveEntry));
    setQuantity(units);
  };

  return (
    <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4 select-none">
      <div className="bg-[#1e222d] border border-[#363a45] rounded-xl w-full max-w-md flex flex-col shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Header with Direction Switcher */}
        <div className="px-5 py-3.5 border-b border-[#2a2e39] flex items-center justify-between bg-[#181b24]">
          <div className="flex items-center gap-2">
            <Calculator className="w-5 h-5 text-[#2962ff]" />
            <div>
              <h2 className="text-sm font-bold text-white flex items-center gap-1.5">
                <span>Order Execution Ticket</span>
                <span className="text-[10px] bg-[#2a2e39] text-[#787b86] px-1.5 py-0.5 rounded font-mono">
                  {currentSymbol.symbol}
                </span>
              </h2>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded hover:bg-[#2a2e39] text-[#787b86] hover:text-white transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Direction Tabs */}
        <div className="grid grid-cols-2 p-3 gap-2 bg-[#131722] border-b border-[#2a2e39]">
          <button
            type="button"
            onClick={() => setDirection('LONG')}
            className={`py-2 rounded-lg font-bold text-xs flex items-center justify-center gap-1.5 transition-all ${
              isLong
                ? 'bg-[#089981] text-white shadow-lg shadow-emerald-500/20'
                : 'bg-[#1e222d] text-[#787b86] hover:text-white hover:bg-[#2a2e39]'
            }`}
          >
            <ArrowUpRight className="w-4 h-4" /> BUY / LONG
          </button>
          <button
            type="button"
            onClick={() => setDirection('SHORT')}
            className={`py-2 rounded-lg font-bold text-xs flex items-center justify-center gap-1.5 transition-all ${
              !isLong
                ? 'bg-[#f23645] text-white shadow-lg shadow-rose-500/20'
                : 'bg-[#1e222d] text-[#787b86] hover:text-white hover:bg-[#2a2e39]'
            }`}
          >
            <ArrowDownRight className="w-4 h-4" /> SELL / SHORT
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-4 space-y-3.5 text-xs">
          {/* Order Type & Price */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] text-[#787b86] block mb-1">Order Type</label>
              <select
                value={orderType}
                onChange={e => setOrderType(e.target.value as any)}
                className="w-full bg-[#131722] border border-[#2a2e39] px-2.5 py-1.5 rounded text-white text-xs outline-none focus:border-[#2962ff]"
              >
                <option value="MARKET">Market Order</option>
                <option value="LIMIT">Limit Order</option>
              </select>
            </div>

            <div>
              <label className="text-[11px] text-[#787b86] block mb-1">
                {orderType === 'MARKET' ? 'Market Price' : 'Limit Price'}
              </label>
              <input
                type="number"
                step="any"
                disabled={orderType === 'MARKET'}
                value={orderType === 'MARKET' ? currentPrice : limitPrice}
                onChange={e => setLimitPrice(Number(e.target.value))}
                className={`w-full bg-[#131722] border border-[#2a2e39] px-2.5 py-1.5 rounded text-white text-xs font-mono outline-none ${
                  orderType === 'MARKET' ? 'opacity-60 cursor-not-allowed' : 'focus:border-[#2962ff]'
                }`}
              />
            </div>
          </div>

          {/* Quantity (Shares / Units) */}
          <div className="space-y-1.5">
            <div className="flex justify-between items-center text-[11px]">
              <span className="text-[#787b86] font-medium">Quantity (Units / Shares)</span>
              <span className="text-[#787b86] font-mono">
                Order Value: <span className="text-white font-bold">${totalOrderValue}</span>
              </span>
            </div>
            <div className="flex gap-2">
              <input
                type="number"
                min="0.0001"
                step="any"
                required
                value={quantity}
                onChange={e => setQuantity(Math.max(0.0001, Number(e.target.value)))}
                className="flex-1 bg-[#131722] border border-[#2a2e39] px-3 py-2 rounded text-white text-sm font-mono font-bold outline-none focus:border-[#2962ff]"
              />
              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={() => setQtyPreset(0.1)}
                  className="px-2 py-1 rounded bg-[#131722] hover:bg-[#2a2e39] text-[#787b86] hover:text-white border border-[#2a2e39] text-[10px] font-semibold"
                >
                  10%
                </button>
                <button
                  type="button"
                  onClick={() => setQtyPreset(0.25)}
                  className="px-2 py-1 rounded bg-[#131722] hover:bg-[#2a2e39] text-[#787b86] hover:text-white border border-[#2a2e39] text-[10px] font-semibold"
                >
                  25%
                </button>
                <button
                  type="button"
                  onClick={() => setQtyPreset(0.5)}
                  className="px-2 py-1 rounded bg-[#131722] hover:bg-[#2a2e39] text-[#787b86] hover:text-white border border-[#2a2e39] text-[10px] font-semibold"
                >
                  50%
                </button>
              </div>
            </div>
          </div>

          {/* Stop Loss (SL) */}
          <div className="p-2.5 bg-[#131722] rounded-lg border border-[#2a2e39] space-y-2">
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-1.5 cursor-pointer text-xs font-semibold text-rose-400">
                <input
                  type="checkbox"
                  checked={enableSL}
                  onChange={e => setEnableSL(e.target.checked)}
                  className="accent-rose-500 rounded cursor-pointer"
                />
                <ShieldAlert className="w-3.5 h-3.5" /> Stop Loss (SL)
              </label>
              {enableSL && (
                <span className="font-mono text-[10px] text-rose-400">
                  Risk: -${totalRiskUSD} ({riskPercentOfAccount}%)
                </span>
              )}
            </div>

            {enableSL && (
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  step="any"
                  value={stopLoss}
                  onChange={e => setStopLoss(Number(e.target.value))}
                  className="w-full bg-[#1e222d] border border-[#2a2e39] px-2.5 py-1.5 rounded text-rose-400 font-mono font-bold text-xs outline-none focus:border-rose-500"
                />
              </div>
            )}
          </div>

          {/* Take Profit (TP) */}
          <div className="p-2.5 bg-[#131722] rounded-lg border border-[#2a2e39] space-y-2">
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-1.5 cursor-pointer text-xs font-semibold text-emerald-400">
                <input
                  type="checkbox"
                  checked={enableTP}
                  onChange={e => setEnableTP(e.target.checked)}
                  className="accent-emerald-500 rounded cursor-pointer"
                />
                <Target className="w-3.5 h-3.5" /> Take Profit (TP)
              </label>
              {enableTP && (
                <span className="font-mono text-[10px] text-emerald-400">
                  Target: +${totalRewardUSD} (+{rewardPercentOfAccount}%)
                </span>
              )}
            </div>

            {enableTP && (
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  step="any"
                  value={takeProfit}
                  onChange={e => setTakeProfit(Number(e.target.value))}
                  className="w-full bg-[#1e222d] border border-[#2a2e39] px-2.5 py-1.5 rounded text-emerald-400 font-mono font-bold text-xs outline-none focus:border-emerald-500"
                />
              </div>
            )}
          </div>

          {/* Risk to Reward Badge */}
          {enableSL && enableTP && riskRewardRatio > 0 && (
            <div className="flex items-center justify-between px-3 py-1.5 bg-[#1e222d] rounded border border-[#2a2e39] text-[11px]">
              <span className="text-[#787b86]">Risk / Reward Ratio</span>
              <span className="font-mono font-bold text-white">1 : {riskRewardRatio}</span>
            </div>
          )}

          {/* Submit Action */}
          <button
            type="submit"
            className={`w-full py-2.5 rounded-lg text-white font-bold text-xs flex items-center justify-center gap-2 transition-all shadow-lg mt-2 ${
              isLong
                ? 'bg-[#089981] hover:bg-[#07806c] shadow-emerald-500/20'
                : 'bg-[#f23645] hover:bg-[#d62837] shadow-rose-500/20'
            }`}
          >
            {isLong ? <ArrowUpRight className="w-4 h-4" /> : <ArrowDownRight className="w-4 h-4" />}
            Confirm & Execute {direction} ({quantity} Units)
          </button>
        </form>
      </div>
    </div>
  );
};
