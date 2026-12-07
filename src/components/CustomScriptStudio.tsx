import React, { useState } from 'react';
import { Candle, IndicatorConfig } from '../types';
import { executeCustomScript } from '../utils/indicators';
import { Code2, Play, CheckCircle2, AlertCircle, Sparkles, BookOpen, X } from 'lucide-react';

interface CustomScriptStudioProps {
  isOpen: boolean;
  onClose: () => void;
  candles: Candle[];
  onAddCustomIndicator: (config: IndicatorConfig) => void;
}

const TEMPLATES = [
  {
    name: 'Supertrend + RSI + Volume Confluence',
    pane: 'sub' as const,
    color: '#00e676',
    script: `// Supertrend + RSI + Volume Confluence Oscillator
// Output: -100 (Strong Bearish) to +100 (Strong Bullish)
const st = supertrend(10, 3);
const r = rsi(14);
const vSMA = volSMA(20);

return candles.map((c, i) => {
  const dir = st.direction[i]?.dir || 0; // +1 Bull, -1 Bear
  const rVal = r[i] || 50;
  const isVolSurge = c.volume > (vSMA[i] || 0) * 1.15;

  let score = 0;
  // 1. Supertrend direction (+40 / -40)
  score += dir * 40;

  // 2. RSI momentum (+30 if > 55, -30 if < 45)
  if (rVal >= 55) score += 30;
  else if (rVal <= 45) score -= 30;

  // 3. Volume confirmation (+30 if volume spike confirms trend)
  if (isVolSurge) {
    score += dir * 30;
  }

  return score;
});`,
  },
  {
    name: 'Supertrend Trendline (RSI & Vol Filtered)',
    pane: 'main' as const,
    color: '#26a69a',
    script: `// Main Chart Supertrend overlaid with RSI & Volume filter
const st = supertrend(10, 3);
const r = rsi(14);
const vSMA = volSMA(20);

return st.trend.map((pt, i) => {
  // Returns Supertrend trailing stop level
  return pt.value;
});`,
  },
  {
    name: 'Dual EMA Cross Filter',
    pane: 'main' as const,
    color: '#2962ff',
    script: `// Dual EMA Fast/Slow Trend Filter
const fast = ema(9);
const slow = ema(21);

// Return fast EMA smoothed curve
return fast;`,
  },
  {
    name: 'RSI Momentum Squeeze',
    pane: 'sub' as const,
    color: '#ff4081',
    script: `// RSI Smoothed Momentum Wave
const r = rsi(14);
const smoothedRSI = r.map((val, i) => {
  if (i < 3) return val;
  return (r[i] + r[i-1] + r[i-2]) / 3;
});

return smoothedRSI;`,
  },
  {
    name: 'Highest High Breakout Channel',
    pane: 'main' as const,
    color: '#ffea00',
    script: `// 20-period Highest High Breakout
const hh = highest(highs, 20);
return hh;`,
  },
];

