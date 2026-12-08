import { useEffect, useState } from 'react';
import { Globe, Clock, Info } from 'lucide-react';
import { settingsAPI } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from './ui/Toast';
import { COUNTRIES, timezones } from '../utils/locale';
import { setCallingHours, zoneAbbreviation } from '../utils/leadTime.js';

const inputCls = 'px-3 py-2 border rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-brand-300';
const STEPS = [
  ['The lead’s saved timezone', 'set on the lead (Edit lead → Timezone)'],
  ['The lead’s city, state or address', 'e.g. Austin, TX → Central time'],
  ['The lead’s country', 'only for countries with a single timezone'],
  ['The phone number’s country code', 'a fallback hint; never used for the US or other multi-zone countries'],
  ['This workspace timezone', 'last resort, and clearly marked when used'],
];

// Settings → Timezone: the workspace timezone, the recommended calling hours, and how a lead's own zone is chosen.
export default function TimezoneSettings() {
  const toast = useToast();
  const { refreshProfile, applyWorkspaceLocale } = useAuth();
  const [form, setForm] = useState(null);
  const [saved, setSaved] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    settingsAPI.get().then(({ data }) => {
      const s = data.settings || {};
      const v = { country: s.country || 'IN', timezone: s.timezone || 'Asia/Kolkata', calling_hours_start: s.calling_hours_start || '09:00', calling_hours_end: s.calling_hours_end || '18:00' };
      setForm(v); setSaved(v);
    }).catch(() => toast.error('Could not load timezone settings'));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (!form) return <div className="h-32 flex items-center justify-center"><div className="w-6 h-6 border-2 border-brand-200 border-t-brand-600 rounded-full animate-spin" /></div>;

  const dirty = JSON.stringify(form) !== JSON.stringify(saved);
  const countryZone = COUNTRIES.find(c => c[0] === form.country)?.[3];
  const save = async () => {
    if (form.calling_hours_start >= form.calling_hours_end) return toast.error('Calling hours must start before they end.');
    setSaving(true);
    try {
      await settingsAPI.update({ timezone: form.timezone, calling_hours_start: form.calling_hours_start, calling_hours_end: form.calling_hours_end });
      setCallingHours(form.calling_hours_start, form.calling_hours_end);
      setSaved(form);
      if (form.timezone !== saved.timezone) await refreshProfile?.()?.then?.(() => applyWorkspaceLocale?.({ timezone: form.timezone }));
      toast.success('Timezone settings saved');
    } catch (e) { toast.error(e.response?.data?.error || 'Failed to save'); }
    finally { setSaving(false); }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-semibold flex items-center gap-2"><Globe size={16} className="text-brand-600" /> Timezone</h2>
        <p className="text-xs text-gray-500">Every lead is shown in its own local time. These settings cover your workspace and the calling window.</p>
      </div>

      <section className="space-y-2">
        <label className="block text-sm font-medium text-gray-700">Workspace timezone</label>
        <div className="flex items-center gap-2 flex-wrap">
          <select value={form.timezone} onChange={e => setForm({ ...form, timezone: e.target.value })} className={`${inputCls} min-w-[260px]`}>
            {[...new Set([form.timezone, countryZone, ...timezones()].filter(Boolean))].map(tz => <option key={tz} value={tz}>{tz.replace(/_/g, ' ')} ({zoneAbbreviation(tz)})</option>)}
          </select>
          {countryZone && countryZone !== form.timezone && (
            <button type="button" onClick={() => setForm({ ...form, timezone: countryZone })} className="text-xs text-brand-600 hover:underline">Use {countryZone.replace(/_/g, ' ')} (your country’s usual zone)</button>
          )}
        </div>
        <p className="text-[11px] text-gray-400">Used for your team’s schedules, reminders and reports. It is never changed by individual leads, and is used for a lead only when that lead’s own zone can’t be worked out.</p>
      </section>

      <section className="space-y-2">
        <label className="block text-sm font-medium text-gray-700 flex items-center gap-1.5"><Clock size={14} /> Recommended calling hours</label>
        <div className="flex items-center gap-2">
          <input type="time" value={form.calling_hours_start} onChange={e => setForm({ ...form, calling_hours_start: e.target.value })} className={inputCls} />
          <span className="text-sm text-gray-500">to</span>
          <input type="time" value={form.calling_hours_end} onChange={e => setForm({ ...form, calling_hours_end: e.target.value })} className={inputCls} />
        </div>
        <p className="text-[11px] text-gray-400">Judged in the <b>lead’s</b> local time, not yours. Outside these hours the call screen shows a warning; it never blocks the call.</p>
      </section>

      <div className="flex items-center gap-3">
        <button onClick={save} disabled={!dirty || saving} className="px-5 py-2 bg-brand-600 text-white rounded-lg text-sm font-semibold hover:bg-brand-700 disabled:opacity-50">{saving ? 'Saving…' : 'Save'}</button>
        {dirty && <button onClick={() => setForm(saved)} className="text-sm text-gray-500 hover:text-gray-700">Discard</button>}
      </div>

      <section className="border-t pt-4">
        <p className="text-sm font-medium text-gray-700 flex items-center gap-1.5 mb-2"><Info size={14} /> How a lead’s timezone is chosen</p>
        <ol className="space-y-1 text-sm text-gray-600 list-decimal list-inside">
          {STEPS.map(([t, d]) => <li key={t}>{t} <span className="text-gray-400">— {d}</span></li>)}
        </ol>
        <p className="text-[11px] text-gray-400 mt-2">Daylight saving is applied automatically. Timestamps are stored in UTC.</p>
      </section>
    </div>
  );
}
