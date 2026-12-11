import { useState } from 'react';
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid, Legend } from 'recharts';
import { Send, CheckCheck, Eye, AlertTriangle, Inbox, Users, Clock, BarChart3 } from 'lucide-react';
import { whatsappAPI } from '../../services/api';
import { Card, Empty, LoadError, Loading, fmtDuration, useLoad } from './hubUi';

import FailureReason from './FailureReason';

const RANGES = [{ days: 7, label: '7 days' }, { days: 30, label: '30 days' }, { days: 90, label: '90 days' }];

// A stat tile with an icon badge; `tint` colours the badge and `tone` the number.
const Tile = ({ icon: Icon, tint, label, value, sub, tone = 'text-gray-900' }) => (
  <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 flex items-start gap-3">
    <span className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${tint}`}><Icon size={18} /></span>
    <div className="min-w-0">
      <p className="text-xs text-gray-500">{label}</p>
      <p className={`text-2xl font-bold leading-tight mt-0.5 ${tone}`}>{value}</p>
      {sub && <p className="text-[11px] text-gray-400 mt-0.5 truncate">{sub}</p>}
    </div>
  </div>
);

// "—" instead of a misleading 0% when nothing was sent.
const rate = (value, sent) => (sent ? `${value}%` : '—');

// The API sends each day as a date or ISO timestamp; show it as "10 Dec".
const dayLabel = (d) => {
  const date = new Date(d);
  return Number.isNaN(date.getTime()) ? String(d).slice(5, 10) : date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
};

const AnalyticsTab = () => {
  const [days, setDays] = useState(30);
  const { data, error, loading, reload } = useLoad(() => whatsappAPI.hubAnalytics(days), [days]);

  if (loading && !data) return <Loading />;
  if (error) return <LoadError error={error} onRetry={reload} />;
  const t = data.totals;
  const quiet = !t.sent && !t.received;
  const chart = data.daily.map(d => ({ ...d, day: dayLabel(d.day) }));

  return (
    <div className={`space-y-4 transition-opacity ${loading ? 'opacity-60' : ''}`}>
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h2 className="text-base font-semibold text-gray-900">WhatsApp performance</h2>
          <p className="text-xs text-gray-500">How your messages did over the last {days} days.</p>
        </div>
        <div className="inline-flex rounded-xl bg-gray-100 p-1" role="group" aria-label="Period">
          {RANGES.map(r => (
            <button key={r.days} type="button" onClick={() => setDays(r.days)} aria-pressed={days === r.days}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${days === r.days ? 'bg-white text-brand-700 shadow-sm' : 'text-gray-500 hover:text-gray-800'}`}>
              {r.label}
            </button>
          ))}
        </div>
      </div>

      {quiet && (
        <div className="rounded-2xl border border-dashed border-gray-200 bg-gray-50/60 px-5 py-6 text-center">
          <span className="mx-auto w-11 h-11 rounded-2xl bg-green-50 text-green-600 flex items-center justify-center"><BarChart3 size={20} /></span>
          <p className="text-sm font-semibold text-gray-800 mt-3">No WhatsApp activity in this period yet</p>
          <p className="text-xs text-gray-500 mt-1">Once you send or receive messages, your delivery, read and reply numbers show up here.</p>
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Tile icon={Send} tint="bg-indigo-50 text-indigo-600" label="Messages sent" value={t.sent} sub={`${t.automated} automated · ${t.ai_replies} by AI`} />
        <Tile icon={CheckCheck} tint="bg-emerald-50 text-emerald-600" label="Delivered" value={rate(t.delivery_rate, t.sent)} sub={`${t.delivered} of ${t.sent}`} tone="text-emerald-600" />
        <Tile icon={Eye} tint="bg-blue-50 text-blue-600" label="Read" value={rate(t.read_rate, t.sent)} sub={`${t.read} read`} tone="text-blue-600" />
        <Tile icon={AlertTriangle} tint={t.failed ? 'bg-red-50 text-red-500' : 'bg-gray-100 text-gray-400'} label="Failed" value={t.failed} sub={t.failed ? 'See why below' : 'Nothing failed'} tone={t.failed ? 'text-red-500' : 'text-gray-900'} />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Tile icon={Inbox} tint="bg-violet-50 text-violet-600" label="Messages received" value={t.received} />
        <Tile icon={Users} tint="bg-amber-50 text-amber-600" label="Leads who replied" value={t.leads_replied} />
        <Tile icon={Clock} tint="bg-teal-50 text-teal-600" label="Median reply time" value={fmtDuration(data.median_response_seconds)} sub="to an inbound message" />
      </div>

      {t.failed > 0 && (
        <Card title="Why messages failed">
          {(data.failure_reasons || []).length === 0 ? (
            <p className="text-sm text-gray-500">{t.failed} message{t.failed === 1 ? '' : 's'} failed in this period, but the reason wasn’t recorded for them.</p>
          ) : (
            <ul className="divide-y">
              {data.failure_reasons.map((r, i) => (
                <li key={i} className="py-2 flex items-start justify-between gap-4 text-sm">
                  <div className="min-w-0">
                    <FailureReason detail={r.detail} className="text-gray-800" />
                    {r.templates?.length > 0 && <p className="text-[11px] text-gray-400 mt-0.5">Templates: {r.templates.join(', ')}</p>}
                  </div>
                  <span className="shrink-0 font-semibold text-red-600 tabular-nums">{r.count}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      <Card title="Messages per day">
        {chart.length === 0 ? <Empty>No messages in this period.</Empty> : (
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chart} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <defs>
                  <linearGradient id="wa-sent" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#16a34a" stopOpacity={0.25} /><stop offset="95%" stopColor="#16a34a" stopOpacity={0} /></linearGradient>
                  <linearGradient id="wa-recv" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#6366f1" stopOpacity={0.25} /><stop offset="95%" stopColor="#6366f1" stopOpacity={0} /></linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#eee" vertical={false} />
                <XAxis dataKey="day" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8, border: '1px solid #e5e7eb' }} />
                <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
                {/* Dots show when there are only a few days: a single day would otherwise draw nothing at all. */}
                <Area type="monotone" dataKey="sent" name="Sent" stroke="#16a34a" strokeWidth={2} fill="url(#wa-sent)" dot={chart.length <= 3} />
                <Area type="monotone" dataKey="received" name="Received" stroke="#6366f1" strokeWidth={2} fill="url(#wa-recv)" dot={chart.length <= 3} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>

      <Card title="Template performance">
        {data.templates.length === 0 ? <Empty>No template messages sent in this period.</Empty> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs text-gray-500 border-b">
                <th className="py-2 pr-3">Template</th><th className="pr-3">Sent</th><th className="pr-3">Delivered</th>
                <th className="pr-3">Read</th><th className="pr-3">Failed</th><th>Replied (3 days)</th>
              </tr></thead>
              <tbody>
                {data.templates.map(r => (
                  <tr key={r.template_name} className="border-b last:border-0">
                    <td className="py-2.5 pr-3 font-medium text-gray-800">{r.template_name}</td>
                    <td className="pr-3">{r.sent}</td><td className="pr-3">{r.delivered}</td>
                    <td className="pr-3">{r.read}</td>
                    <td className={`pr-3 ${r.failed ? 'text-red-500' : ''}`}>{r.failed}</td>
                    <td>
                      <span className="inline-flex items-center gap-2">
                        {r.replied}
                        <span className="w-16 h-1.5 rounded-full bg-gray-100 overflow-hidden" aria-hidden="true"><span className="block h-full bg-emerald-500" style={{ width: `${Math.min(100, Number(r.reply_rate) || 0)}%` }} /></span>
                        <span className="text-xs text-gray-400">{r.reply_rate}%</span>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
};

export default AnalyticsTab;