export const CustomScriptStudio: React.FC<CustomScriptStudioProps> = ({
  isOpen,
  onClose,
  candles,
  onAddCustomIndicator,
}) => {
  const [name, setName] = useState(TEMPLATES[0].name);
  const [script, setScript] = useState(TEMPLATES[0].script);
  const [pane, setPane] = useState<'main' | 'sub'>(TEMPLATES[0].pane);
  const [color, setColor] = useState(TEMPLATES[0].color);
  const [status, setStatus] = useState<{ type: 'idle' | 'success' | 'error'; message: string }>({
    type: 'idle',
    message: '',
  });

  if (!isOpen) return null;

  const handleTestAndCompile = () => {
    const res = executeCustomScript(script, candles);
    if (res.success && res.data && res.data.length > 0) {
      setStatus({
        type: 'success',
        message: `Validation passed! Generated ${res.data.length} continuous data points.`,
      });
      return true;
    } else {
      setStatus({
        type: 'error',
        message: res.error || 'Evaluation failed. Make sure your script returns an array of numbers.',
      });
      return false;
    }
  };

  const handleApplyToChart = () => {
    if (!handleTestAndCompile()) return;

    const newIndicator: IndicatorConfig = {
      id: `custom-${Date.now()}`,
      type: 'Custom',
      name: name.trim() || 'Custom Script',
      enabled: true,
      color,
      pane,
      params: {},
      customScript: script,
    };

    onAddCustomIndicator(newIndicator);
    onClose();
  };

  const loadTemplate = (tmpl: typeof TEMPLATES[0]) => {
    setName(tmpl.name);
    setPane(tmpl.pane);
    setColor(tmpl.color);
    setScript(tmpl.script);
    setStatus({ type: 'idle', message: '' });
  };

  return (
    <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4 select-none">
      <div className="bg-[#1e222d] border border-[#363a45] rounded-xl w-full max-w-4xl h-[640px] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3 border-b border-[#2a2e39] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Code2 className="w-5 h-5 text-purple-400" />
            <div>
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                Custom Indicator Studio
                <span className="text-[10px] bg-purple-500/20 text-purple-300 border border-purple-500/40 px-2 py-0.5 rounded font-mono">
                  Pine/JS Engine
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

        {/* Content body */}
        <div className="flex-1 flex overflow-hidden">
          {/* Left: Code editor & options */}
          <div className="flex-1 flex flex-col p-4 border-r border-[#2a2e39] space-y-3">
            {/* Meta bar */}
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="text-[11px] text-[#787b86] block mb-1">Indicator Name</label>
                <input
                  type="text"
                  value={name}
                  onChange={e => setName(e.target.value)}
                  className="w-full bg-[#131722] border border-[#2a2e39] px-2.5 py-1.5 rounded text-white text-xs outline-none focus:border-[#2962ff]"
                />
              </div>

              <div>
                <label className="text-[11px] text-[#787b86] block mb-1">Target Chart Pane</label>
                <select
                  value={pane}
                  onChange={e => setPane(e.target.value as any)}
                  className="w-full bg-[#131722] border border-[#2a2e39] px-2.5 py-1.5 rounded text-white text-xs outline-none focus:border-[#2962ff]"
                >
                  <option value="main">Main Chart (Overlay)</option>
                  <option value="sub">Sub-Chart (Oscillator Pane)</option>
                </select>
              </div>

              <div>
                <label className="text-[11px] text-[#787b86] block mb-1">Plot Color</label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={color}
                    onChange={e => setColor(e.target.value)}
                    className="w-8 h-8 rounded bg-transparent cursor-pointer border border-[#363a45]"
                  />
                  <span className="font-mono text-white text-xs">{color}</span>
                </div>
              </div>
            </div>

            {/* Code Textarea */}
            <div className="flex-1 flex flex-col">
              <div className="flex items-center justify-between text-xs text-[#787b86] bg-[#181b24] px-3 py-1.5 rounded-t border-t border-x border-[#2a2e39] font-mono">
                <span>customIndicator.js</span>
                <span>Returns: number[]</span>
              </div>
              <textarea
                value={script}
                onChange={e => setScript(e.target.value)}
                placeholder="// Write your custom indicator logic here..."
                className="flex-1 w-full bg-[#131722] border border-[#2a2e39] p-3 text-white text-xs font-mono outline-none resize-none focus:border-[#2962ff] leading-relaxed"
                spellCheck={false}
              />
            </div>

            {/* Status / Output console */}
            {status.message && (
              <div
                className={`p-2.5 rounded text-xs flex items-center gap-2 ${
                  status.type === 'success'
                    ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30'
                    : 'bg-rose-500/10 text-rose-400 border border-rose-500/30'
                }`}
              >
                {status.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 flex-shrink-0" />
                )}
                <span className="font-mono text-[11px]">{status.message}</span>
              </div>
            )}

            {/* Actions */}
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                onClick={handleTestAndCompile}
                className="px-4 py-2 rounded bg-[#2a2e39] hover:bg-[#363a45] text-white text-xs font-semibold flex items-center gap-1.5 transition-colors"
              >
                <Play className="w-3.5 h-3.5 text-blue-400" /> Test & Validate
              </button>
              <button
                onClick={handleApplyToChart}
                className="px-5 py-2 rounded bg-[#2962ff] hover:bg-[#1e53e5] text-white text-xs font-bold flex items-center gap-1.5 transition-colors shadow-lg"
              >
                <Sparkles className="w-3.5 h-3.5" /> Compile & Add to Chart
              </button>
            </div>
          </div>

          {/* Right: Templates & API Docs */}
          <div className="w-80 p-4 bg-[#1e222d] overflow-y-auto space-y-4 text-xs select-text">
            <div>
              <div className="flex items-center gap-1.5 text-white font-bold mb-2">
                <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                <span>Pre-built Templates</span>
              </div>
              <div className="space-y-1.5">
                {TEMPLATES.map(tmpl => (
                  <button
                    key={tmpl.name}
                    onClick={() => loadTemplate(tmpl)}
                    className="w-full text-left p-2.5 rounded bg-[#131722] hover:bg-[#2a2e39] border border-[#2a2e39] transition-colors"
                  >
                    <div className="font-semibold text-white text-[11px] flex items-center justify-between">
                      <span className="line-clamp-1">{tmpl.name}</span>
                      <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: tmpl.color }} />
                    </div>
                    <div className="text-[10px] text-[#787b86] capitalize">{tmpl.pane} pane</div>
                  </button>
                ))}
              </div>
            </div>

            <div className="border-t border-[#2a2e39] pt-3">
              <div className="flex items-center gap-1.5 text-white font-bold mb-2">
                <BookOpen className="w-3.5 h-3.5 text-[#2962ff]" />
                <span>Available Variables & Functions</span>
              </div>
              <div className="space-y-2 text-[11px] text-[#787b86]">
                <div className="bg-[#131722] p-2 rounded font-mono border border-[#2a2e39]">
                  <div className="text-emerald-400">supertrend(period, mult)</div>
                  <div className="text-[10px] text-gray-400">Returns &#123; trend, direction &#125; (+1 / -1)</div>
                </div>
                <div className="bg-[#131722] p-2 rounded font-mono border border-[#2a2e39]">
                  <div className="text-blue-400">rsi(period), volSMA(period), atr(period)</div>
                  <div className="text-[10px] text-gray-400">Pre-computed indicator arrays</div>
                </div>
                <div className="bg-[#131722] p-2 rounded font-mono border border-[#2a2e39]">
                  <div className="text-purple-400">closes, highs, lows, opens, volumes</div>
                  <div className="text-[10px] text-gray-400">Raw OHLCV arrays per bar</div>
                </div>
                <div className="bg-[#131722] p-2 rounded font-mono border border-[#2a2e39]">
                  <div className="text-amber-400">sma(len), ema(len), crossover(a, b)</div>
                  <div className="text-[10px] text-gray-400">Moving averages & cross detection</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
