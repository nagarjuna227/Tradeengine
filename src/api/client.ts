// Typed client for the TradeEngine backend (backend/app). In dev, Vite proxies /api to it.

export interface FyersStatus {
  configured: boolean;
  logged_in: boolean;
  name: string | null;
}

export interface SeriesCoverage {
  symbol: string;
  res: string;
  bars: number;
  first: string;
  last: string;
}

export interface Job {
  id: number;
  kind: string;
  detail: string;
  status: 'running' | 'done' | 'failed';
  message: string | null;
  created: string;
  finished: string | null;
}

export interface Coverage {
  series: SeriesCoverage[];
  expiries: Record<string, string[]>;
  jobs: Job[];
}

export interface JsonSchemaProp {
  type?: string;
  title?: string;
  description?: string;
  default?: unknown;
  enum?: string[];
  minimum?: number;
  maximum?: number;
  exclusiveMinimum?: number;
  pattern?: string;
  allOf?: { $ref?: string; enum?: string[] }[];
  items?: unknown;
}

export interface StrategyInfo {
  key: string;
  name: string;
  description: string;
  params_schema: { properties: Record<string, JsonSchemaProp>; $defs?: Record<string, { enum?: string[] }> };
  defaults: { max_trades_per_day?: number; instrument?: Partial<InstrumentCfg> };
}

export interface InstrumentCfg {
  kind: 'index' | 'futures' | 'options';
  lots: number;
  strike_mode: 'atm' | 'itm' | 'otm' | 'premium';
  strike_steps: number;
  target_premium: number;
  expiry: 'nearest' | 'nearest_incl_today' | 'next';
  premium_source: 'auto' | 'model';
  iv: number;
  slippage: number;
}

export interface ExitCfg {
  mode: 'strategy' | 'time' | 'rr' | 'trail';
  rr: number;
  trail_atr: number;
}

export interface BacktestRequest {
  underlying: 'NIFTY' | 'BANKNIFTY';
  start: string | null;
  end: string | null;
  strategy: string;
  params: Record<string, unknown>;
  max_trades_per_day: number;
  flat_time: string;
  exit: ExitCfg;
  instrument: InstrumentCfg;
}

export interface Trade {
  side: number;
  mode: string;
  tag: string;
  entry: number;
  exit: number;
  stop: number;
  target: number | null;
  risk: number;
  R: number;
  pts: number;
  reason: 'target' | 'stop' | 'trail' | 'time';
  t_in: number;
  t_out: number;
  instrument: string;
  strike?: number;
  cp?: 'CE' | 'PE';
  expiry?: string;
  dte?: number;
  prem_in?: number;
  prem_out?: number;
  premium_source?: 'real' | 'model';
  gross: number;
  charges: number;
  net: number;
}

export interface Summary {
  trades: number;
  unit?: string;
  trading_days?: number;
  win_pct?: number;
  win_pct_R?: number;
  avg_R?: number;
  total_R?: number;
  net?: number;
  per_trade?: number;
  gross?: number;
  charges?: number;
  profit_factor?: number | null;
  avg_win?: number;
  avg_loss?: number;
  max_drawdown?: number;
  first70_per_trade?: number | null;
  last30_per_trade?: number | null;
  longs?: number;
  shorts?: number;
  exits?: Record<string, number>;
  monthly?: Record<string, number>;
  equity?: { time: number; value: number }[];
  premium_sources?: Record<string, number>;
}

export interface BacktestResult {
  config: BacktestRequest;
  period: { first: string | null; last: string | null; sessions: number };
  summary: Summary;
  trades: Trade[];
  missing_premiums: [string, string][];
  warnings: string[];
}

export interface ApiCandle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface NseSymbolList {
  updated: string;
  count: number;
  note: string | null;
  symbols: { symbol: string; name: string; series: 'EQ' | 'BE' | 'BZ' }[];
}

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let r: Response;
  try {
    r = await fetch(`/api${path}`, {
      ...init,
      headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) },
    });
  } catch {
    throw new ApiError(0, 'Backend not reachable. Start it with: cd backend; uvicorn app.main:app --port 8000');
  }
  const text = await r.text();
  let body: any = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    /* non-JSON error page */
  }
  if (!r.ok) {
    const d = body?.detail;
    const msg = typeof d === 'string' ? d : Array.isArray(d) ? d.map((x: any) => x.msg).join('; ') : `HTTP ${r.status}`;
    throw new ApiError(r.status, r.status >= 500 && !body ? 'Backend not reachable (is it running on port 8000?)' : msg);
  }
  return body as T;
}

