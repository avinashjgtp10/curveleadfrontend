import { useEffect, useMemo, useState } from 'react';
import { RotateCcw, X, Download, Clock, Trophy, PhoneCall, PhoneIncoming, PhoneMissed, BarChart3, Wallet as WalletIcon, Globe2, History as HistoryIcon, Filter, Plus, Lock, Receipt, Undo2, Phone, BadgeCheck, Hourglass } from 'lucide-react';
import LeadDetailPage from './LeadDetailPage';
import { voiceAPI } from '../services/api';
import { loadRazorpay } from '../utils/razorpay';
import { useToast } from '../components/ui/Toast';
import { useAuth } from '../context/AuthContext';
import { formatDateTime, toDateTimeInput } from '../utils/dateTime.js';
import { formatLeadTime, formatLeadClock, leadZone } from '../utils/leadTime.js';
import useStaffNames from '../hooks/useStaffNames';
import { formatMinor, formatDuration, toMinor, callResult, durationText, chargeText, outcomeLabel, filterCalls, latestCallByLead, retryableLeadIds, OUTCOME_OPTIONS, STATUS_FILTERS } from '../utils/voiceCall';

const TONE_CLS = { ok: 'bg-green-50 text-green-700', bad: 'bg-red-50 text-red-700', warn: 'bg-amber-50 text-amber-800', live: 'bg-blue-50 text-blue-700', muted: 'bg-gray-100 text-gray-600' };
const fmt = (d) => (d ? formatDateTime(d, undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '—');

// Loads once; shows loading / error / empty / data so a failed request never looks like "no calls".
export function useLoad(fn, deps = []) {
  const [state, setState] = useState({ loading: true, error: null, data: null });
  useEffect(() => {
    let live = true;
    setState({ loading: true, error: null, data: null });
    fn().then(({ data }) => live && setState({ loading: false, error: null, data }))
      .catch((e) => live && setState({ loading: false, error: e.response?.data?.error || 'Could not load.', data: null }));
    return () => { live = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return state;
}
const Async = ({ s, empty, children }) => {
  if (s.loading) return <div className="space-y-2 py-2" aria-busy="true" aria-label="Loading">{[0, 1, 2, 3, 4].map(i => <div key={i} className="h-10 rounded-lg bg-gray-100 animate-pulse" />)}</div>;
  if (s.error) return <p role="alert" className="py-8 text-center text-sm text-red-600">{s.error}</p>;
  if (!s.data || (Array.isArray(s.data) && !s.data.length)) return <p className="py-8 text-center text-sm text-gray-500">{empty}</p>;
  return children(s.data);
};
const Table = ({ head, children }) => (
  <div className="overflow-x-auto bg-white border border-gray-100 shadow-sm rounded-2xl"><table className="w-full text-sm">
    <thead className="bg-gray-50/80 text-[11px] uppercase tracking-wide text-gray-500 text-left"><tr>{head.map((h, i) => <th key={`${h}${i}`} className="px-3 py-2.5 font-semibold whitespace-nowrap">{h}</th>)}</tr></thead>
    <tbody className="divide-y divide-gray-100">{children}</tbody></table></div>
);

const SELECT = 'px-2.5 py-1.5 border rounded-xl text-sm bg-white focus:outline-none focus:ring-2 focus:ring-brand-300';

const Tile = ({ icon: Icon, tint, label, value, sub }) => (
  <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 flex items-center gap-3">
    <span className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${tint}`}><Icon size={18} /></span>
    <div className="min-w-0">
      <p className="text-xs text-gray-500">{label}</p>
      <p className="text-2xl font-bold text-gray-900 leading-tight">{value}</p>
      {sub && <p className="text-[11px] text-gray-400">{sub}</p>}
    </div>
  </div>
);
const Avatar = ({ name }) => (
  <span className="w-8 h-8 rounded-full bg-indigo-50 text-indigo-600 text-xs font-semibold flex items-center justify-center shrink-0" aria-hidden="true">
    {(String(name || '?').trim()[0] || '?').toUpperCase()}
  </span>
);
const EMPTY_FILTERS = { agent: '', status: '', outcome: '', from: '', to: '' };

const History = ({ isAdmin }) => {
  const names = useStaffNames();
  // The API returns the latest 200 calls; filters apply to those.
  const s = useLoad(() => voiceAPI.listCalls({ limit: 200 }));
  const [f, setF] = useState(EMPTY_FILTERS);
  const [picked, setPicked] = useState(() => new Set());
  // Lead popup state: { id, autoCall } — never navigate away from the Calling page.
  const [view, setView] = useState(null);
  const viewLeadId = view?.id;
  const setViewLeadId = (id) => setView(id ? { id, autoCall: false } : null);

  const all = useMemo(() => (s.data || []).filter(c => c.status !== 'authorized'), [s.data]); // an unused authorization is not a call
  const rows = useMemo(() => filterCalls(all, f, { dayOf: (v) => toDateTimeInput(v).slice(0, 10) }), [all, f]);
  const latest = useMemo(() => latestCallByLead(all), [all]);
  const retryIds = useMemo(() => new Set(retryableLeadIds(all)), [all]);
  const canRetry = (c) => c.lead_id && latest.get(c.lead_id) === c && retryIds.has(c.lead_id);
  const retryable = rows.filter(canRetry);
  const agents = [...new Set(all.map(c => c.agent_id).filter(Boolean))];
  const set = (k) => (e) => { setF({ ...f, [k]: e.target.value }); setPicked(new Set()); };

  // Calls go out one at a time: open the first lead and queue the rest (the lead page shows "Next lead").
  const retryMany = () => {
    const ids = [...new Set((picked.size ? retryable.filter(c => picked.has(c.id)) : retryable).map(c => c.lead_id))];
    if (!ids.length) return;
    try { sessionStorage.setItem('voiceRetryQueue', JSON.stringify(ids.slice(1))); } catch { /* storage unavailable: only the first lead is called */ }
    setView({ id: ids[0], autoCall: true });
  };
  const toggle = (id) => setPicked(p => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const filtered = JSON.stringify(f) !== JSON.stringify(EMPTY_FILTERS);
  const connectedCount = rows.filter(c => callResult(c).connected).length;
  const stats = { total: rows.length, connected: connectedCount, missed: rows.length - connectedCount };

  return <Async s={{ ...s, data: s.data && all.length ? all : (s.data ? [] : null) }} empty="No calls yet. Open a lead and tap Call.">{() => (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-indigo-50 text-indigo-700 font-semibold"><PhoneCall size={14} /> {stats.total} calls</span>
        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-green-50 text-green-700 font-semibold"><PhoneIncoming size={14} /> {stats.connected} connected{stats.total ? ` · ${Math.round((stats.connected / stats.total) * 100)}%` : ''}</span>
        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-red-50 text-red-600 font-semibold"><PhoneMissed size={14} /> {stats.missed} not connected</span>
        {filtered && <span className="text-xs text-gray-400">matching your filters</span>}
      </div>
      <div className="flex flex-wrap items-end gap-2 bg-white rounded-2xl border border-gray-100 shadow-sm p-3" role="group" aria-label="Filter calls">
        <Filter size={15} className="text-gray-400 mb-2.5 mr-1" aria-hidden="true" />
        {isAdmin && agents.length > 0 && (
          <label className="text-xs text-gray-500">Agent<select value={f.agent} onChange={set('agent')} className={`${SELECT} block`}>
            <option value="">All agents</option>{agents.map(id => <option key={id} value={id}>{names[id] || 'Agent'}</option>)}</select></label>)}
        <label className="text-xs text-gray-500">Status<select value={f.status} onChange={set('status')} className={`${SELECT} block`}>
          <option value="">Any status</option>{STATUS_FILTERS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select></label>
        <label className="text-xs text-gray-500">Outcome<select value={f.outcome} onChange={set('outcome')} className={`${SELECT} block`}>
          <option value="">Any outcome</option>{OUTCOME_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          <option value="interested">Interested</option><option value="none">No outcome</option></select></label>
        <label className="text-xs text-gray-500">From<input type="date" value={f.from} max={f.to || undefined} onChange={set('from')} className={`${SELECT} block`} /></label>
        <label className="text-xs text-gray-500">To<input type="date" value={f.to} min={f.from || undefined} onChange={set('to')} className={`${SELECT} block`} /></label>
        {filtered && <button type="button" onClick={() => { setF(EMPTY_FILTERS); setPicked(new Set()); }} className="text-xs text-brand-600 underline pb-2">Clear filters</button>}
        <div className="ml-auto">
          <button type="button" onClick={retryMany} disabled={!retryable.length}
            title="Opens the first lead and queues the rest. Calls go out one at a time. Includes calls that failed, timed out, got no answer or a busy tone."
            className="px-4 py-2 rounded-xl bg-brand-600 text-white text-sm font-semibold flex items-center gap-1.5 hover:bg-brand-700 disabled:opacity-40 disabled:cursor-not-allowed">
            <RotateCcw size={14} /> Retry failed ({picked.size || retryable.length})</button>
        </div>
      </div>
      {rows.length === 0 ? (
        <p className="py-8 text-center text-sm text-gray-500">No calls match these filters. <button type="button" onClick={() => setF(EMPTY_FILTERS)} className="underline">Clear filters</button></p>
      ) : (
        <Table head={['', 'When', 'Lead', 'Agent', 'Status', 'Duration', 'Charge', 'Outcome', '']}>
          {rows.map(c => {
            const r = callResult(c);
            return (
              <tr key={c.id}>
                <td className="px-3 py-3 w-8">{canRetry(c) && <input type="checkbox" aria-label="Select for retry" checked={picked.has(c.id)} onChange={() => toggle(c.id)} />}</td>
                <td className="px-3 py-3 whitespace-nowrap text-gray-700" title={`Workspace time: ${fmt(c.started_at)}${leadZone(c).fallback ? ' (lead location unknown, so the workspace timezone is used)' : ''}`}>{c.started_at ? formatLeadTime(c.started_at, c, { dateStyle: 'medium', timeStyle: 'short' }) : '—'}</td>
                <td className="px-3 py-3">
                  <span className="flex items-center gap-2.5">
                    <Avatar name={c.lead_name} />
                    <span className="min-w-0">
                      {c.lead_id
                        ? <button type="button" className="text-brand-600 hover:underline text-left font-medium" onClick={() => setViewLeadId(c.lead_id)}>{c.lead_name || 'Open lead'}</button>
                        : <span className="font-medium text-gray-800">{c.lead_name || '—'}</span>}
                      <span className="block text-xs text-gray-500">{c.to_number}</span>
                      {c.lead_id && <span className="block text-[11px] text-gray-400" title={leadZone(c).timezone}>Local now {formatLeadClock(Date.now(), c)}</span>}
                    </span>
                  </span>
                </td>
                <td className="px-3 py-3 whitespace-nowrap text-gray-700">{names[c.agent_id] || (c.agent_id ? 'Agent' : '\u2014')}</td>
                <td className="px-3 py-3">
                  <span className={`px-2.5 py-1 rounded-full text-[11px] font-semibold ${TONE_CLS[r.tone]}`}>{r.label}</span>
                  {r.reason && <span className="block text-[11px] text-gray-500 mt-0.5">{r.reason}</span>}
                </td>
                <td className="px-3 py-3 text-gray-700">{durationText(c)}</td>
                <td className="px-3 py-3 text-gray-700">{chargeText(c)}</td>
                <td className="px-3 py-3 text-gray-700">{r.outcome ? outcomeLabel(r.outcome) : '\u2014'}</td>
                <td className="px-3 py-3 text-right">{canRetry(c) && <button type="button" onClick={() => setView({ id: c.lead_id, autoCall: true })} className="px-2.5 py-1 rounded-lg border border-brand-200 text-brand-700 hover:bg-brand-50 text-xs font-semibold whitespace-nowrap">Retry</button>}</td>
              </tr>);
          })}
        </Table>
      )}
      {viewLeadId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-8">
          <div className="fixed inset-0 bg-black/50" onClick={() => setViewLeadId(null)} />
          <div className="relative bg-white rounded-2xl w-full max-w-6xl max-h-[90vh] overflow-y-auto shadow-2xl">
            <div className="sticky top-0 z-[60] h-0">
              <button type="button" onClick={() => setViewLeadId(null)} aria-label="Close"
                className="absolute top-3 right-3 sm:top-4 sm:right-4 p-2 bg-white hover:bg-gray-100 rounded-full shadow border">
                <X size={18} />
              </button>
            </div>
            <div className="p-4 sm:p-6">
              <LeadDetailPage key={`${view.id}:${view.autoCall}`} leadId={view.id} autoCall={view.autoCall}
                onOpenLead={(id) => setView({ id, autoCall: true })} onClose={() => setView(null)} />
            </div>
          </div>
        </div>
      )}
      <p className="text-xs text-gray-400">Showing the latest {all.length} call{all.length === 1 ? '' : 's'}.</p>
    </div>)}</Async>;
};

const REPORT_RANGES = [{ days: 7, label: '7 days' }, { days: 30, label: '30 days' }, { days: 90, label: '90 days' }];

const AgentReport = () => {
  const [days, setDays] = useState(30);
  // The server takes a from/to range (`to` is exclusive, so tomorrow includes today's calls).
  const s = useLoad(() => voiceAPI.agentReport({ from: new Date(Date.now() - days * 86400000).toISOString(), to: new Date(Date.now() + 86400000).toISOString() }), [days]);
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h2 className="text-base font-semibold text-gray-900">Agent report</h2>
          <p className="text-xs text-gray-500">How each agent did over the last {days} days.</p>
        </div>
        <div className="inline-flex rounded-xl bg-gray-100 p-1" role="group" aria-label="Period">
          {REPORT_RANGES.map(r => (
            <button key={r.days} type="button" onClick={() => setDays(r.days)} aria-pressed={days === r.days}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${days === r.days ? 'bg-white text-brand-700 shadow-sm' : 'text-gray-500 hover:text-gray-800'}`}>
              {r.label}
            </button>
          ))}
        </div>
      </div>
      <Async s={s} empty={`No calls in the last ${days} days.`}>{(rows) => {
        const list = [...rows].map(r => ({
          ...r, calls: Number(r.calls) || 0, connected: Number(r.connected) || 0, seconds: Number(r.billable_seconds) || 0, spend: Number(r.spend_minor) || 0,
        })).sort((x, y) => y.calls - x.calls || String(x.name).localeCompare(String(y.name)));
        const sum = (k) => list.reduce((n, r) => n + r[k], 0);
        const calls = sum('calls'); const connected = sum('connected');
        const currency = rows[0]?.currency;
        const rate = (c, t) => (t ? Math.round((c / t) * 100) : 0);
        const best = [...list].filter(r => r.calls >= 3).sort((x, y) => rate(y.connected, y.calls) - rate(x.connected, x.calls))[0];

        const exportCsv = () => {
          const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
          const lines = [['Agent', 'Calls', 'Connected', 'Connection rate %', 'Talk time (seconds)', 'Spend']]
            .concat(list.map(r => [r.name, r.calls, r.connected, rate(r.connected, r.calls), r.seconds, formatMinor(r.spend, r.currency)]));
          const url = URL.createObjectURL(new Blob([`\ufeff${lines.map(l => l.map(esc).join(',')).join('\n')}`], { type: 'text/csv;charset=utf-8' }));
          const a = Object.assign(document.createElement('a'), { href: url, download: `agent-call-report-${days}d.csv` });
          a.click();
          URL.revokeObjectURL(url);
        };

        return (
          <div className="space-y-4">
            <div className="flex justify-end">
              <button type="button" onClick={exportCsv} className="flex items-center gap-1.5 px-3.5 py-2 border rounded-xl text-xs font-semibold text-gray-600 bg-white hover:bg-gray-50">
                <Download size={13} /> Export CSV
              </button>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <Tile icon={PhoneCall} tint="bg-indigo-50 text-indigo-600" label="Total calls" value={calls} sub={`${list.length} agent${list.length === 1 ? '' : 's'}`} />
              <Tile icon={PhoneIncoming} tint="bg-green-50 text-green-600" label="Connected" value={`${rate(connected, calls)}%`} sub={`${connected} of ${calls} calls`} />
              <Tile icon={Clock} tint="bg-amber-50 text-amber-600" label="Talk time" value={formatDuration(sum('seconds'))} />
              <Tile icon={WalletIcon} tint="bg-emerald-50 text-emerald-600" label="Spend" value={formatMinor(sum('spend'), currency)} />
            </div>

            {best && list.length > 1 && (
              <p className="flex items-center gap-2 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-3.5 py-2.5">
                <Trophy size={14} className="shrink-0" /> <b>{best.name}</b> has the best connection rate: {rate(best.connected, best.calls)}% of {best.calls} calls.
              </p>
            )}

            <Table head={['#', 'Agent', 'Calls', 'Connected', 'Connection rate', 'Talk time', 'Spend']}>
              {list.map((r, i) => {
                const pct = rate(r.connected, r.calls);
                return (
                  <tr key={r.agent_id}>
                    <td className="px-3 py-3 text-xs text-gray-400 w-8">{i + 1}</td>
                    <td className="px-3 py-3"><span className="flex items-center gap-2.5"><Avatar name={r.name} /><span className="font-medium text-gray-800">{r.name}</span></span></td>
                    <td className="px-3 py-3 tabular-nums">{r.calls}</td>
                    <td className="px-3 py-3 tabular-nums">{r.connected}</td>
                    <td className="px-3 py-3">
                      <span className="flex items-center gap-2">
                        <span className="w-24 h-1.5 rounded-full bg-gray-100 overflow-hidden" aria-hidden="true">
                          <span className={`block h-full ${pct >= 50 ? 'bg-green-500' : pct >= 25 ? 'bg-amber-400' : 'bg-red-400'}`} style={{ width: `${pct}%` }} />
                        </span>
                        <span className="text-xs text-gray-600 tabular-nums">{pct}%</span>
                      </span>
                    </td>
                    <td className="px-3 py-3 tabular-nums">{formatDuration(r.seconds)}</td>
                    <td className="px-3 py-3 tabular-nums">{formatMinor(r.spend, r.currency)}</td>
                  </tr>);
              })}
            </Table>
          </div>
        );
      }}</Async>
    </div>
  );
};

