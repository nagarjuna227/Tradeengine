import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createChart, ColorType, IChartApi } from 'lightweight-charts';
import {
  X, Play, Loader2, AlertTriangle, Radar, CheckCircle2, XCircle, ExternalLink, LineChart, Timer,
} from 'lucide-react';
import {
  api,
  inr,
  RStats,
  ScreenerBacktest,
  ScreenerCard,
  ScreenerForward,
  ScreenerJob,
  ScreenerPlan,
  ScreenerScan,
} from '../../api/client';

export interface SwingPlanLines {
  symbol: string;
  entry: number;
  stop: number;
  target: number | null;
}

type Tab = 'scan' | 'backtest' | 'forward' | 'rules';

const num = (v: number | null | undefined, d = 2) =>
  v === null || v === undefined || Number.isNaN(v)
    ? '–'
    : v.toLocaleString('en-IN', { maximumFractionDigits: d, minimumFractionDigits: d });
const r = (v: number | null | undefined) => (v === null || v === undefined ? '–' : `${v >= 0 ? '+' : ''}${v.toFixed(2)}R`);
const pct = (v: number | null | undefined, d = 1) => (v === null || v === undefined ? '–' : `${v.toFixed(d)}%`);
const tone = (v: number | null | undefined) =>
  v === null || v === undefined ? 'text-[#d1d4dc]' : v > 0 ? 'text-[#089981]' : v < 0 ? 'text-[#f23645]' : 'text-[#d1d4dc]';

const STATUS_CLS: Record<string, string> = {
  PASS: 'bg-[#089981]/15 text-[#089981] border-[#089981]/40',
  REVIEW: 'bg-amber-500/15 text-amber-400 border-amber-500/40',
  REJECT: 'bg-[#f23645]/15 text-[#f23645] border-[#f23645]/40',
};
const VERDICT_CLS: Record<string, string> = {
  positive: 'border-[#089981]/50 bg-[#089981]/10 text-[#089981]',
  negative: 'border-[#f23645]/50 bg-[#f23645]/10 text-[#f23645]',
  mixed: 'border-amber-500/50 bg-amber-500/10 text-amber-400',
  insufficient: 'border-amber-500/50 bg-amber-500/10 text-amber-400',
};
const VERDICT_WORD: Record<string, string> = {
  positive: 'Positive: evidence, not proof. Forward test it first.',
  negative: 'Negative: do not trade it as written.',
  mixed: 'Mixed: do not trade it as written.',
  insufficient: 'Not enough trades to judge.',
};

const Badge: React.FC<{ s: string }> = ({ s }) => (
  <span className={`px-1.5 py-0.5 rounded border text-[10px] font-bold ${STATUS_CLS[s] || 'border-[#363a45]'}`}>{s}</span>
);

const Kpi: React.FC<{ label: string; value: string; cls?: string; title?: string }> = ({ label, value, cls, title }) => (
  <div className="bg-[#1e222d] rounded px-3 py-2" title={title}>
    <div className="text-[10px] uppercase tracking-wide text-[#787b86]">{label}</div>
    <div className={`font-mono text-sm font-bold ${cls || 'text-white'}`}>{value}</div>
  </div>
);

// ------------------------------------------------------------------ equity curve vs Nifty 500
const CurveChart: React.FC<{ strategy: [string, number][]; bench: [string, number][]; start: number }> = ({
  strategy, bench, start,
}) => {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    const chart: IChartApi = createChart(ref.current, {
      height: 240,
      width: ref.current.clientWidth,
      layout: { background: { type: ColorType.Solid, color: '#131722' }, textColor: '#787b86' },
      grid: { vertLines: { color: '#1e222d' }, horzLines: { color: '#1e222d' } },
      rightPriceScale: { borderColor: '#2a2e39' },
      timeScale: { borderColor: '#2a2e39' },
    });
    const fmt = { type: 'custom' as const, formatter: (v: number) => `₹${Math.round(v).toLocaleString('en-IN')}` };
    const s = chart.addLineSeries({ color: '#2962ff', lineWidth: 2, title: 'Strategy', priceFormat: fmt });
    s.setData(strategy.map(([t, v]) => ({ time: t, value: v })));
    if (bench.length) {
      const k = start / bench[0][1];
      const b = chart.addLineSeries({ color: '#787b86', lineWidth: 1, title: 'Nifty 500', priceFormat: fmt });
      b.setData(bench.map(([t, v]) => ({ time: t, value: v * k })));
    }
    chart.timeScale().fitContent();
    const ro = new ResizeObserver(() => ref.current && chart.applyOptions({ width: ref.current.clientWidth }));
    ro.observe(ref.current);
    return () => {
      ro.disconnect();
      chart.remove();
    };
  }, [strategy, bench, start]);
  return <div ref={ref} className="w-full" />;
};