// ------------------------------------------------------------------ swing screener
export interface ScreenerRules {
  when: string[];
  order: string | null;
  price: string | null;
  valid_bars: number | null;
  stop: string | null;
  target: string | null;
  exit_when: string | null;
  breakeven_at_r: number | null;
  time_bars: number | null;
  gate: string | null;
  score: string | null;
}

export interface Verdict {
  tone: 'positive' | 'negative' | 'mixed' | 'insufficient' | string;
  lines: string[];
}

export interface ScreenerCard {
  name: string;
  title: string;
  description: string;
  universe: string;
  timeframe: string;
  capital: Record<string, number | string>;
  rules: ScreenerRules;
  last_scan: string | null;
  last_backtest: string | null;
  verdict: Verdict | null;
  forward_since: string | null;
}

export interface ScreenerCheck {
  check: string;
  status: 'PASS' | 'REVIEW' | 'REJECT';
  detail: string;
}

export interface ScreenerPlan {
  symbol: string;
  name: string;
  sector: string;
  cap: string;
  status: 'PASS' | 'REVIEW' | 'REJECT';
  state: string;
  checks: ScreenerCheck[];
  signal_bar: string;
  entry: number;
  stop: number;
  target: number | null;
  rs_rank: number;
  close: number;
  sizing: {
    ok: boolean;
    qty: number;
    risk_rupees: number;
    position_value: number;
    position_pct: number;
    limited_by: string;
    charges_round_trip_est: number;
  };
  news: {
    filings: { subject: string; time: string; link: string; tags: string[]; important: boolean }[];
    headlines: { title: string; publisher: string; time: string; link: string }[];
  } | null;
}

export interface ScreenerNearMiss {
  symbol: string;
  name: string;
  sector: string;
  close: number;
  rs_rank: number;
  flags: boolean[];
  rules_true: number;
  rules_total: number;
}

export interface ScreenerScan {
  date: string;
  asof: string;
  generated: string;
  title: string;
  universe_label: string;
  timeframe: string;
  regime: {
    state: string;
    label: string;
    risk_multiplier: number;
    facts: string[];
    gate: boolean;
  };
  layers: { key: string; label: string; count: number; rejects: [string, number][] }[];
  plans: ScreenerPlan[];
  near_misses: ScreenerNearMiss[];
  warnings: string[];
  news_checked: string | null;
}

export interface RStats {
  n: number;
  win_rate?: number;
  avg_win_r?: number;
  avg_loss_r?: number;
  expectancy_r?: number;
  gross_expectancy_r?: number;
  profit_factor?: number;
  max_dd_r?: number;
  total_r?: number;
  worst_losing_streak?: number;
  avg_bars?: number;
  exit_mix?: Record<string, number>;
}

export interface RBlock {
  all: RStats;
  in_sample: RStats;
  out_of_sample: RStats;
  by_regime: Record<string, RStats>;
  by_year: Record<string, RStats>;
}

export interface PortfolioRun {
  start_capital: number;
  final_equity: number;
  cagr_pct: number;
  max_drawdown_pct: number;
  trades: number;
  skipped_for_limits: number;
  time_in_market_pct: number;
  curve: [string, number][];
}

export interface ScreenerBacktest {
  id: string;
  window: [string, string];
  oos_from: string;
  stocks: number;
  sessions: number;
  setup_only: RBlock;
  with_funnel: RBlock;
  portfolio_funnel: PortfolioRun;
  benchmark: { name: string; cagr_pct: number; max_drawdown_pct: number; curve: [string, number][] };
  filters_on: string[];
  verdict: Verdict;
}