const PRESETS = ['500', '1000', '2500', '5000'];

const Recharge = ({ currency, onDone }) => {
  const toast = useToast();
  const { user } = useAuth();
  const [amount, setAmount] = useState('1000');
  const [busy, setBusy] = useState(false);
  const minor = toMinor(amount);

  const pay = async () => {
    if (!minor || minor === '0') return toast.error('Enter a valid amount.');
    setBusy(true);
    try {
      await loadRazorpay();
      const { data: o } = await voiceAPI.topup(minor);
      const checkout = new window.Razorpay({
        key: o.keyId, order_id: o.orderId, amount: o.amount, currency: o.currency, name: 'CurveLead', description: 'Calling wallet recharge',
        prefill: { name: user?.name || '', email: user?.email || '' }, theme: { color: '#4f46e5' },
        handler: async (resp) => {
          try {
            // The balance changes only once the server has confirmed the payment with Razorpay.
            const { data } = await voiceAPI.topupVerify(resp);
            if (data.result === 'pending') toast.info('Payment received. Your balance will update as soon as it is confirmed.');
            else toast.success('Wallet recharged.');
            onDone();
          } catch (e) { toast.error(e.response?.data?.error || 'Payment captured but could not be verified. Contact support with your payment ID.'); }
          finally { setBusy(false); }
        },
        modal: { ondismiss: () => setBusy(false) },
      });
      checkout.on('payment.failed', (r) => { toast.error(r.error?.description || 'Payment failed.'); setBusy(false); });
      checkout.open();
    } catch (e) { toast.error(e.response?.data?.error || e.message || 'Could not start payment.'); setBusy(false); }
  };

  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 space-y-4">
      <div>
        <p className="text-sm font-semibold text-gray-900">Add money</p>
        <p className="text-xs text-gray-500">Pick an amount or type your own ({currency}).</p>
      </div>
      <div className="grid grid-cols-4 gap-2">{PRESETS.map(p => (
        <button key={p} type="button" onClick={() => setAmount(p)} aria-pressed={amount === p}
          className={`py-2 rounded-xl text-sm font-semibold border transition-colors ${amount === p ? 'bg-brand-50 text-brand-700 border-brand-500' : 'bg-white text-gray-700 border-gray-200 hover:border-gray-300'}`}>{p}</button>))}</div>
      <input value={amount} onChange={e => setAmount(e.target.value)} inputMode="decimal" aria-label="Amount" placeholder="Custom amount"
        className="w-full px-3 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-300" />
      <button type="button" onClick={pay} disabled={busy || !minor} className="w-full h-10 rounded-xl bg-brand-600 text-white text-sm font-semibold hover:bg-brand-700 disabled:opacity-50 flex items-center justify-center gap-1.5">
        <Plus size={15} /> {busy ? 'Waiting for payment…' : `Pay ${minor ? formatMinor(minor, currency, { convert: false }) : ''}`}</button>
    </div>
  );
};

