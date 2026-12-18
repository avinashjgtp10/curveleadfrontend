import { useEffect, useState } from 'react';
import { Users, Activity, CheckCircle2, XCircle } from 'lucide-react';
import PageHeader from '../components/ui/PageHeader';
import StatCard from '../components/ui/StatCard';
import EmptyState from '../../components/ui/EmptyState';
import { superAdminAPI } from '../../services/api';

const SuperAdminLeadsPage = () => {
  const [total, setTotal] = useState(0);
  const [summary, setSummary] = useState({ totals: { total: 0, active: 0, converted: 0, lost: 0 }, organizations: [], users: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    superAdminAPI.getLeadsSummary().then(({ data }) => setSummary(data)).catch((e) => { console.error(e); setError(true); });
    superAdminAPI.getLeads({ page: 1, limit: 1 })
      .then(({ data }) => setTotal(data.total || 0))
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  const { totals } = summary;

  return (
    <div className="max-w-7xl mx-auto space-y-4">
      <PageHeader title="Leads" subtitle="View lead counts across every organization on the platform." />

      {error && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">Could not load the lead summary, so the figures below may be incomplete.</div>}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Total Leads" value={totals.total} icon={Users} cls="bg-indigo-50 text-indigo-600" />
        <StatCard label="Active Leads" value={totals.active} icon={Activity} cls="bg-emerald-50 text-emerald-600" />
        <StatCard label="Converted Leads" value={totals.converted} icon={CheckCircle2} cls="bg-violet-50 text-violet-600" />
        <StatCard label="Lost Leads" value={totals.lost} icon={XCircle} cls="bg-red-50 text-red-600" />
      </div>

      <div className="bg-white rounded-2xl border">
        <div className="px-5 py-6 flex items-center justify-between gap-4">
          <div>
            <h3 className="font-semibold text-gray-900">Total lead count</h3>
            <p className="text-sm text-gray-500 mt-1">Across all organizations</p>
          </div>
          <p className="text-2xl font-semibold text-indigo-600" aria-live="polite">
            {loading ? '…' : total.toLocaleString()}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white rounded-2xl border">
          <div className="px-4 py-3 border-b"><h3 className="font-semibold text-gray-900">Organization Lead Summary</h3></div>
          <div className="overflow-x-auto max-h-80 overflow-y-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-[11px] text-gray-400 uppercase border-b">
                  <th className="text-left px-4 py-3 font-semibold">Organization</th>
                  <th className="text-right px-4 py-3 font-semibold">Total</th>
                  <th className="text-right px-4 py-3 font-semibold">Active</th>
                  <th className="text-right px-4 py-3 font-semibold">Converted</th>
                  <th className="text-right px-4 py-3 font-semibold">Lost</th>
                </tr>
              </thead>
              <tbody>
                {summary.organizations.map(o => (
                  <tr key={o.id} className="border-b last:border-0 hover:bg-gray-50">
                    <td className="px-4 py-2.5 font-medium text-gray-800">{o.name}</td>
                    <td className="px-4 py-2.5 text-right text-gray-600">{o.total}</td>
                    <td className="px-4 py-2.5 text-right text-gray-600">{o.active}</td>
                    <td className="px-4 py-2.5 text-right text-gray-600">{o.converted}</td>
                    <td className="px-4 py-2.5 text-right text-gray-600">{o.lost}</td>
                  </tr>
                ))}
                {!summary.organizations.length && <tr><td colSpan={5}><EmptyState message="No organizations yet." /></td></tr>}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white rounded-2xl border">
          <div className="px-4 py-3 border-b"><h3 className="font-semibold text-gray-900">User Lead Summary</h3></div>
          <div className="overflow-x-auto max-h-80 overflow-y-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-[11px] text-gray-400 uppercase border-b">
                  <th className="text-left px-4 py-3 font-semibold">User</th>
                  <th className="text-left px-4 py-3 font-semibold">Organization</th>
                  <th className="text-left px-4 py-3 font-semibold">Role</th>
                  <th className="text-right px-4 py-3 font-semibold">Leads</th>
                </tr>
              </thead>
              <tbody>
                {summary.users.map(u => (
                  <tr key={u.id} className="border-b last:border-0 hover:bg-gray-50">
                    <td className="px-4 py-2.5 font-medium text-gray-800">{u.name}</td>
                    <td className="px-4 py-2.5 text-gray-500">{u.tenant_name || '—'}</td>
                    <td className="px-4 py-2.5 text-gray-500 capitalize">{u.role || '—'}</td>
                    <td className="px-4 py-2.5 text-right text-gray-600">{u.leads}</td>
                  </tr>
                ))}
                {!summary.users.length && <tr><td colSpan={4}><EmptyState message="No assigned leads yet." /></td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      </div>

    </div>
  );
};

export default SuperAdminLeadsPage;
