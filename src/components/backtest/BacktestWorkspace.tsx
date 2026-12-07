import React, { useEffect, useMemo, useState } from 'react';
import { X, Play, Loader2, AlertTriangle, Download, FlaskConical } from 'lucide-react';
import {
  api,
  ApiCandle,
  ApiError,
  BacktestRequest,
  BacktestResult,
  ExitCfg,
  InstrumentCfg,
  inr,
  istTime,
  StrategyInfo,
  Trade,
} from '../../api/client';
import { executeCustomScript } from '../../utils/indicators';
import { Candle } from '../../types';
import { ParamForm, schemaDefaults, inputCls } from './ParamForm';
import { EquityChart, TradeDayChart } from './Charts';

const SPOT: Record<string, string> = { NIFTY: 'NSE:NIFTY50-INDEX', BANKNIFTY: 'NSE:NIFTYBANK-INDEX' };

const DEFAULT_INS: InstrumentCfg = {
  kind: 'options',
  lots: 1,
  strike_mode: 'atm',
  strike_steps: 0,
  target_premium: 40,
  expiry: 'nearest',
  premium_source: 'auto',
  iv: 0.13,
  slippage: 0.5,
};
const DEFAULT_EXIT: ExitCfg = { mode: 'strategy', rr: 2, trail_atr: 2 };

const SCRIPT_TEMPLATE = `// Return +1 (long / CE), -1 (short / PE) or 0 for every bar.
// The backtester enters on non-zero bars with an ATR stop and an R target.
// Example: 9/21 EMA cross.
const pad = a => Array(candles.length - a.length).fill(NaN).concat(a);
const fast = pad(ema(9)), slow = pad(ema(21));
return candles.map((c, i) => {
  if (i === 0) return 0;
  if (fast[i - 1] <= slow[i - 1] && fast[i] > slow[i]) return 1;
  if (fast[i - 1] >= slow[i - 1] && fast[i] < slow[i]) return -1;
  return 0;
});`;

const Field: React.FC<{ label: string; title?: string; children: React.ReactNode }> = ({ label, title, children }) => (
  <label className="flex flex-col gap-1" title={title}>
    <span className="text-[10px] uppercase tracking-wide text-[#787b86]">{label}</span>
    {children}
  </label>
);

const Section: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <div className="border-b border-[#2a2e39] pb-3 mb-3">
    <div className="text-[11px] font-semibold text-[#d1d4dc] mb-2">{title}</div>
    {children}
  </div>
);

const Kpi: React.FC<{ label: string; value: string; tone?: 'pos' | 'neg' | 'muted'; title?: string }> = ({ label, value, tone, title }) => (
  <div className="bg-[#1e222d] rounded px-3 py-2" title={title}>
    <div className="text-[10px] uppercase tracking-wide text-[#787b86]">{label}</div>
    <div
      className={`font-mono text-sm font-bold ${
        tone === 'pos' ? 'text-[#089981]' : tone === 'neg' ? 'text-[#f23645]' : 'text-white'
      }`}
    >
      {value}
    </div>
  </div>
);

