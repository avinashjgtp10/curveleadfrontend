import { useEffect, useState } from 'react';
import { Clock, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { callingWindow, countryName, leadZone, setCallingHours, sourceLabel } from '../../utils/leadTime.js';
import { settingsAPI } from '../../services/api';

// The workspace's calling hours (Settings → Timezone) are fetched once per page load; the clocks re-render when they arrive.
let hoursLoad = null;
function useCallingHours() {
  const [, bump] = useState(0);
  useEffect(() => {
    hoursLoad = hoursLoad || settingsAPI.get().then(({ data }) => setCallingHours(data.settings?.calling_hours_start, data.settings?.calling_hours_end)).catch(() => { hoursLoad = null; });
    let live = true;
    hoursLoad.then(() => { if (live) bump(n => n + 1); });
    return () => { live = false; };
  }, []);
}

// Re-renders every `ms` so a clock left open stays right.
export function useNow(ms = 30000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), ms); return () => clearInterval(t); }, [ms]);
  return now;
}

const TONE = {
  ok: { dot: 'bg-green-500', box: 'bg-green-50 border-green-200 text-green-800', Icon: CheckCircle2 },
  early: { dot: 'bg-amber-500', box: 'bg-amber-50 border-amber-200 text-amber-900', Icon: AlertTriangle },
  late: { dot: 'bg-amber-500', box: 'bg-amber-50 border-amber-200 text-amber-900', Icon: AlertTriangle },
};

// Compact: "🕒 3:00 AM EST" with a green/amber dot for the 9-6 calling window. The tooltip names the zone and where it came from.
export function LeadClockChip({ lead, className = '' }) {
  const now = useNow();
  useCallingHours();
  const w = callingWindow(lead, now);
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs text-gray-600 ${className}`}
      title={`${w.zone.timezone} · ${sourceLabel(w.zone)}${w.zone.fallback ? ' (lead location unknown)' : ''}\n${w.message}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${TONE[w.status].dot}`} aria-hidden />
      <Clock size={12} aria-hidden /> <span className="font-medium">{w.localTime}</span>
      <span className="text-gray-400">local{w.zone.fallback ? ' (workspace)' : ''}</span>
    </span>
  );
}

// The lead's country, zone, local time and whether now is a good time to call. Advisory: it never blocks the call.
export default function LeadClock({ lead }) {
  const now = useNow();
  useCallingHours();
  const w = callingWindow(lead, now);
  const { zone } = w;
  const iso = zone.country || lead?.country || null;
  const tone = TONE[w.status];
  return (
    <div className="space-y-2" aria-live="polite">
      <dl className="text-sm space-y-1.5">
        <div className="flex justify-between gap-3"><dt className="text-gray-500">Lead</dt><dd className="font-medium text-right">{lead?.name}</dd></div>
        <div className="flex justify-between gap-3"><dt className="text-gray-500">Country</dt>
          <dd className="font-medium text-right">{iso ? countryName(iso) : 'Not known'}</dd></div>
        <div className="flex justify-between gap-3"><dt className="text-gray-500">Timezone</dt>
          <dd className="font-medium text-right">{zone.timezone}<span className="text-gray-400 font-normal"> ({zone.abbreviation})</span></dd></div>
        <div className="flex justify-between gap-3"><dt className="text-gray-500">Local time</dt><dd className="font-semibold text-right">{w.localTime}</dd></div>
      </dl>
      {zone.fallback && <p className="text-[11px] text-gray-500">The lead’s location isn’t known, so your workspace timezone is shown. Add a country or state to the lead for an exact local time.</p>}
      <p className={`text-xs rounded-lg border px-2.5 py-1.5 flex items-start gap-1.5 ${tone.box}`}>
        <tone.Icon size={13} className="mt-0.5 shrink-0" aria-hidden /> <span>{w.message}{w.ok ? '' : ' — you can still call.'}</span>
      </p>
    </div>
  );
}
export { leadZone };