// ------------------------------------------------------------------ tabs
const ScanTab: React.FC<{
  scan: ScreenerScan | null;
  card: ScreenerCard;
  onOpenChart: (p: SwingPlanLines) => void;
}> = ({ scan, card, onOpenChart }) => {
  const [open, setOpen] = useState<string | null>(null);
  if (!scan) return <Empty text="No scan yet. Run the screener to download the data and screen today's bars." />;
  const reg = scan.regime || ({} as ScreenerScan['regime']);
  const regCls = reg.state === 'bullish' ? 'text-[#089981]' : reg.state === 'bearish' ? 'text-[#f23645]' : 'text-amber-400';
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xs">
        <span className="text-[#787b86]">Last bar {scan.asof} · scanned {scan.generated?.replace('T', ' ')}</span>
        <span>
          Market: <b className={regCls}>{reg.label}</b>
          {reg.gate ? <span className="text-[#787b86]"> (gate on, risk ×{reg.risk_multiplier})</span> : <span className="text-[#787b86]"> (context only)</span>}
        </span>
      </div>
      {reg.facts?.length > 0 && <div className="text-[11px] text-[#787b86]">{reg.facts.join(' · ')}</div>}

      {/* funnel */}
      <div className="bg-[#1e222d] rounded p-3">
        <div className="text-[11px] font-semibold mb-2">The funnel</div>
        {scan.layers.map(l => (
          <div key={l.key} className="flex items-baseline gap-3 text-xs py-0.5">
            <span className="font-mono w-12 text-right text-white font-bold">{l.count}</span>
            <span className="w-72">{l.label}</span>
            {l.rejects.length > 0 && (
              <span className="text-[#787b86] truncate" title={l.rejects.map(([w, n]) => `${w} ${n}`).join(', ')}>
                out: {l.rejects.slice(0, 4).map(([w, n]) => `${w} ${n}`).join(', ')}
              </span>
            )}
          </div>
        ))}
      </div>

      {/* trade plans */}
      <div>
        <div className="text-[11px] font-semibold mb-2">
          Trade plans <span className="text-[#787b86] font-normal">· click a row for the checks and news</span>
        </div>
        {scan.plans.length === 0 ? (
          <div className="text-xs text-[#787b86] bg-[#1e222d] rounded p-3">
            No stock triggered every entry rule on the last bar. Zero trades is a normal result.
          </div>
        ) : (
          <div className="overflow-x-auto">
          <table className="w-full text-xs min-w-[760px]">
            <thead className="text-[10px] uppercase text-[#787b86]">
              <tr className="border-b border-[#2a2e39]">
                {['', 'Symbol', 'Sector', 'Signal', 'Entry', 'Stop', 'Stop %', 'Qty', 'Position', 'Risk', 'Limited by', ''].map((h, i) => (
                  <th key={i} className={`py-1.5 px-1 ${i >= 4 && i <= 9 ? 'text-right' : 'text-left'}`}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {scan.plans.map(p => (
                <PlanRow key={p.symbol} p={p} open={open === p.symbol} onToggle={() => setOpen(open === p.symbol ? null : p.symbol)} onOpenChart={onOpenChart} />
              ))}
            </tbody>
          </table>
          </div>
        )}
      </div>

      {/* near misses */}
      {scan.near_misses.length > 0 && (
        <div>
          <div className="text-[11px] font-semibold mb-1">
            Near misses <span className="text-[#787b86] font-normal">· passed the filters with all but one entry rule true</span>
          </div>
          <div className="text-[10px] text-[#787b86] mb-2">
            {card.rules.when.map((w, i) => (
              <span key={i} className="mr-3">
                {i + 1}. <code>{w}</code>
              </span>
            ))}
          </div>
          <div className="grid grid-cols-2 xl:grid-cols-3 gap-1">
            {scan.near_misses.map(w => (
              <button
                key={w.symbol}
                onClick={() => onOpenChart({ symbol: w.symbol, entry: NaN, stop: NaN, target: null })}
                className="flex items-center gap-2 text-xs bg-[#1e222d] hover:bg-[#2a2e39] rounded px-2 py-1 text-left"
                title={`${w.name} · ${w.sector} · RS ${w.rs_rank}. Open the chart`}
              >
                <span className="font-semibold w-24 truncate">{w.symbol}</span>
                <span className="flex gap-0.5">
                  {w.flags.map((f, i) =>
                    f ? <CheckCircle2 key={i} className="w-3 h-3 text-[#089981]" /> : <XCircle key={i} className="w-3 h-3 text-[#f23645]" />
                  )}
                </span>
                <span className="ml-auto font-mono text-[#787b86]">RS {w.rs_rank}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      {scan.warnings.length > 0 && <div className="text-[10px] text-[#787b86]">{scan.warnings.join(' · ')}</div>}
      <div className="text-[10px] text-[#787b86]">
        Matching the rules is not a buy signal. Check each chart and the broker's live price yourself; the decision is yours.
      </div>
    </div>
  );
};

const PlanRow: React.FC<{ p: ScreenerPlan; open: boolean; onToggle: () => void; onOpenChart: (p: SwingPlanLines) => void }> = ({
  p, open, onToggle, onOpenChart,
}) => {
  const stopPct = ((p.entry - p.stop) / p.entry) * 100;
  return (
    <>
      <tr className="border-b border-[#2a2e39] hover:bg-[#1e222d] cursor-pointer" onClick={onToggle}>
        <td className="py-1.5 px-1"><Badge s={p.status} /></td>
        <td className="px-1 font-semibold text-white" title={p.name}>{p.symbol}</td>
        <td className="px-1 text-[#b2b5be] truncate max-w-[140px]">{p.sector}</td>
        <td className="px-1 text-[#787b86]">{p.state === 'new' ? 'new' : `live · ${p.signal_bar}`}</td>
        <td className="px-1 text-right font-mono">{num(p.entry)}</td>
        <td className="px-1 text-right font-mono text-[#f23645]">{num(p.stop)}</td>
        <td className="px-1 text-right font-mono">{stopPct.toFixed(1)}</td>
        <td className="px-1 text-right font-mono">{p.sizing?.qty ?? '–'}</td>
        <td className="px-1 text-right font-mono">{inr(p.sizing?.position_value)}</td>
        <td className="px-1 text-right font-mono">{inr(p.sizing?.risk_rupees)}</td>
        <td className="px-1 text-[#787b86]">{p.sizing?.limited_by}</td>
        <td className="px-1">
          <button
            onClick={e => {
              e.stopPropagation();
              onOpenChart({ symbol: p.symbol, entry: p.entry, stop: p.stop, target: p.target });
            }}
            className="flex items-center gap-1 text-[#2962ff] hover:text-white"
            title="Open the daily chart with entry and stop"
          >
            <LineChart className="w-3.5 h-3.5" /> Chart
          </button>
        </td>
      </tr>
      {open && (
        <tr className="border-b border-[#2a2e39] bg-[#1e222d]/60">
          <td colSpan={12} className="p-3">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1">
                {p.checks.map(c => (
                  <div key={c.check} className="flex gap-2 text-[11px]">
                    <Badge s={c.status} />
                    <span className="w-24 shrink-0 text-[#b2b5be]">{c.check}</span>
                    <span className="text-[#d1d4dc]">{c.detail}</span>
                  </div>
                ))}
              </div>
              <div className="space-y-1 text-[11px]">
                <div className="text-[#787b86] uppercase text-[10px]">NSE filings (30 days)</div>
                {p.news?.filings.length ? (
                  p.news.filings.map((f, i) => (
                    <a key={i} href={f.link} target="_blank" rel="noreferrer" className={`flex gap-1 hover:underline ${f.important ? 'text-amber-400' : 'text-[#b2b5be]'}`}>
                      <span className="text-[#787b86] shrink-0">{f.time}</span> {f.subject}
                      {f.tags.length > 0 && <span className="text-[#787b86]">[{f.tags.join(', ')}]</span>}
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>
                  ))
                ) : (
                  <div className="text-[#787b86]">none</div>
                )}
                <div className="text-[#787b86] uppercase text-[10px] pt-1">Headlines (14 days)</div>
                {p.news?.headlines.length ? (
                  p.news.headlines.map((h, i) => (
                    <a key={i} href={h.link} target="_blank" rel="noreferrer" className="block text-[#b2b5be] hover:underline truncate">
                      {h.title} <span className="text-[#787b86]">({h.publisher})</span>
                    </a>
                  ))
                ) : (
                  <div className="text-[#787b86]">none</div>
                )}
                <div className="text-[10px] text-[#787b86] pt-1">Headlines are leads, not facts. Read the filing before acting.</div>
              </div>
            </div>
          </td>
        </tr>
      )}
    </>
  );
};

const STAT_COLS: [string, (s: RStats) => React.ReactNode, boolean?][] = [
  ['Trades', s => s.n, true],
  ['Win %', s => pct(s.win_rate), true],
  ['Avg win', s => r(s.avg_win_r), true],
  ['Avg loss', s => r(s.avg_loss_r), true],
  ['Per trade (net)', s => <span className={tone(s.expectancy_r)}>{r(s.expectancy_r)}</span>, true],
  ['Profit factor', s => num(s.profit_factor), true],
  ['Max DD', s => (s.max_dd_r === undefined ? '–' : `${s.max_dd_r.toFixed(1)}R`), true],
];

const StatsTable: React.FC<{ rows: [string, RStats | undefined, string?][] }> = ({ rows }) => (
  <table className="w-full text-xs">
    <thead className="text-[10px] uppercase text-[#787b86]">
      <tr className="border-b border-[#2a2e39]">
        <th className="text-left py-1.5 px-1">Group</th>
        {STAT_COLS.map(([h]) => (
          <th key={h} className="text-right px-1">{h}</th>
        ))}
      </tr>
    </thead>
    <tbody>
      {rows.map(([label, s, note]) => (
        <tr key={label} className="border-b border-[#2a2e39]/60">
          <td className="py-1 px-1">
            {label} {note && <span className="text-[#787b86]">{note}</span>}
          </td>
          {STAT_COLS.map(([h, f]) => (
            <td key={h} className="text-right px-1 font-mono">{s && s.n ? f(s) : h === 'Trades' ? 0 : '–'}</td>
          ))}
        </tr>
      ))}
    </tbody>
  </table>
);

const BacktestTab: React.FC<{ bt: ScreenerBacktest | null }> = ({ bt }) => {
  if (!bt) return <Empty text="No backtest yet. Run the screener with the backtest step." />;
  const w = bt.with_funnel;
  const s = bt.setup_only;
  const pf = bt.portfolio_funnel;
  const v = bt.verdict;
  return (
    <div className="space-y-4">
      <div className="text-[11px] text-[#787b86]">
        {bt.window[0]} to {bt.window[1]} · {bt.sessions} sessions · {bt.stocks} stocks · filters: {bt.filters_on.join(', ')} · after
        Indian charges and slippage · 1R = the risk from entry to stop
      </div>
      <div className={`border rounded p-3 text-xs ${VERDICT_CLS[v.tone] || 'border-[#363a45]'}`}>
        <div className="font-bold mb-1">{VERDICT_WORD[v.tone] || v.tone}</div>
        <ul className="list-disc ml-4 space-y-0.5 text-[#d1d4dc]">
          {v.lines.map((l, i) => (
            <li key={i}>{l}</li>
          ))}
        </ul>
      </div>
      <StatsTable
        rows={[
          ['Rules alone', s.all],
          ['Rules + filters', w.all],
          ['  in-sample', w.in_sample, `(before ${bt.oos_from})`],
          ['  out-of-sample', w.out_of_sample, `(from ${bt.oos_from}, unseen)`],
          ['Rules alone, bullish', s.by_regime.bullish],
          ['Rules alone, neutral', s.by_regime.neutral],
          ['Rules alone, bearish', s.by_regime.bearish],
          ...Object.entries(w.by_year).map(([y, st]) => [`Rules + filters, ${y}`, st] as [string, RStats]),
        ]}
      />
      <div>
        <div className="text-[11px] font-semibold mb-2">Portfolio with your limits vs holding the Nifty 500</div>
        <div className="grid grid-cols-3 lg:grid-cols-6 gap-2 mb-2">
          <Kpi label="₹ start → end" value={`${inr(pf.start_capital)} → ${inr(pf.final_equity)}`} />
          <Kpi label="CAGR" value={pct(pf.cagr_pct)} cls={tone(pf.cagr_pct - bt.benchmark.cagr_pct)} />
          <Kpi label="Nifty 500 CAGR" value={pct(bt.benchmark.cagr_pct)} />
          <Kpi label="Max drawdown" value={pct(pf.max_drawdown_pct)} cls="text-[#f23645]" />
          <Kpi label="Nifty 500 max DD" value={pct(bt.benchmark.max_drawdown_pct)} />
          <Kpi label="Trades / in market" value={`${pf.trades} / ${pf.time_in_market_pct.toFixed(0)}%`} />
        </div>
        <CurveChart strategy={pf.curve} bench={bt.benchmark.curve} start={pf.start_capital} />
        <div className="text-[10px] text-[#787b86] mt-1">Blue: the strategy. Grey: the Nifty 500 price index (no dividends), rebased to the same start.</div>
      </div>
      <div className="text-[10px] text-[#787b86]">
        Limits: survivorship bias (today's index list used for the past), free Yahoo daily data, taxes not included, and inside a bar the
        stop is assumed to come before the target.
      </div>
    </div>
  );
};

const ForwardTab: React.FC<{ fwd: ScreenerForward | null; name: string; onStarted: () => void }> = ({ fwd, name, onStarted }) => {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const start = async () => {
    setBusy(true);
    setErr(null);
    try {
      await api.screener.forwardStart(name);
      onStarted();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  if (!fwd)
    return (
      <div className="space-y-3 text-xs">
        <div className="text-[#b2b5be]">
          A forward test freezes the rules now and paper-trades every signal on bars that close afterwards, with the same simulator as
          the backtest. Editing the strategy later does not change it.
        </div>
        <button onClick={start} disabled={busy} className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#2962ff] text-white disabled:opacity-50">
          {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Timer className="w-3.5 h-3.5" />} Start forward test
        </button>
        {err && <div className="text-[#f23645]">{err}</div>}
      </div>
    );
  const st = fwd.status;
  const wf = st?.with_filters;
  const ref = st?.backtest_ref;
  return (
    <div className="space-y-4 text-xs">
      <div className="text-[#b2b5be]">
        Started {fwd.meta.start} with rules version <code>{fwd.meta.hash}</code> frozen. Updated by every scan.
        {st?.card_changed && <span className="text-amber-400"> The strategy has been edited since; this test still runs the frozen rules.</span>}
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-2">
        <Kpi label="Sessions" value={String(st?.sessions ?? 0)} />
        <Kpi label="Closed trades" value={String(wf?.n ?? 0)} />
        <Kpi label="Open trades" value={String(st?.open_trades ?? 0)} />
        <Kpi label="Per trade (net)" value={wf?.n ? r(wf.expectancy_r) : '–'} cls={tone(wf?.expectancy_r)} />
        <Kpi label="Backtest per trade" value={ref ? r(ref.all.expectancy_r) : '–'} title="The latest backtest of the same rules version" />
      </div>
      {(wf?.n ?? 0) < 30 && <div className="text-amber-400">Fewer than 30 closed trades: too early to judge. Keep it running.</div>}
      {st?.note && <div className="text-[#787b86]">{st.note}</div>}
      {st && st.trades.length > 0 && (
        <table className="w-full">
          <thead className="text-[10px] uppercase text-[#787b86]">
            <tr className="border-b border-[#2a2e39]">
              {['Symbol', 'Entry date', 'Entry', 'Stop', 'Exit date', 'Exit', 'Why', 'R (net)'].map(h => (
                <th key={h} className="text-left py-1 px-1">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {st.trades.map((t, i) => (
              <tr key={i} className="border-b border-[#2a2e39]/60">
                <td className="py-1 px-1 font-semibold">{t.symbol}{!t.in_funnel && <span className="text-[#787b86]"> (filtered)</span>}</td>
                <td className="px-1">{t.entry_date}</td>
                <td className="px-1 font-mono">{num(t.entry)}</td>
                <td className="px-1 font-mono">{num(t.stop0)}</td>
                <td className="px-1">{t.open ? 'open' : t.exit_date}</td>
                <td className="px-1 font-mono">{num(t.exit)}</td>
                <td className="px-1 text-[#787b86]">{t.exit_reason}</td>
                <td className={`px-1 font-mono ${tone(t.r_net)}`}>{r(t.r_net)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
};

const Empty: React.FC<{ text: string }> = ({ text }) => <div className="text-xs text-[#787b86] bg-[#1e222d] rounded p-4">{text}</div>;

// ------------------------------------------------------------------ the workspace
export const SwingScreener: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  onOpenChart: (p: SwingPlanLines) => void;
}> = ({ isOpen, onClose, onOpenChart }) => {
  const [cards, setCards] = useState<ScreenerCard[]>([]);
  const [name, setName] = useState<string>('swing_rsi_pullback');
  const [tab, setTab] = useState<Tab>('scan');
  const [scan, setScan] = useState<ScreenerScan | null>(null);
  const [bt, setBt] = useState<ScreenerBacktest | null>(null);
  const [fwd, setFwd] = useState<ScreenerForward | null>(null);
  const [text, setText] = useState<string>('');
  const [job, setJob] = useState<ScreenerJob | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [news, setNews] = useState(true);
  const logRef = useRef<HTMLPreElement>(null);

  const card = cards.find(c => c.name === name) || null;

  const loadCards = useCallback(() => {
    api.screener
      .cards()
      .then(cs => {
        setCards(cs);
        setErr(null);
        setName(n => (cs.some(c => c.name === n) ? n : cs[0]?.name || n));
      })
      .catch(e => setErr(e instanceof Error ? e.message : String(e)));
  }, []);

  const loadResults = useCallback((n: string) => {
    setLoading(true);
    Promise.all([api.screener.scan(n), api.screener.backtest(n), api.screener.forward(n), api.screener.text(n)])
      .then(([s, b, f, t]) => {
        setScan(s);
        setBt(b);
        setFwd(f);
        setText(t.text);
        setErr(null);
      })
      .catch(e => setErr(e instanceof Error ? e.message : String(e)))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (isOpen) loadCards();
  }, [isOpen, loadCards]);

  useEffect(() => {
    if (!isOpen || !name) return;
    loadResults(name);
    // pick up a run that is still going for this strategy
    api.screener.jobs(name).then(js => setJob(js[0] || null)).catch(() => setJob(null));
  }, [isOpen, name, loadResults]);

  // follow a running job
  useEffect(() => {
    if (!job || job.status !== 'running') return;
    const t = window.setTimeout(async () => {
      try {
        const j = await api.screener.job(job.id);
        setJob(j);
        if (j.status !== 'running') {
          loadCards();
          loadResults(j.strategy);
        }
      } catch {
        /* backend restarted: stop following */
        setJob(null);
      }
    }, 1500);
    return () => window.clearTimeout(t);
  }, [job, loadCards, loadResults]);

  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [job?.log.length]);

  const run = async (steps: string[]) => {
    setErr(null);
    try {
      setJob(await api.screener.run(name, steps, news));
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };

  if (!isOpen) return null;
  const running = job?.status === 'running';

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex">
      <div className="m-auto w-[96vw] h-[92vh] bg-[#131722] border border-[#2a2e39] rounded-lg flex flex-col overflow-hidden text-[#d1d4dc]">
        {/* header */}
        <div className="flex items-center gap-3 px-4 py-2.5 border-b border-[#2a2e39]">
          <Radar className="w-4 h-4 text-[#089981]" />
          <span className="font-semibold text-sm">Swing Screener</span>
          <span className="text-[11px] text-[#787b86]">NSE daily charts · scan, backtest and forward test your strategy cards · never places an order</span>
          <button onClick={onClose} className="ml-auto p-1 rounded hover:bg-[#2a2e39]" title="Close">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 flex overflow-hidden">
          {/* strategies + run */}
          <div className="w-72 border-r border-[#2a2e39] flex flex-col overflow-hidden">
            <div className="p-3 space-y-1 overflow-y-auto flex-1">
              <div className="text-[10px] uppercase tracking-wide text-[#787b86] mb-1">Strategies</div>
              {cards.map(c => (
                <button
                  key={c.name}
                  onClick={() => setName(c.name)}
                  className={`w-full text-left rounded px-2 py-1.5 border ${
                    c.name === name ? 'border-[#2962ff] bg-[#2962ff]/10' : 'border-transparent hover:bg-[#1e222d]'
                  }`}
                >
                  <div className="text-xs font-semibold truncate">{c.title}</div>
                  <div className="text-[10px] text-[#787b86] flex gap-2">
                    <span>{c.name}</span>
                    {c.verdict && (
                      <span className={(VERDICT_CLS[c.verdict.tone] || '').split(' ').pop()}>{c.verdict.tone}</span>
                    )}
                    {c.forward_since && <span className="text-[#2962ff]">forward</span>}
                  </div>
                </button>
              ))}
              {cards.length === 0 && !err && <div className="text-xs text-[#787b86]">Loading…</div>}
            </div>
            <div className="border-t border-[#2a2e39] p-3 space-y-2">
              {card && (
                <div className="text-[10px] text-[#787b86]">
                  {card.universe} · {card.timeframe} · ₹{Number(card.capital.capital).toLocaleString('en-IN')} capital ·{' '}
                  {card.capital.risk_per_trade_pct}% risk a trade
                  <br />
                  Last scan {card.last_scan || '–'} · backtest {card.last_backtest?.slice(-13) || '–'}
                </div>
              )}
              <button
                onClick={() => run(['data', 'backtest', 'scan'])}
                disabled={running || !card}
                className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 rounded bg-[#2962ff] text-white text-xs disabled:opacity-50"
                title="Download the latest daily bars, backtest the card and screen today (about 2 minutes)"
              >
                {running ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                Update data, backtest and scan
              </button>
              <div className="flex gap-2">
                <button
                  onClick={() => run(['data', 'scan'])}
                  disabled={running || !card}
                  className="flex-1 px-2 py-1 rounded border border-[#363a45] text-xs hover:bg-[#2a2e39] disabled:opacity-50"
                  title="Download the latest bars and screen today (also updates the forward test)"
                >
                  Data + scan
                </button>
                <button
                  onClick={() => run(['backtest'])}
                  disabled={running || !card}
                  className="flex-1 px-2 py-1 rounded border border-[#363a45] text-xs hover:bg-[#2a2e39] disabled:opacity-50"
                >
                  Backtest
                </button>
              </div>
              <label className="flex items-center gap-1.5 text-[10px] text-[#787b86]">
                <input type="checkbox" checked={news} onChange={e => setNews(e.target.checked)} /> check NSE filings and headlines in the scan
              </label>
              {job && (
                <div className="text-[10px]">
                  <div className={job.status === 'failed' ? 'text-[#f23645]' : job.status === 'done' ? 'text-[#089981]' : 'text-amber-400'}>
                    Job {job.id}: {job.status === 'running' ? `running ${job.step}…` : job.status}
                    {job.error && ` · ${job.error}`}
                  </div>
                  <pre ref={logRef} className="mt-1 max-h-32 overflow-y-auto bg-[#0e1117] rounded p-1.5 text-[9px] leading-tight whitespace-pre-wrap text-[#787b86]">
                    {job.log.slice(-60).join('\n')}
                  </pre>
                </div>
              )}
            </div>
          </div>

          {/* results */}
          <div className="flex-1 flex flex-col overflow-hidden">
            <div className="flex items-center gap-1 px-4 pt-2 border-b border-[#2a2e39]">
              {(['scan', 'backtest', 'forward', 'rules'] as Tab[]).map(t => (
                <button
                  key={t}
                  onClick={() => setTab(t)}
                  className={`px-3 py-1.5 text-xs border-b-2 -mb-px ${
                    tab === t ? 'border-[#2962ff] text-white' : 'border-transparent text-[#787b86] hover:text-[#d1d4dc]'
                  }`}
                >
                  {{ scan: 'Screener', backtest: 'Backtest', forward: 'Forward test', rules: 'Strategy' }[t]}
                </button>
              ))}
              {loading && <Loader2 className="w-3.5 h-3.5 animate-spin text-[#787b86] ml-2" />}
            </div>
            <div className="flex-1 overflow-y-auto p-4">
              {err && (
                <div className="flex items-center gap-2 text-xs text-[#f23645] mb-3">
                  <AlertTriangle className="w-4 h-4" /> {err}
                </div>
              )}
              {card && tab === 'scan' && <ScanTab scan={scan} card={card} onOpenChart={p => { onOpenChart(p); onClose(); }} />}
              {card && tab === 'backtest' && <BacktestTab bt={bt} />}
              {card && tab === 'forward' && <ForwardTab fwd={fwd} name={name} onStarted={() => { loadCards(); loadResults(name); }} />}
              {card && tab === 'rules' && (
                <pre className="text-xs whitespace-pre-wrap font-mono text-[#d1d4dc] bg-[#1e222d] rounded p-3">{text}</pre>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
