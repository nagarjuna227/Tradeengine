import React, { useCallback, useEffect, useState } from 'react';
import { X, Database, PlugZap, LogOut, RefreshCw, Download, Loader2, CheckCircle2, AlertTriangle, FolderInput } from 'lucide-react';
import { api, Coverage, FyersStatus } from '../api/client';
import { inputCls } from './backtest/ParamForm';

const today = () => new Date().toISOString().slice(0, 10);
const monthsAgo = (n: number) => {
  const d = new Date();
  d.setMonth(d.getMonth() - n);
  return d.toISOString().slice(0, 10);
};

export const DataPanel: React.FC<{ isOpen: boolean; onClose: () => void; onStatus?: (s: FyersStatus | null) => void }> = ({
  isOpen,
  onClose,
  onStatus,
}) => {
  const [status, setStatus] = useState<FyersStatus | null>(null);
  const [cov, setCov] = useState<Coverage | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dl, setDl] = useState({ underlying: 'NIFTY', spot: true, futures: true, resolution: '5', start: monthsAgo(3), end: today() });
  const [folder, setFolder] = useState('');

  const refresh = useCallback(async () => {
    try {
      const [s, c] = await Promise.all([api.fyersStatus(), api.coverage()]);
      setStatus(s);
      onStatus?.(s);
      setCov(c);
      setErr(null);
    } catch (e) {
      setErr((e as Error).message);
      onStatus?.(null);
    }
  }, [onStatus]);

  useEffect(() => {
    if (!isOpen) return;
    refresh();
    const t = setInterval(() => {
      if (cov?.jobs.some(j => j.status === 'running')) refresh();
    }, 3000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, cov?.jobs.some(j => j.status === 'running')]);

  const act = async (fn: () => Promise<string>) => {
    setBusy(true);
    setMsg(null);
    setErr(null);
    try {
      setMsg(await fn());
      await refresh();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (!isOpen) return null;
  const what = [dl.spot && 'spot', dl.futures && 'futures'].filter(Boolean) as string[];

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center">
      <div className="w-[760px] max-h-[90vh] flex flex-col bg-[#131722] border border-[#2a2e39] rounded-lg overflow-hidden text-xs">
        <div className="flex items-center justify-between px-4 py-2 border-b border-[#2a2e39]">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Database className="w-4 h-4 text-[#2962ff]" /> Market data
          </div>
          <button onClick={onClose} className="p-1 rounded hover:bg-[#2a2e39]" title="Close">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="overflow-y-auto p-4 space-y-4">
          {err && (
            <div className="flex items-start gap-2 rounded border border-[#f23645]/40 bg-[#f23645]/10 px-3 py-2 text-[#f7a1a9]">
              <AlertTriangle className="w-4 h-4 shrink-0" /> {err}
            </div>
          )}
          {msg && (
            <div className="flex items-start gap-2 rounded border border-[#089981]/40 bg-[#089981]/10 px-3 py-2 text-[#7fd6c6]">
              <CheckCircle2 className="w-4 h-4 shrink-0" /> {msg}
            </div>
          )}

          {/* Fyers connection */}
          <div className="rounded border border-[#2a2e39] p-3">
            <div className="font-semibold text-[#d1d4dc] mb-2">Fyers connection</div>
            {!status ? (
              <div className="text-[#787b86]">Checking…</div>
            ) : !status.configured ? (
              <div className="text-[#787b86] leading-relaxed">
                Not configured. Copy <code className="text-[#d1d4dc]">backend/.env.example</code> to <code className="text-[#d1d4dc]">backend/.env</code>, fill in
                your Fyers App ID and Secret, set the app's Redirect URL on myapi.fyers.in to
                <code className="text-[#d1d4dc]"> http://127.0.0.1:8000/api/auth/callback</code>, and restart the backend.
              </div>
            ) : status.logged_in ? (
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-[#089981]">
                  <CheckCircle2 className="w-4 h-4" /> Connected{status.name ? ` as ${status.name}` : ''} (today's session)
                </span>
                <button
                  onClick={() => act(async () => (await api.fyersLogout(), 'Disconnected from Fyers'))}
                  className="flex items-center gap-1.5 rounded border border-[#363a45] px-2.5 py-1 hover:bg-[#2a2e39]"
                >
                  <LogOut className="w-3.5 h-3.5" /> Disconnect
                </button>
              </div>
            ) : (
              <div className="flex items-center justify-between">
                <span className="text-[#787b86]">Not signed in today. Fyers sessions end daily.</span>
                <a
                  href={api.fyersLoginUrl}
                  className="flex items-center gap-1.5 rounded bg-[#2962ff] hover:bg-[#1e53e5] px-3 py-1.5 text-white font-semibold"
                >
                  <PlugZap className="w-3.5 h-3.5" /> Sign in with Fyers
                </a>
              </div>
            )}
          </div>

          {/* Download */}
          <div className="rounded border border-[#2a2e39] p-3">
            <div className="font-semibold text-[#d1d4dc] mb-2">Download history</div>
            <div className="grid grid-cols-5 gap-2 items-end">
              <select className={inputCls} value={dl.underlying} onChange={e => setDl({ ...dl, underlying: e.target.value })}>
                <option value="NIFTY">NIFTY 50</option>
                <option value="BANKNIFTY">NIFTY BANK</option>
              </select>
              <select className={inputCls} value={dl.resolution} onChange={e => setDl({ ...dl, resolution: e.target.value })}>
                {['1', '3', '5', '15', '60', 'D'].map(r => (
                  <option key={r} value={r}>{r === 'D' ? 'Daily' : `${r} min`}</option>
                ))}
              </select>
              <input type="date" className={inputCls} value={dl.start} onChange={e => setDl({ ...dl, start: e.target.value })} />
              <input type="date" className={inputCls} value={dl.end} onChange={e => setDl({ ...dl, end: e.target.value })} />
              <button
                disabled={busy || !status?.logged_in || !what.length}
                onClick={() => act(async () => `Download job #${(await api.download({ underlying: dl.underlying, what, resolution: dl.resolution, start: dl.start, end: dl.end })).job} started`)}
                className="flex items-center justify-center gap-1.5 rounded bg-[#2962ff] hover:bg-[#1e53e5] disabled:opacity-40 px-2 py-1 text-white"
                title={status?.logged_in ? '' : 'Sign in with Fyers first'}
              >
                {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />} Download
              </button>
            </div>
            <div className="mt-2 flex items-center gap-4 text-[#d1d4dc]">
              <label className="flex items-center gap-1.5"><input type="checkbox" checked={dl.spot} onChange={e => setDl({ ...dl, spot: e.target.checked })} /> Index (spot)</label>
              <label className="flex items-center gap-1.5"><input type="checkbox" checked={dl.futures} onChange={e => setDl({ ...dl, futures: e.target.checked })} /> Continuous futures (volume, VWAP)</label>
              <button
                disabled={busy || !status?.logged_in}
                onClick={() => act(async () => `${(await api.refreshExpiries(dl.underlying)).added} expiry dates from the option chain`)}
                className="ml-auto flex items-center gap-1.5 rounded border border-[#363a45] px-2.5 py-1 hover:bg-[#2a2e39] disabled:opacity-40"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Refresh expiries
              </button>
            </div>
            <p className="mt-2 text-[#787b86]">Backtests use 5-minute bars. Fyers serves minute data in 100-day chunks; long ranges take a few seconds per chunk.</p>
          </div>

          {/* Import */}
          <div className="rounded border border-[#2a2e39] p-3">
            <div className="font-semibold text-[#d1d4dc] mb-2">Import saved JSON bars</div>
            <div className="flex gap-2">
              <input className={inputCls} placeholder="Folder with spot_5m_*.json, fut_5m_*.json, opt_*.json, expiries.json" value={folder} onChange={e => setFolder(e.target.value)} />
              <button
                disabled={busy || !folder}
                onClick={() => act(async () => {
                  const r = await api.importFolder(folder);
                  return `Imported ${Object.entries(r).map(([k, v]) => `${v} ${k}`).join(', ')}`;
                })}
                className="flex items-center gap-1.5 rounded border border-[#363a45] px-2.5 py-1 hover:bg-[#2a2e39] disabled:opacity-40 whitespace-nowrap"
              >
                <FolderInput className="w-3.5 h-3.5" /> Import
              </button>
            </div>
          </div>

          {/* Coverage */}
          <div className="rounded border border-[#2a2e39] overflow-hidden">
            <div className="px-3 py-2 font-semibold text-[#d1d4dc] border-b border-[#2a2e39]">
              Stored data
              {cov && <span className="ml-2 font-normal text-[#787b86]">expiry calendar: {cov.expiries.NIFTY?.length || 0} NIFTY dates
                {cov.expiries.NIFTY?.length ? ` (to ${cov.expiries.NIFTY[cov.expiries.NIFTY.length - 1]})` : ''}</span>}
            </div>
            <table className="w-full">
              <thead className="text-[#787b86] bg-[#1e222d]">
                <tr><th className="px-3 py-1 text-left font-normal">Symbol</th><th className="text-left font-normal">Res</th><th className="text-right font-normal">Bars</th><th className="px-3 text-left font-normal">From</th><th className="text-left font-normal">To</th></tr>
              </thead>
              <tbody>
                {(cov?.series || []).filter(s => !/\d(CE|PE)$/.test(s.symbol)).map(s => (
                  <tr key={s.symbol + s.res} className="border-t border-[#2a2e39]">
                    <td className="px-3 py-1 font-mono">{s.symbol}</td><td>{s.res}m</td><td className="text-right font-mono">{s.bars.toLocaleString('en-IN')}</td>
                    <td className="px-3 font-mono">{s.first}</td><td className="font-mono">{s.last}</td>
                  </tr>
                ))}
                {cov && (
                  <tr className="border-t border-[#2a2e39] text-[#787b86]">
                    <td className="px-3 py-1" colSpan={5}>
                      + {cov.series.filter(s => /\d(CE|PE)$/.test(s.symbol)).length} option contracts with real premiums
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Jobs */}
          {cov && cov.jobs.length > 0 && (
            <div className="rounded border border-[#2a2e39] overflow-hidden">
              <div className="px-3 py-2 font-semibold text-[#d1d4dc] border-b border-[#2a2e39]">Recent jobs</div>
              {cov.jobs.slice(0, 8).map(j => (
                <div key={j.id} className="px-3 py-1.5 border-t border-[#2a2e39] flex items-center gap-2">
                  {j.status === 'running' ? <Loader2 className="w-3.5 h-3.5 animate-spin text-[#2962ff]" /> : j.status === 'done' ? <CheckCircle2 className="w-3.5 h-3.5 text-[#089981]" /> : <AlertTriangle className="w-3.5 h-3.5 text-[#f23645]" />}
                  <span className="text-[#d1d4dc]">#{j.id} {j.detail}</span>
                  <span className="ml-auto text-[#787b86] truncate max-w-[300px]" title={j.message || ''}>{j.message || 'running…'}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
