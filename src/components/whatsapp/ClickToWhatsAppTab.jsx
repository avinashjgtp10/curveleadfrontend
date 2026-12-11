import { useState } from 'react';
import { Link } from 'react-router-dom';
import { MousePointerClick, CalendarDays, Unlink, Megaphone, Flame, Trophy, AlertTriangle } from 'lucide-react';
import { whatsappAPI } from '../../services/api';
import { Card, LoadError, Loading, fmtDateTime, useLoad } from './hubUi';
import { formatMoney } from '../../utils/locale';

const RANGES = [{ days: 7, label: '7 days' }, { days: 30, label: '30 days' }, { days: 90, label: '90 days' }];

const Tile = ({ icon: Icon, tint, label, value, sub, tone = 'text-gray-900' }) => (
  <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 flex items-start gap-3">
    <span className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${tint}`}><Icon size={18} /></span>
    <div className="min-w-0">
      <p className="text-xs text-gray-500">{label}</p>
      <p className={`text-2xl font-bold leading-tight mt-0.5 ${tone}`}>{value}</p>
      {sub && <p className="text-[11px] text-gray-400 mt-0.5">{sub}</p>}
    </div>
  </div>
);

const Avatar = ({ name }) => (
  <span className="w-9 h-9 rounded-full bg-green-50 text-green-700 text-sm font-semibold flex items-center justify-center shrink-0" aria-hidden="true">
    {(String(name || '?').trim()[0] || '?').toUpperCase()}
  </span>
);

const EmptyHint = ({ title, children }) => (
  <div className="text-center py-8">
    <span className="mx-auto w-11 h-11 rounded-2xl bg-green-50 text-green-600 flex items-center justify-center"><Megaphone size={20} /></span>
    <p className="text-sm font-semibold text-gray-800 mt-3">{title}</p>
    <p className="text-xs text-gray-500 mt-1 max-w-sm mx-auto">{children}</p>
  </div>
);

const ClickToWhatsAppTab = () => {
  const [days, setDays] = useState(30);
  const { data, error, loading, reload } = useLoad(() => whatsappAPI.hubCtwa(days), [days]);
  if (loading && !data) return <Loading />;
  if (error) return <LoadError error={error} onRetry={reload} />;
  const { summary } = data;
  const topLeads = Math.max(1, ...data.campaigns.map(c => c.leads));

  return (
    <div className={`space-y-4 transition-opacity ${loading ? 'opacity-60' : ''}`}>
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h2 className="text-base font-semibold text-gray-900">Click-to-WhatsApp ads</h2>
          <p className="text-xs text-gray-500">Leads who started a chat by tapping your ad.</p>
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

      {summary.unattributed > 0 && (
        <div role="alert" className="flex gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3">
          <AlertTriangle size={18} className="text-amber-600 shrink-0 mt-0.5" />
          <p className="text-sm text-amber-900">
            <b>{summary.unattributed} lead{summary.unattributed > 1 ? 's' : ''}</b> came from an ad but couldn’t be matched to a campaign.{' '}
            Connect your ad account in <Link to="/integrations" className="underline font-semibold">Integrations</Link> so ads are matched automatically.
          </p>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Tile icon={MousePointerClick} tint="bg-green-50 text-green-600" label="CTWA leads" value={summary.total} sub={`last ${days} days`} />
        <Tile icon={CalendarDays} tint="bg-indigo-50 text-indigo-600" label="Today" value={summary.today} />
        <Tile icon={Unlink} tint={summary.unattributed ? 'bg-amber-50 text-amber-600' : 'bg-gray-100 text-gray-400'} label="Not attributed"
          value={summary.unattributed} sub={summary.unattributed ? 'No campaign matched' : 'All matched'} tone={summary.unattributed ? 'text-amber-600' : 'text-gray-900'} />
      </div>

      <Card title="By campaign">
        {data.campaigns.length === 0 ? (
          <EmptyHint title="No Click-to-WhatsApp leads in this period">
            When someone taps a Click-to-WhatsApp ad and messages you, the lead shows up here with its campaign, spend and cost per lead.
          </EmptyHint>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs text-gray-500 border-b">
                <th className="py-2 pr-3">Campaign</th><th className="pr-3">Leads</th>
                <th className="pr-3"><span className="inline-flex items-center gap-1"><Flame size={12} className="text-red-400" /> Hot</span></th>
                <th className="pr-3"><span className="inline-flex items-center gap-1"><Trophy size={12} className="text-amber-500" /> Won</span></th>
                <th className="pr-3">Spend</th><th>Cost / lead</th>
              </tr></thead>
              <tbody>
                {data.campaigns.map((c, i) => (
                  <tr key={c.campaign_id || i} className="border-b last:border-0">
                    <td className="py-2.5 pr-3 font-medium text-gray-800">
                      {c.campaign_id ? <Link to={`/campaigns/${c.campaign_id}`} className="hover:underline">{c.campaign_name}</Link> : <span className="text-amber-700">{c.campaign_name}</span>}
                    </td>
                    <td className="pr-3">
                      <span className="inline-flex items-center gap-2">
                        <span className="font-semibold tabular-nums">{c.leads}</span>
                        <span className="w-16 h-1.5 rounded-full bg-gray-100 overflow-hidden" aria-hidden="true"><span className="block h-full bg-green-500" style={{ width: `${(c.leads / topLeads) * 100}%` }} /></span>
                      </span>
                    </td>
                    <td className="pr-3">{c.hot}</td><td className="pr-3">{c.won}</td>
                    <td className="pr-3">{c.spend ? formatMoney(Math.round(c.spend), c.currency) : '—'}</td>
                    <td>{c.cost_per_lead ? formatMoney(c.cost_per_lead, c.currency) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card title="Latest leads">
        {data.recent.length === 0 ? (
          <EmptyHint title="No leads yet">Your 25 most recent Click-to-WhatsApp leads will appear here.</EmptyHint>
        ) : (
          <ul className="divide-y">
            {data.recent.map(l => (
              <li key={l.id} className="flex items-center gap-3 py-2.5">
                <Avatar name={l.name} />
                <div className="min-w-0 flex-1">
                  <Link to={`/leads/${l.id}`} className="text-sm font-medium text-gray-800 hover:underline">{l.name}</Link>
                  <p className="text-xs text-gray-400 truncate">{l.campaign_name || 'No campaign'}{l.source_detail ? ` · ${l.source_detail}` : ''}</p>
                </div>
                {l.stage && <span className="hidden sm:inline text-[11px] font-medium px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 capitalize">{l.stage}</span>}
                <span className="text-xs text-gray-400 shrink-0">{fmtDateTime(l.created_at)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
};

export default ClickToWhatsAppTab;
