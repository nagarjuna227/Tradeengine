import React, { useState } from 'react';
import { IndicatorConfig } from '../types';
import { X, Search, Check, Sliders } from 'lucide-react';

// String parameters that take one of a fixed set of values (shown as a dropdown)
const PARAM_CHOICES: Record<string, string[]> = {
  model: ['holdout', 'learned'],
  sides: ['both', 'short', 'long'],
};

interface IndicatorModalProps {
  isOpen: boolean;
  onClose: () => void;
  indicators: IndicatorConfig[];
  onToggleIndicator: (id: string) => void;
  onUpdateParams: (id: string, params: Record<string, any>) => void;
  onUpdateColor: (id: string, color: string) => void;
}

export const IndicatorModal: React.FC<IndicatorModalProps> = ({
  isOpen,
  onClose,
  indicators,
  onToggleIndicator,
  onUpdateParams,
  onUpdateColor,
}) => {
  const [search, setSearch] = useState('');
  const [activeTab, setActiveTab] = useState<'all' | 'trend' | 'momentum' | 'volatility' | 'custom'>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // Read the live config, so the settings pane shows the current values after edits
  const selectedInd = indicators.find(ind => ind.id === selectedId) ?? null;

  if (!isOpen) return null;

  const getCategory = (ind: IndicatorConfig): 'trend' | 'momentum' | 'volatility' | 'custom' => {
    if (ind.type === 'Custom') return 'custom';
    if (ind.type === 'RSI' || ind.type === 'MACD' || ind.type === 'Stochastic') return 'momentum';
    if (ind.type === 'BollingerBands' || ind.type === 'ATR') return 'volatility';
    return 'trend';
  };

  const filtered = indicators.filter(ind => {
    const matchesSearch = ind.name.toLowerCase().includes(search.toLowerCase()) || ind.type.toLowerCase().includes(search.toLowerCase());
    const matchesTab = activeTab === 'all' || getCategory(ind) === activeTab;
    return matchesSearch && matchesTab;
  });

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4 select-none">
      <div className="bg-[#1e222d] border border-[#363a45] rounded-xl w-full max-w-2xl h-[560px] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-[#2a2e39] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sliders className="w-5 h-5 text-[#2962ff]" />
            <h2 className="text-base font-bold text-white">Indicators, Metrics & Strategies</h2>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded hover:bg-[#2a2e39] text-[#787b86] hover:text-white transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Search & Tabs */}
        <div className="px-5 py-3 border-b border-[#2a2e39] flex flex-col gap-2.5">
          <div className="flex items-center gap-2 bg-[#131722] border border-[#2a2e39] px-3 py-2 rounded-lg">
            <Search className="w-4 h-4 text-[#787b86]" />
            <input
              type="text"
              placeholder="Search EMA, RSI, Supertrend, Bollinger..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="bg-transparent text-white text-xs w-full outline-none placeholder-[#787b86]"
              autoFocus
            />
          </div>

          <div className="flex items-center gap-1.5 text-xs">
            {(['all', 'trend', 'momentum', 'volatility', 'custom'] as const).map(tab => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`px-3 py-1 rounded-md capitalize font-medium transition-colors ${
                  activeTab === tab
                    ? 'bg-[#2962ff] text-white'
                    : 'text-[#787b86] hover:text-[#d1d4dc] hover:bg-[#2a2e39]'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>

        {/* Content list & settings */}
        <div className="flex-1 flex overflow-hidden">
          {/* Indicator list */}
          <div className="flex-1 overflow-y-auto p-4 space-y-2 border-r border-[#2a2e39]">
            {filtered.length === 0 ? (
              <div className="text-center py-12 text-[#787b86] text-xs">No indicators match your filter.</div>
            ) : (
              filtered.map(ind => (
                <div
                  key={ind.id}
                  onClick={() => setSelectedId(ind.id)}
                  className={`p-3 rounded-lg border flex items-center justify-between cursor-pointer transition-all ${
                    selectedInd?.id === ind.id
                      ? 'bg-[#2a2e39] border-[#2962ff]'
                      : 'bg-[#131722] border-[#2a2e39] hover:border-[#363a45]'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span
                      className="w-3.5 h-3.5 rounded-full border border-black/40 flex-shrink-0"
                      style={{ backgroundColor: ind.color }}
                    />
                    <div>
                      <div className="font-semibold text-white text-xs flex items-center gap-2">
                        <span>{ind.name}</span>
                        <span className="text-[10px] text-[#787b86] bg-[#2a2e39] px-1.5 py-0.5 rounded">
                          {ind.pane === 'main' ? 'Overlay' : 'Sub-Pane'}
                        </span>
                      </div>
                      <div className="text-[10px] text-[#787b86]">
                        {Object.entries(ind.params)
                          .map(([k, v]) => `${k}: ${v}`)
                          .join(', ')}
                      </div>
                    </div>
                  </div>

                  <button
                    onClick={e => {
                      e.stopPropagation();
                      onToggleIndicator(ind.id);
                    }}
                    className={`px-3 py-1 rounded text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                      ind.enabled
                        ? 'bg-[#089981]/20 text-[#089981] border border-[#089981]/40 hover:bg-rose-500/20 hover:text-rose-400'
                        : 'bg-[#2a2e39] text-[#787b86] hover:text-white'
                    }`}
                  >
                    {ind.enabled ? (
                      <>
                        <Check className="w-3.5 h-3.5" /> Active
                      </>
                    ) : (
                      'Enable'
                    )}
                  </button>
                </div>
              ))
            )}
          </div>

          {/* Quick Settings pane */}
          {selectedInd && (
            <div className="w-64 p-4 bg-[#1e222d] overflow-y-auto space-y-4 text-xs">
              <h3 className="font-bold text-white text-sm border-b border-[#2a2e39] pb-2">
                {selectedInd.name} Settings
              </h3>

              {/* Color picker */}
              <div>
                <label className="block text-[#787b86] mb-1.5 font-medium">Line Color</label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={selectedInd.color}
                    onChange={e => onUpdateColor(selectedInd.id, e.target.value)}
                    className="w-8 h-8 rounded bg-transparent cursor-pointer border border-[#363a45]"
                  />
                  <span className="font-mono text-white text-xs">{selectedInd.color}</span>
                </div>
              </div>

              {/* Parameters */}
              <div className="space-y-3">
                <label className="block text-[#787b86] font-medium">Parameters</label>
                {Object.entries(selectedInd.params).map(([key, val]) => {
                  const set = (v: number | string | boolean) =>
                    onUpdateParams(selectedInd.id, { ...selectedInd.params, [key]: v });
                  const inputCls =
                    'w-full bg-[#131722] border border-[#2a2e39] px-2.5 py-1.5 rounded text-white text-xs font-mono outline-none focus:border-[#2962ff]';
                  const choices = PARAM_CHOICES[key];
                  return (
                    <div key={key}>
                      <span className="text-[#d1d4dc] capitalize text-[11px] block mb-1">{key}</span>
                      {typeof val === 'boolean' ? (
                        <input type="checkbox" checked={val} onChange={e => set(e.target.checked)} className="w-4 h-4" />
                      ) : choices ? (
                        <select value={String(val)} onChange={e => set(e.target.value)} className={inputCls}>
                          {choices.map(c => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      ) : typeof val === 'string' ? (
                        <input type="text" value={val} onChange={e => set(e.target.value)} className={inputCls} />
                      ) : (
                        <input
                          type="number"
                          value={val as number}
                          onChange={e => {
                            const num = Number(e.target.value);
                            set(isNaN(num) ? val : num);
                          }}
                          className={inputCls}
                        />
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="pt-4 border-t border-[#2a2e39]">
                <button
                  onClick={() => onToggleIndicator(selectedInd.id)}
                  className={`w-full py-2 rounded font-semibold text-xs transition-colors ${
                    selectedInd.enabled
                      ? 'bg-rose-500/20 text-rose-400 border border-rose-500/40 hover:bg-rose-500/30'
                      : 'bg-[#2962ff] text-white hover:bg-[#1e53e5]'
                  }`}
                >
                  {selectedInd.enabled ? 'Remove from Chart' : 'Add to Chart'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