export const BacktestWorkspace: React.FC<{ isOpen: boolean; onClose: () => void }> = ({ isOpen, onClose }) => {
  const [strategies, setStrategies] = useState<StrategyInfo[]>([]);
  const [key, setKey] = useState('rea_agent');
  const [params, setParams] = useState<Record<string, unknown>>({});
  const [underlying, setUnderlying] = useState<'NIFTY' | 'BANKNIFTY'>('NIFTY');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [maxPerDay, setMaxPerDay] = useState(1);
  const [flat, setFlat] = useState('15:10');
  const [exit, setExit] = useState<ExitCfg>(DEFAULT_EXIT);
  const [ins, setIns] = useState<InstrumentCfg>(DEFAULT_INS);
  const [script, setScript] = useState(SCRIPT_TEMPLATE);

  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<BacktestResult | null>(null);
  const [selected, setSelected] = useState<Trade | null>(null);
  const [dayCandles, setDayCandles] = useState<ApiCandle[]>([]);
  const [premiumMsg, setPremiumMsg] = useState<string | null>(null);

  const strat = strategies.find(s => s.key === key);

  useEffect(() => {
    if (!isOpen || strategies.length) return;
    api
      .strategies()
      .then(s => {
        setStrategies(s);
        pick(s.find(x => x.key === key) || s[0]);
      })
      .catch(e => setError(e.message));
    api
      .coverage()
      .then(c => {
        const spot = c.series.find(x => x.symbol === SPOT.NIFTY && x.res === '5');
        if (spot && !start) {
          setStart(spot.first.slice(0, 10));
          setEnd(spot.last.slice(0, 10));
        }
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const pick = (s: StrategyInfo) => {
    setKey(s.key);
    setParams(schemaDefaults(s));
    setMaxPerDay(s.defaults.max_trades_per_day ?? 1);
    setIns({ ...DEFAULT_INS, ...(s.defaults.instrument || {}) });
    setExit(DEFAULT_EXIT);
  };

  const buildSignals = async () => {
    const candles = await api.candles(SPOT[underlying], '5', start || undefined, end || undefined);
    const res = executeCustomScript(script, candles as Candle[]);
    if (!res.success || !res.data) throw new Error(`Script error: ${res.error}`);
    const signals = res.data.filter(p => p.value !== 0 && !Number.isNaN(p.value)).map(p => ({ time: p.time, side: p.value > 0 ? 1 : -1 }));
    if (!signals.length) throw new Error('Your script returned no signals (all zeros) for this period');
    return signals;
  };

  const runBacktest = async () => {
    setRunning(true);
    setError(null);
    setSelected(null);
    setPremiumMsg(null);
    try {
      const p = { ...params };
      if (key === 'custom_script') p.signals = await buildSignals();
      const req: BacktestRequest = {
        underlying,
        start: start || null,
        end: end || null,
        strategy: key,
        params: p,
        max_trades_per_day: maxPerDay,
        flat_time: flat,
        exit,
        instrument: ins,
      };
      setResult(await api.backtest(req));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setResult(null);
    } finally {
      setRunning(false);
    }
  };

  const openTrade = async (t: Trade) => {
    setSelected(t);
    const d = new Date((t.t_in + 19800) * 1000).toISOString().slice(0, 10);
    try {
      setDayCandles(await api.candles(SPOT[underlying], '5', d, d));
    } catch {
      setDayCandles([]);
    }
  };

  const fetchPremiums = async () => {
    if (!result) return;
    try {
      const r = await api.fetchPremiums(result.missing_premiums.slice(0, 400));
      setPremiumMsg(`Download job #${r.job} started for ${Math.min(400, result.missing_premiums.length)} contracts. ` +
        'Check the Data panel, then run the backtest again.');
    } catch (e) {
      setPremiumMsg(e instanceof ApiError && e.status === 401 ? 'Connect Fyers first (Data panel).' : (e as Error).message);
    }
  };

  const dayTrades = useMemo(() => {
    if (!selected || !result) return [];
    const day = (t: Trade) => new Date((t.t_in + 19800) * 1000).toISOString().slice(0, 10);
    return result.trades.filter(t => day(t) === day(selected));
  }, [selected, result]);

  if (!isOpen) return null;
  const S = result?.summary;
  const money = ins.kind !== 'index';
  const fmt = (v?: number | null) => (money ? inr(v) : v === undefined || v === null ? '–' : `${v.toFixed(1)} pts`);
  const tone = (v?: number | null) => (v === undefined || v === null ? undefined : v > 0 ? 'pos' : v < 0 ? 'neg' : undefined);

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex">
      <div className="m-4 flex-1 flex flex-col bg-[#131722] border border-[#2a2e39] rounded-lg overflow-hidden">
        <div className="flex items-center justify-between px-4 py-2 border-b border-[#2a2e39]">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <FlaskConical className="w-4 h-4 text-[#2962ff]" /> Backtest
            <span className="text-xs font-normal text-[#787b86]">paper only · nothing is sent to the broker</span>
          </div>
          <button onClick={onClose} className="p-1 rounded hover:bg-[#2a2e39]" title="Close">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 flex overflow-hidden">
          {/* ---------------- configuration */}
          <div className="w-[340px] shrink-0 border-r border-[#2a2e39] overflow-y-auto p-3 text-xs">
            <Section title="Strategy">
              <select className={inputCls} value={key} onChange={e => pick(strategies.find(s => s.key === e.target.value)!)}>
                {strategies.map(s => (
                  <option key={s.key} value={s.key}>
                    {s.name}
                  </option>
                ))}
              </select>
              {strat && <p className="mt-2 text-[11px] leading-snug text-[#787b86]">{strat.description}</p>}
              {strat && (
                <div className="mt-3">
                  <ParamForm strategy={strat} values={params} onChange={setParams} />
                </div>
              )}
              {key === 'custom_script' && (
                <div className="mt-3">
                  <Field label="Script (runs in your browser)">
                    <textarea
                      className={`${inputCls} font-mono h-40`}
                      spellCheck={false}
                      value={script}
                      onChange={e => setScript(e.target.value)}
                    />
                  </Field>
                </div>
              )}
            </Section>

            <Section title="Market and period">
              <div className="grid grid-cols-2 gap-2">
                <Field label="Underlying">
                  <select className={inputCls} value={underlying} onChange={e => setUnderlying(e.target.value as 'NIFTY')}>
                    <option value="NIFTY">NIFTY 50</option>
                    <option value="BANKNIFTY">NIFTY BANK</option>
                  </select>
                </Field>
                <Field label="Timeframe" title="Strategies run on 5-minute bars">
                  <input className={inputCls} value="5 min" disabled />
                </Field>
                <Field label="From">
                  <input type="date" className={inputCls} value={start} onChange={e => setStart(e.target.value)} />
                </Field>
                <Field label="To">
                  <input type="date" className={inputCls} value={end} onChange={e => setEnd(e.target.value)} />
                </Field>
                <Field label="Max trades / day">
                  <input type="number" min={1} max={50} className={inputCls} value={maxPerDay} onChange={e => setMaxPerDay(Number(e.target.value))} />
                </Field>
                <Field label="Flat by (last bar held)" title="Open trades close at the close of this bar">
                  <input className={inputCls} value={flat} onChange={e => setFlat(e.target.value)} />
                </Field>
              </div>
            </Section>

            <Section title="Exit">
              <div className="grid grid-cols-2 gap-2">
                <Field label="Exit rule">
                  <select className={inputCls} value={exit.mode} onChange={e => setExit({ ...exit, mode: e.target.value as ExitCfg['mode'] })}>
                    <option value="strategy">Strategy default</option>
                    <option value="time">Stop + flat time only</option>
                    <option value="rr">Stop + target in R</option>
                    <option value="trail">Stop + ATR trail</option>
                  </select>
                </Field>
                {exit.mode === 'rr' && (
                  <Field label="Target (R)">
                    <input type="number" step={0.1} className={inputCls} value={exit.rr} onChange={e => setExit({ ...exit, rr: Number(e.target.value) })} />
                  </Field>
                )}
                {exit.mode === 'trail' && (
                  <Field label="Trail (x ATR)">
                    <input type="number" step={0.1} className={inputCls} value={exit.trail_atr} onChange={e => setExit({ ...exit, trail_atr: Number(e.target.value) })} />
                  </Field>
                )}
              </div>
            </Section>

            <Section title="Instrument">
              <div className="grid grid-cols-2 gap-2">
                <Field label="Trade">
                  <select className={inputCls} value={ins.kind} onChange={e => setIns({ ...ins, kind: e.target.value as InstrumentCfg['kind'] })}>
                    <option value="options">Options (buy CE / PE)</option>
                    <option value="futures">Futures</option>
                    <option value="index">Index points only</option>
                  </select>
                </Field>
                {ins.kind !== 'index' && (
                  <Field label="Lots">
                    <input type="number" min={1} className={inputCls} value={ins.lots} onChange={e => setIns({ ...ins, lots: Number(e.target.value) })} />
                  </Field>
                )}
                {ins.kind === 'options' && (
                  <>
                    <Field label="Strike">
                      <select className={inputCls} value={ins.strike_mode} onChange={e => setIns({ ...ins, strike_mode: e.target.value as InstrumentCfg['strike_mode'] })}>
                        <option value="atm">ATM</option>
                        <option value="itm">ITM by steps</option>
                        <option value="otm">OTM by steps</option>
                        <option value="premium">OTM by premium</option>
                      </select>
                    </Field>
                    {(ins.strike_mode === 'itm' || ins.strike_mode === 'otm') && (
                      <Field label="Steps (strikes away)">
                        <input type="number" min={0} className={inputCls} value={ins.strike_steps} onChange={e => setIns({ ...ins, strike_steps: Number(e.target.value) })} />
                      </Field>
                    )}
                    {ins.strike_mode === 'premium' && (
                      <Field label="Target premium ₹">
                        <input type="number" min={1} className={inputCls} value={ins.target_premium} onChange={e => setIns({ ...ins, target_premium: Number(e.target.value) })} />
                      </Field>
                    )}
                    <Field label="Expiry">
                      <select className={inputCls} value={ins.expiry} onChange={e => setIns({ ...ins, expiry: e.target.value as InstrumentCfg['expiry'] })}>
                        <option value="nearest">Nearest (not today's)</option>
                        <option value="nearest_incl_today">Nearest incl. expiry day</option>
                        <option value="next">Next weekly</option>
                      </select>
                    </Field>
                    <Field label="Premium source" title="auto uses real option bars when stored, else the model">
                      <select className={inputCls} value={ins.premium_source} onChange={e => setIns({ ...ins, premium_source: e.target.value as InstrumentCfg['premium_source'] })}>
                        <option value="auto">Real if stored, else model</option>
                        <option value="model">Model only</option>
                      </select>
                    </Field>
                    <Field label="Model IV" title="Implied volatility for Black-Scholes premiums">
                      <input type="number" step={0.01} className={inputCls} value={ins.iv} onChange={e => setIns({ ...ins, iv: Number(e.target.value) })} />
                    </Field>
                  </>
                )}
                {ins.kind !== 'index' && (
                  <Field label={ins.kind === 'options' ? 'Slippage ₹ / side' : 'Slippage pts / side'}>
                    <input type="number" step={0.1} min={0} className={inputCls} value={ins.slippage} onChange={e => setIns({ ...ins, slippage: Number(e.target.value) })} />
                  </Field>
                )}
              </div>
            </Section>

            <button
              onClick={runBacktest}
              disabled={running || !strat}
              className="w-full flex items-center justify-center gap-2 py-2 rounded bg-[#2962ff] hover:bg-[#1e53e5] disabled:opacity-50 text-white font-semibold"
            >
              {running ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
              {running ? 'Running…' : 'Run backtest'}
            </button>
          </div>

          {/* ---------------- results */}
          <div className="flex-1 overflow-y-auto p-4 text-xs">
            {error && (
              <div className="mb-3 flex items-start gap-2 rounded border border-[#f23645]/40 bg-[#f23645]/10 px-3 py-2 text-[#f7a1a9]">
                <AlertTriangle className="w-4 h-4 shrink-0" /> {error}
              </div>
            )}
            {!result && !error && (
              <div className="h-full flex items-center justify-center text-[#787b86]">
                Pick a strategy and an instrument, then run the backtest.
              </div>
            )}
            {result && S && (
              <>
                <div className="mb-3 text-[#787b86]">
                  {result.period.first} to {result.period.last} · {result.period.sessions} sessions ·{' '}
                  {strat?.name} on {underlying} {ins.kind}
                </div>
                {result.warnings.map(w => (
                  <div key={w} className="mb-2 flex items-start gap-2 rounded border border-[#f0b90b]/40 bg-[#f0b90b]/10 px-3 py-2 text-[#f5d36b]">
                    <AlertTriangle className="w-4 h-4 shrink-0" /> {w}
                  </div>
                ))}
                {result.missing_premiums.length > 0 && (
                  <div className="mb-3 flex items-center gap-3">
                    <button onClick={fetchPremiums} className="flex items-center gap-1.5 rounded border border-[#363a45] px-2.5 py-1 hover:bg-[#2a2e39]">
                      <Download className="w-3.5 h-3.5" /> Fetch real premiums from Fyers ({result.missing_premiums.length})
                    </button>
                    {premiumMsg && <span className="text-[#787b86]">{premiumMsg}</span>}
                  </div>
                )}
                {S.trades === 0 ? (
                  <div className="text-[#787b86]">No trades in this period.</div>
                ) : (
                  <>
                    <div className="grid grid-cols-4 xl:grid-cols-8 gap-2 mb-4">
                      <Kpi label="Trades" value={`${S.trades}`} title={`${S.longs} long · ${S.shorts} short · ${S.trading_days} days`} />
                      <Kpi label="Win %" value={`${S.win_pct}%`} />
                      <Kpi label="Avg R" value={`${(S.avg_R ?? 0) >= 0 ? '+' : ''}${S.avg_R}`} tone={tone(S.avg_R)} />
                      <Kpi label="Net" value={fmt(S.net)} tone={tone(S.net)} />
                      <Kpi label="Per trade" value={fmt(S.per_trade)} tone={tone(S.per_trade)} />
                      <Kpi label="Profit factor" value={`${S.profit_factor ?? '–'}`} />
                      <Kpi label="Max drawdown" value={fmt(S.max_drawdown)} tone="neg" />
                      <Kpi
                        label="First 70% / last 30%"
                        value={`${fmt(S.first70_per_trade)} / ${fmt(S.last30_per_trade)}`}
                        title="Per-trade result in the first 70% of trades vs the last 30%: a big gap means the edge is not stable"
                      />
                    </div>
                    <div className="mb-1 text-[11px] text-[#787b86]">
                      Equity ({S.unit}) · charges {money ? inr(S.charges) : '–'} · exits{' '}
                      {Object.entries(S.exits || {}).filter(([, n]) => n).map(([k, n]) => `${k} ${n}`).join(', ')}
                      {S.premium_sources && ` · premiums: ${S.premium_sources.real} real, ${S.premium_sources.model} model`}
                    </div>
                    <div className="mb-4 rounded border border-[#2a2e39] overflow-hidden">
                      <EquityChart points={S.equity || []} unit={S.unit || '₹'} />
                    </div>

                    <div className="mb-4 flex flex-wrap gap-1.5">
                      {Object.entries(S.monthly || {}).map(([m, v]) => (
                        <div key={m} className="rounded bg-[#1e222d] px-2 py-1">
                          <div className="text-[10px] text-[#787b86]">{m}</div>
                          <div className={`font-mono ${v >= 0 ? 'text-[#089981]' : 'text-[#f23645]'}`}>{fmt(v)}</div>
                        </div>
                      ))}
                    </div>

                    {selected && (
                      <div className="mb-4 rounded border border-[#2a2e39] overflow-hidden">
                        <div className="px-3 py-1.5 text-[11px] text-[#787b86] border-b border-[#2a2e39]">
                          {underlying} 5m on {istTime(selected.t_in).split(',')[0]} · {dayTrades.length} trade(s)
                        </div>
                        <TradeDayChart candles={dayCandles} trades={dayTrades} />
                      </div>
                    )}

                    <div className="rounded border border-[#2a2e39] overflow-hidden">
                      <table className="w-full text-[11px]">
                        <thead className="bg-[#1e222d] text-[#787b86]">
                          <tr>
                            {['In', 'Out', 'Side', 'Entry', 'Exit', 'Stop', 'R', 'Exit', 'Contract', 'Premium', 'Net', ''].map((h, i) => (
                              <th key={i} className="px-2 py-1.5 text-left font-normal">{h}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {result.trades.map((t, i) => (
                            <tr
                              key={i}
                              onClick={() => openTrade(t)}
                              className={`border-t border-[#2a2e39] cursor-pointer hover:bg-[#1e222d] ${selected === t ? 'bg-[#1e222d]' : ''}`}
                            >
                              <td className="px-2 py-1 font-mono">{istTime(t.t_in)}</td>
                              <td className="px-2 py-1 font-mono">{istTime(t.t_out).split(', ')[1]}</td>
                              <td className={`px-2 py-1 ${t.side > 0 ? 'text-[#089981]' : 'text-[#f23645]'}`}>{t.side > 0 ? 'Long' : 'Short'}</td>
                              <td className="px-2 py-1 font-mono">{t.entry.toFixed(1)}</td>
                              <td className="px-2 py-1 font-mono">{t.exit.toFixed(1)}</td>
                              <td className="px-2 py-1 font-mono">{t.stop.toFixed(1)}</td>
                              <td className={`px-2 py-1 font-mono ${t.R >= 0 ? 'text-[#089981]' : 'text-[#f23645]'}`}>{t.R >= 0 ? '+' : ''}{t.R.toFixed(2)}</td>
                              <td className="px-2 py-1">{t.reason}</td>
                              <td className="px-2 py-1 font-mono">{t.cp ? t.instrument.replace('NSE:', '') : t.instrument.replace('NSE:', '')}</td>
                              <td className="px-2 py-1 font-mono">
                                {t.prem_in !== undefined ? `${t.prem_in} → ${t.prem_out}` : '–'}
                                {t.premium_source === 'model' && <span className="ml-1 text-[#787b86]" title="Black-Scholes model premium">(m)</span>}
                              </td>
                              <td className={`px-2 py-1 font-mono ${t.net >= 0 ? 'text-[#089981]' : 'text-[#f23645]'}`}>{money ? inr(t.net) : `${t.pts.toFixed(1)}`}</td>
                              <td className="px-2 py-1 text-[#787b86]" title={t.tag}>{t.tag.slice(0, 22)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
