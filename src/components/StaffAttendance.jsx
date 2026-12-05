import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Download, Info, LogIn, LogOut, Settings } from 'lucide-react';
import { attendanceAPI } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from './ui/Toast';

const PAGE_SIZE = 5;
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const AVATAR_TONES = ['bg-indigo-100 text-indigo-700', 'bg-pink-100 text-pink-700', 'bg-rose-100 text-rose-700', 'bg-emerald-100 text-emerald-700', 'bg-sky-100 text-sky-700'];

// Calendar date in the browser's own timezone (toISOString would give the UTC date, which is yesterday early in the morning in India).
const isoLocal = (d) => d.toLocaleDateString('en-CA');
const todayISO = () => isoLocal(new Date());
const weekAgoISO = () => { const d = new Date(); d.setDate(d.getDate() - 6); return isoLocal(d); };

// "2026-12-01" -> { date: "01 Dec 2026", dow: "Tue" } (parsed as UTC so the day never shifts)
const fmtDate = (iso) => {
  const d = new Date(`${String(iso).slice(0, 10)}T00:00:00Z`);
  if (isNaN(d)) return { date: '—', dow: '' };
  return {
    date: d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }),
    dow: d.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' }),
  };
};
const fmtTime = (v) => (v ? new Date(v).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : '—');
const fmtHours = (mins) => {
  if (mins == null) return '—';
  const h = Math.floor(mins / 60), m = mins % 60;
  return m ? `${h}h ${m}m` : `${h}h`;
};