const TXN = {
  topup:   { label: 'Money added',     icon: Plus,    tint: 'bg-green-50 text-green-600', sign: '+', amt: 'text-green-600' },
  debit:   { label: 'Call charge',     icon: PhoneCall, tint: 'bg-red-50 text-red-500',   sign: '\u2212', amt: 'text-gray-900' },
  reserve: { label: 'Held for a call', icon: Lock,    tint: 'bg-amber-50 text-amber-600', sign: '', amt: 'text-gray-400' },
  release: { label: 'Hold released',   icon: Undo2,   tint: 'bg-gray-100 text-gray-500',  sign: '', amt: 'text-gray-400' },
};

const WalletTab = ({ isAdmin, onWalletChange }) => {
  const [n, setN] = useState(0);
  const [all, setAll] = useState(false);
  const w = useLoad(() => voiceAPI.wallet(), [n]);
  const t = useLoad(() => voiceAPI.walletTransactions({ limit: 200 }), [n]) // each call adds a hold and a release row, so ask for the maximum or payments scroll off;
  return (
    <div className="grid grid-cols-1 lg:grid-cols-5 gap-4 items-start">
      <div className="lg:col-span-2 space-y-4">
        <Async s={w} empty="No calling wallet yet. Contact support to enable calling.">{(x) => (
          <>
            <div className="rounded-2xl bg-gradient-to-br from-brand-600 to-indigo-700 text-white p-5 shadow-sm">
              <p className="text-xs text-white/70 flex items-center gap-1.5"><WalletIcon size={14} /> Available balance</p>
              <p className="text-3xl font-bold mt-1">{formatMinor(x.available_balance, x.currency)}</p>
              {Number(x.reserved_balance) > 0 && <p className="text-xs text-white/80 mt-2 flex items-center gap-1.5"><Lock size={12} /> {formatMinor(x.reserved_balance, x.currency)} held for calls in progress</p>}
            </div>
            {isAdmin && <Recharge currency={x.currency} onDone={() => { setN(v => v + 1); onWalletChange?.(); }} />}
          </>)}</Async>
      </div>
      <div className="lg:col-span-3 bg-white rounded-2xl border border-gray-100 shadow-sm">
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
          <p className="text-sm font-semibold text-gray-900 flex items-center gap-2"><Receipt size={15} className="text-gray-400" /> Activity</p>
          <label className="text-xs text-gray-500 flex items-center gap-1.5"><input type="checkbox" checked={all} onChange={e => setAll(e.target.checked)} /> Show holds</label>
        </div>
        <Async s={t} empty="No wallet activity yet.">{(rows) => {
          // Holds and releases come in pairs around every call, so they are hidden unless asked for.
          const list = rows.filter(r => all || r.transaction_type === 'topup' || r.transaction_type === 'debit');
          if (!list.length) return <p className="px-5 py-8 text-center text-sm text-gray-500">No payments or call charges yet.</p>;
          return (
            <ul className="divide-y divide-gray-50">{list.map(r => {
              const m = TXN[r.transaction_type] || { label: r.transaction_type, icon: Receipt, tint: 'bg-gray-100 text-gray-500', sign: '', amt: 'text-gray-700' };
              const Icon = m.icon;
              return (
                <li key={r.id} className="flex items-center gap-3 px-5 py-3">
                  <span className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${m.tint}`}><Icon size={16} /></span>
                  <span className="flex-1 min-w-0"><span className="block text-sm font-medium text-gray-800">{m.label}</span><span className="block text-xs text-gray-400">{fmt(r.created_at)}</span></span>
                  <span className={`text-sm font-semibold ${m.amt}`}>{m.sign}{formatMinor(r.amount, r.currency)}</span>
                </li>);
            })}</ul>);
        }}</Async>
      </div>
    </div>
  );
};

const countryName = (code) => { try { return new Intl.DisplayNames(['en'], { type: 'region' }).of(String(code).toUpperCase()) || code; } catch { return code; } };
const flag = (code) => (/^[A-Za-z]{2}$/.test(code || '') ? String.fromCodePoint(...[...code.toUpperCase()].map(ch => 127397 + ch.charCodeAt(0))) : '\u{1F310}');

const NumbersRates = () => {
  const n = useLoad(() => voiceAPI.numbers());
  const r = useLoad(() => voiceAPI.rates());
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
      <section className="bg-white rounded-2xl border border-gray-100 shadow-sm">
        <div className="px-5 py-4 border-b border-gray-100">
          <h3 className="text-sm font-semibold text-gray-900 flex items-center gap-2"><Phone size={15} className="text-gray-400" /> Caller IDs</h3>
          <p className="text-xs text-gray-500 mt-0.5">Numbers your leads see when you call. Added and verified by CurveLead support.</p>
        </div>
        <Async s={n} empty="No caller IDs yet. Caller IDs are added and verified by CurveLead support.">{(rows) => (
          <ul className="divide-y divide-gray-50">{rows.map(x => {
            const ok = String(x.verification_status).toLowerCase() === 'verified';
            return (
              <li key={x.id} className="flex items-center gap-3 px-5 py-3">
                <span className="text-xl" aria-hidden="true">{flag(x.country_code)}</span>
                <span className="flex-1 min-w-0"><span className="block text-sm font-semibold text-gray-900">{x.phone_number_e164}</span><span className="block text-xs text-gray-500">{countryName(x.country_code)}</span></span>
                <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold capitalize ${ok ? 'bg-green-50 text-green-700' : 'bg-amber-50 text-amber-700'}`}>
                  {ok ? <BadgeCheck size={12} /> : <Hourglass size={12} />} {x.verification_status}</span>
              </li>);
          })}</ul>)}</Async>
      </section>
      <section className="bg-white rounded-2xl border border-gray-100 shadow-sm">
        <div className="px-5 py-4 border-b border-gray-100">
          <h3 className="text-sm font-semibold text-gray-900 flex items-center gap-2"><Globe2 size={15} className="text-gray-400" /> Countries &amp; rates</h3>
          <p className="text-xs text-gray-500 mt-0.5">What a call costs per minute, by destination.</p>
        </div>
        <Async s={r} empty="No routes are enabled for your workspace yet. Countries are enabled after provider and compliance review.">{(rows) => (
          <ul className="divide-y divide-gray-50">{rows.map((x, i) => (
            <li key={i} className="flex items-center gap-3 px-5 py-3">
              <span className="text-xl" aria-hidden="true">{flag(x.destination_country)}</span>
              <span className="flex-1 min-w-0"><span className="block text-sm font-semibold text-gray-900">{countryName(x.destination_country)} <span className="font-normal text-gray-400">+{x.destination_prefix}</span></span>
                <span className="block text-xs text-gray-500 capitalize">{x.call_type === 'any' ? 'All numbers' : x.call_type} · billed every {x.billing_increment_seconds}s</span></span>
              <span className="text-sm font-bold text-gray-900 whitespace-nowrap">{String(x.display).replace(/(\.\d*?)0+(?=\/|$)/, '$1').replace(/\.(?=\/|$)/, '')}</span>
            </li>))}</ul>)}</Async>
      </section>
    </div>
  );
};