export interface ForwardTrade {
  symbol: string;
  sector: string;
  signal_date: string;
  entry_date: string;
  entry: number;
  stop0: number;
  exit_date: string | null;
  exit: number | null;
  exit_reason: string | null;
  r_net: number;
  qty: number;
  open: boolean;
  in_funnel: boolean;
}

export interface ScreenerForward {
  meta: { start: string; hash: string };
  status: {
    sessions: number;
    note?: string;
    card_changed: boolean;
    trades: ForwardTrade[];
    with_filters: RStats;
    open_trades?: number;
    open_r?: number;
    backtest_ref?: { all: RStats; out_of_sample: RStats; verdict: string } | null;
  } | null;
}

export interface ScreenerJob {
  id: number;
  strategy: string;
  steps: string[];
  step: string | null;
  status: 'running' | 'done' | 'failed';
  log: string[];
  error: string | null;
  started: string;
  finished: string | null;
}

export const api = {
  health: () => call<{ ok: boolean }>('/health'),
  fyersStatus: () => call<FyersStatus>('/auth/status'),
  fyersLoginUrl: '/api/auth/login',
  fyersLogout: () => call('/auth/logout', { method: 'POST' }),
  coverage: () => call<Coverage>('/data/coverage'),
  download: (b: { underlying: string; what: string[]; resolution: string; start: string; end: string }) =>
    call<{ job: number }>('/data/download', { method: 'POST', body: JSON.stringify(b) }),
  fetchPremiums: (contracts: [string, string][]) =>
    call<{ job: number }>('/data/premiums', { method: 'POST', body: JSON.stringify({ contracts }) }),
  refreshExpiries: (underlying = 'NIFTY') =>
    call<{ added: number }>(`/data/expiries/refresh?underlying=${underlying}`, { method: 'POST' }),
  importFolder: (path: string) =>
    call<Record<string, number>>('/data/import', { method: 'POST', body: JSON.stringify({ path }) }),
  candles: (symbol: string, res: string, start?: string, end?: string) => {
    const q = new URLSearchParams({ symbol, res });
    if (start) q.set('start', start);
    if (end) q.set('end', end);
    q.set('limit', '50000');
    return call<ApiCandle[]>(`/candles?${q}`);
  },
  chartCandles: (symbol: string, res: string, days: number) =>
    call<ApiCandle[]>(`/chart/candles?${new URLSearchParams({ symbol, res, days: String(days) })}`),
  nseSymbols: () => call<NseSymbolList>('/symbols/nse'),
  strategies: () => call<StrategyInfo[]>('/strategies'),
  backtest: (req: BacktestRequest) =>
    call<BacktestResult>('/backtest', { method: 'POST', body: JSON.stringify(req) }),
  screener: {
    cards: () => call<ScreenerCard[]>('/screener/cards'),
    text: (name: string) => call<{ text: string }>(`/screener/cards/${name}/text`),
    scan: (name: string) => call<ScreenerScan | null>(`/screener/cards/${name}/scan`),
    backtest: (name: string) => call<ScreenerBacktest | null>(`/screener/cards/${name}/backtest`),
    forward: (name: string) => call<ScreenerForward | null>(`/screener/cards/${name}/forward`),
    run: (name: string, steps: string[], news = true) =>
      call<ScreenerJob>(`/screener/cards/${name}/run`, { method: 'POST', body: JSON.stringify({ steps, news }) }),
    forwardStart: (name: string, restart = false) =>
      call<{ text: string }>(`/screener/cards/${name}/forward/start`, { method: 'POST', body: JSON.stringify({ restart }) }),
    jobs: (strategy?: string) => call<ScreenerJob[]>(`/screener/jobs${strategy ? `?strategy=${strategy}` : ''}`),
    job: (id: number) => call<ScreenerJob>(`/screener/jobs/${id}`),
  },
};

export const inr = (v: number | null | undefined, digits = 0) =>
  v === null || v === undefined
    ? '–'
    : `${v < 0 ? '−' : ''}₹${Math.abs(v).toLocaleString('en-IN', { maximumFractionDigits: digits, minimumFractionDigits: digits })}`;

export const istTime = (ts: number) =>
  new Date(ts * 1000).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