const StaffAttendance = ({ staff = [] }) => {
  const toast = useToast();
  const { user } = useAuth();
  const [myToday, setMyToday] = useState(null);
  const [punching, setPunching] = useState(false);
  const [from, setFrom] = useState(weekAgoISO());
  const [to, setTo] = useState(todayISO());
  const [staffId, setStaffId] = useState('');
  const [page, setPage] = useState(1);
  const [records, setRecords] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [weeklyOff, setWeeklyOff] = useState([]);
  const [offDay, setOffDay] = useState('Monday');
  const [saving, setSaving] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    attendanceAPI.list({ from, to, staff_id: staffId || undefined, page, limit: PAGE_SIZE })
      .then(({ data }) => { if (!cancelled) { setRecords(data.records || []); setTotal(data.total || 0); } })
      .catch(() => { if (!cancelled) { setRecords([]); setTotal(0); toast.error('Failed to load attendance'); } })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [from, to, staffId, page, reloadKey]);

  // Today's record for the logged-in user, to decide between Check in / Check out.
  useEffect(() => {
    if (!user?.id) return;
    const d = todayISO();
    attendanceAPI.list({ from: d, to: d, staff_id: user.id, limit: 1 })
      .then(({ data }) => setMyToday(data.records?.[0] || {}))
      .catch(() => setMyToday(null));
  }, [user?.id, reloadKey]);

  const punch = async (kind) => {
    setPunching(true);
    try {
      await (kind === 'in' ? attendanceAPI.checkIn() : attendanceAPI.checkOut());
      toast.success(kind === 'in' ? 'Checked in' : 'Checked out');
      setReloadKey(k => k + 1);
    } catch (e) { toast.error(e.response?.data?.error || 'Could not record attendance'); }
    finally { setPunching(false); }
  };

  const loadWeeklyOff = () =>
    attendanceAPI.getWeeklyOff().then(({ data }) => setWeeklyOff(data.settings || [])).catch(() => {});
  useEffect(() => { loadWeeklyOff(); }, []);

  // Show the saved day for the chosen staff member in the dropdown.
  useEffect(() => {
    const saved = weeklyOff.find(w => String(w.staff_id) === String(staffId))?.day;
    if (staffId && saved) setOffDay(saved);
  }, [staffId, weeklyOff]);

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const first = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const last = Math.min(page * PAGE_SIZE, total);
  const staffById = useMemo(() => Object.fromEntries(staff.map((s, i) => [String(s.id), i])), [staff]);

  const changeFilter = (setter) => (e) => { setter(e.target.value); setPage(1); };

  const handleExport = async () => {
    setExporting(true);
    try {
      const { data } = await attendanceAPI.export({ from, to, staff_id: staffId || undefined });
      const url = URL.createObjectURL(data);
      const a = document.createElement('a');
      a.href = url; a.download = `attendance_${from}_to_${to}.csv`; a.click();
      URL.revokeObjectURL(url);
    } catch { toast.error('Failed to export report'); }
    finally { setExporting(false); }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await attendanceAPI.setWeeklyOff({ day: offDay, staff_id: staffId || undefined });
      toast.success(staffId ? 'Weekly off saved' : 'Weekly off saved for all staff');
      loadWeeklyOff();
      setPage(1);
      setReloadKey(k => k + 1); // weekly-off days in the sheet may have changed
    } catch (e) { toast.error(e.response?.data?.error || 'Failed to save weekly off'); }
    finally { setSaving(false); }
  };

  const inputCls = 'border rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-brand-200';

  return (
    <div className="space-y-5">
      {myToday && (
        <div className="bg-white rounded-2xl border p-4 flex items-center justify-between gap-3 flex-wrap">
          <div>
            <p className="text-sm font-semibold text-gray-800">Your attendance today</p>
            <p className="text-xs text-gray-500">
              {!myToday.check_in ? 'You have not checked in yet.'
                : !myToday.check_out ? `Checked in at ${fmtTime(myToday.check_in)}.`
                : `Checked in ${fmtTime(myToday.check_in)} · out ${fmtTime(myToday.check_out)} · ${fmtHours(myToday.total_minutes)}`}
            </p>
          </div>
          {!myToday.check_in ? (
            <button onClick={() => punch('in')} disabled={punching} className="flex items-center gap-1.5 px-4 py-2 bg-emerald-600 text-white rounded-lg text-sm font-semibold hover:bg-emerald-700 disabled:opacity-50"><LogIn size={15} /> Check in</button>
          ) : !myToday.check_out ? (
            <button onClick={() => punch('out')} disabled={punching} className="flex items-center gap-1.5 px-4 py-2 bg-rose-600 text-white rounded-lg text-sm font-semibold hover:bg-rose-700 disabled:opacity-50"><LogOut size={15} /> Check out</button>
          ) : <span className="text-xs font-medium px-3 py-1 rounded-full bg-emerald-50 text-emerald-700">Done for today</span>}
        </div>
      )}
      <div className="bg-white rounded-2xl border p-5 space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <h2 className="font-semibold flex items-center gap-2"><CalendarDays size={16} className="text-brand-600" /> Attendance Sheet</h2>
          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-1.5">
              <input type="date" value={from} max={to} onChange={changeFilter(setFrom)} className={inputCls} />
              <span className="text-xs text-gray-400">to</span>
              <input type="date" value={to} min={from} onChange={changeFilter(setTo)} className={inputCls} />
            </div>
            <select value={staffId} onChange={changeFilter(setStaffId)} className={inputCls}>
              <option value="">All Staff</option>
              {staff.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <button onClick={handleExport} disabled={exporting}
              className="flex items-center gap-1.5 px-3 py-2 border border-brand-300 text-brand-600 rounded-lg text-sm font-medium hover:bg-brand-50 disabled:opacity-50">
              <Download size={14} /> {exporting ? 'Exporting…' : 'Export Report'}
            </button>
          </div>
        </div>

        <div className="overflow-x-auto border rounded-xl">
          <table className="w-full text-sm">
            <thead className="bg-brand-50/60 text-left text-xs font-semibold text-gray-600">
              <tr>
                {['Staff', 'Date', 'Check-in', 'Check-out', 'Total Working Hours', 'Weekly Off'].map(h => <th key={h} className="px-4 py-3">{h}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y">
              {loading ? (
                <tr><td colSpan={6} className="px-4 py-10 text-center text-gray-400">Loading…</td></tr>
              ) : records.length === 0 ? (
                <tr><td colSpan={6} className="px-4 py-10 text-center text-gray-400">No attendance records for this period.</td></tr>
              ) : records.map(r => {
                const d = fmtDate(r.date);
                const tone = AVATAR_TONES[(staffById[String(r.staff_id)] ?? 0) % AVATAR_TONES.length];
                return (
                  <tr key={r.id || `${r.staff_id}-${r.date}`}>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <span className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-semibold ${tone}`}>{(r.staff_name || '?')[0].toUpperCase()}</span>
                        <span className="font-medium text-gray-800">{r.staff_name}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3"><div className="text-gray-800">{d.date}</div><div className="text-[11px] text-gray-400">({d.dow})</div></td>
                    <td className="px-4 py-3 text-gray-700">{r.is_weekly_off ? '—' : fmtTime(r.check_in)}</td>
                    <td className="px-4 py-3 text-gray-700">{r.is_weekly_off ? '—' : fmtTime(r.check_out)}</td>
                    <td className="px-4 py-3 text-gray-700">{r.is_weekly_off ? '—' : fmtHours(r.total_minutes)}</td>
                    <td className="px-4 py-3">
                      <span className={`inline-block min-w-[72px] text-center text-xs font-medium px-3 py-1 rounded-full ${r.is_weekly_off ? 'bg-purple-100 text-purple-700' : 'bg-gray-100 text-gray-500'}`}>
                        {r.is_weekly_off ? 'Weekly Off' : '—'}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between flex-wrap gap-2 text-xs text-gray-500">
          <span>Showing {first} – {last} of {total} records</span>
          <div className="flex items-center gap-1">
            <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1} className="p-1.5 border rounded-md disabled:opacity-40"><ChevronLeft size={14} /></button>
            {Array.from({ length: pages }, (_, i) => i + 1).slice(Math.max(0, page - 3), Math.max(0, page - 3) + 5).map(n => (
              <button key={n} onClick={() => setPage(n)}
                className={`w-7 h-7 rounded-md border text-xs font-medium ${n === page ? 'bg-brand-600 border-brand-600 text-white' : 'hover:bg-gray-50'}`}>{n}</button>
            ))}
            <button onClick={() => setPage(p => Math.min(pages, p + 1))} disabled={page >= pages} className="p-1.5 border rounded-md disabled:opacity-40"><ChevronRight size={14} /></button>
          </div>
        </div>
      </div>

      <div className="bg-white rounded-2xl border p-5">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="space-y-2">
            <h2 className="font-semibold flex items-center gap-2"><Settings size={16} className="text-brand-600" /> Weekly Off Settings</h2>
            <div className="flex items-center gap-3 flex-wrap text-sm text-gray-600">
              <span>Select Weekly Off Day for {staffId ? staff.find(s => String(s.id) === String(staffId))?.name || 'Staff' : 'Staff'}</span>
              <select value={offDay} onChange={e => setOffDay(e.target.value)} className={inputCls}>
                {DAYS.map(d => <option key={d}>{d}</option>)}
              </select>
            </div>
            <p className="text-xs text-gray-500 flex items-center gap-1.5"><Info size={13} /> Selected day will be marked as Weekly Off in attendance sheet.{!staffId && ' Applies to all staff — pick a person above to set it for one member.'}</p>
          </div>
          <button onClick={handleSave} disabled={saving}
            className="px-5 py-2 bg-brand-600 text-white rounded-lg text-sm font-semibold hover:bg-brand-700 disabled:opacity-50">
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default StaffAttendance;