export default function CallingPage() {
  const { user } = useAuth();
  const isAdmin = ['admin', 'super_admin'].includes(user?.role);
  const tabs = [['history', 'Call history', History], ...(isAdmin ? [['agents', 'Agent report', AgentReport]] : []), ['wallet', 'Wallet', WalletTab], ['numbers', 'Numbers & rates', NumbersRates]];
  const [tab, setTab] = useState('history');
  const Active = tabs.find(t => t[0] === tab)[2];
  // The balance chip in the header reloads after a recharge, so it never shows the old amount.
  const [walletVersion, setWalletVersion] = useState(0);
  const wallet = useLoad(() => voiceAPI.wallet(), [walletVersion]);

  const TAB_ICONS = { history: HistoryIcon, agents: BarChart3, wallet: WalletIcon, numbers: Globe2 };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Calling</h1>
          <p className="text-xs text-gray-500">Calls made from CurveLead, what they cost, and who made them.</p>
        </div>
        {wallet.loading ? <div className="h-12 w-44 rounded-2xl bg-gray-100 animate-pulse" aria-busy="true" aria-label="Loading wallet balance" />
          : wallet.data && (
            <button type="button" onClick={() => setTab('wallet')} title="Open wallet"
              className="px-4 py-2 rounded-2xl border border-gray-100 bg-white shadow-sm flex items-center gap-3 hover:bg-gray-50 text-left">
              <span className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center"><WalletIcon size={17} /></span>
              <span><span className="block text-[11px] text-gray-500">Wallet balance</span><span className="block text-base font-bold text-gray-900 leading-tight">{formatMinor(wallet.data.available_balance, wallet.data.currency)}</span></span>
            </button>)}
      </div>
      <div className="inline-flex flex-wrap gap-1 rounded-2xl bg-gray-100 p-1" role="tablist">{tabs.map(([id, label]) => {
        const Icon = TAB_ICONS[id];
        return (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
            className={`px-3.5 py-1.5 rounded-xl text-sm font-medium flex items-center gap-1.5 transition-colors ${tab === id ? 'bg-white text-brand-700 shadow-sm' : 'text-gray-500 hover:text-gray-800'}`}>
            <Icon size={14} /> {label}
          </button>);
      })}</div>
      <Active isAdmin={isAdmin} onWalletChange={() => setWalletVersion(v => v + 1)} />
    </div>
  );
}
