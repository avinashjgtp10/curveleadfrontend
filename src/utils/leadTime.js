// A lead's own time. The API attaches `lead_timezone` ({ timezone, abbreviation, source, country, fallback }) to every lead,
// follow-up and call it returns; the zone comes from the lead's saved zone, then city/state/location, country, phone country,
// and finally the workspace zone (fallback: true). Timestamps stay UTC; this only changes how they are shown.
// The workspace zone itself (Settings) is untouched and is used here only as that last fallback.
import { formatDateTime, parseTimestamp, getWorkspaceTimezone } from './dateTime.js';

// Zones where Intl would print "GMT+5:30" instead of the abbreviation people use. Keep in sync with the API's utils/timezoneData.js.
const ABBREVIATIONS = {
  'Asia/Kolkata': 'IST', 'Asia/Dubai': 'GST', 'Asia/Muscat': 'GST', 'Asia/Singapore': 'SGT', 'Asia/Riyadh': 'AST', 'Asia/Qatar': 'AST',
  'Asia/Kuwait': 'AST', 'Asia/Bahrain': 'AST', 'Asia/Karachi': 'PKT', 'Asia/Dhaka': 'BST', 'Asia/Colombo': 'IST', 'Asia/Kathmandu': 'NPT',
  'Asia/Kuala_Lumpur': 'MYT', 'Asia/Bangkok': 'ICT', 'Asia/Ho_Chi_Minh': 'ICT', 'Asia/Manila': 'PHT', 'Asia/Hong_Kong': 'HKT',
  'Asia/Tokyo': 'JST', 'Asia/Seoul': 'KST', 'Asia/Shanghai': 'CST', 'Africa/Johannesburg': 'SAST', 'Africa/Nairobi': 'EAT',
  'Africa/Lagos': 'WAT', 'Africa/Cairo': 'EET', 'Europe/Istanbul': 'TRT', 'Pacific/Honolulu': 'HST',
};

export const validZone = (tz) => { try { return typeof tz === 'string' && !!tz && !!new Intl.DateTimeFormat('en', { timeZone: tz }); } catch { return false; } };

// "IST", "GST", "EST"/"EDT" (follows daylight saving for that date).
export function zoneAbbreviation(timezone, at = new Date()) {
  if (ABBREVIATIONS[timezone]) return ABBREVIATIONS[timezone];
  try {
    const locale = timezone.startsWith('Australia/') ? 'en-AU' : /^(Europe|Atlantic)\//.test(timezone) ? 'en-GB' : 'en-US';
    return new Intl.DateTimeFormat(locale, { timeZone: timezone, timeZoneName: 'short' }).formatToParts(at).find(p => p.type === 'timeZoneName')?.value || timezone;
  } catch { return timezone; }
}

// { timezone, abbreviation, source, country, fallback } for a lead (or a follow-up/call that carries lead_timezone).
export function leadZone(lead, at = new Date()) {
  const z = lead?.lead_timezone;
  if (z && validZone(z.timezone)) return { timezone: z.timezone, abbreviation: zoneAbbreviation(z.timezone, at), source: z.source, country: z.country || null, fallback: !!z.fallback };
  const timezone = getWorkspaceTimezone();
  return { timezone, abbreviation: zoneAbbreviation(timezone, at), source: 'organization', country: null, fallback: true };
}

// "1 Dec 2026, 1:30 PM IST". `options` are the same Intl options formatDateTime takes; the abbreviation is added after.
// { zone: false } leaves the abbreviation off where the surrounding screen already names it (e.g. times inside a chat thread).
export function formatLeadTime(value, lead, options = {}, { zone: showZone = true } = {}) {
  const date = parseTimestamp(value);
  if (!date) return 'No date';
  const zone = leadZone(lead, date);
  const text = formatDateTime(date, zone.timezone, options);
  return showZone ? `${text} ${zone.abbreviation}` : text;
}

// Same, without the date part: "1:30 PM IST".
export const formatLeadClock = (value, lead) =>
  formatLeadTime(value, lead, { dateStyle: undefined, timeStyle: undefined, hour: 'numeric', minute: '2-digit' });

export const SOURCE_LABELS = {
  saved: 'Saved timezone', location: 'From city / location', region: 'From state / region', country: 'From country',
  phone: 'From phone country code', organization: 'Workspace timezone',
};
export const sourceLabel = (zone) => SOURCE_LABELS[zone?.source] || SOURCE_LABELS.organization;

export const countryFlag = (iso) => (/^[A-Z]{2}$/.test(iso || '') ? String.fromCodePoint(...[...iso].map(c => 0x1f1e6 + c.charCodeAt(0) - 65)) : '');
export function countryName(iso) {
  if (!iso) return '';
  try { return new Intl.DisplayNames(['en'], { type: 'region' }).of(iso) || iso; } catch { return iso; }
}

const minutesIn = (timezone, date) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: timezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(date).map(x => [x.type, x.value]));
  return Number(p.hour) * 60 + Number(p.minute);
};

export const CALLING_HOURS = { start: 9 * 60, end: 18 * 60 }; // default 9:00 AM - 6:00 PM, in the LEAD's local time
let callingHours = CALLING_HOURS;
const toMinutes = (hhmm, fallback) => { const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm || ''); return m ? Number(m[1]) * 60 + Number(m[2]) : fallback; };
// Workspace choice (Settings → Timezone), e.g. ('09:00', '18:00'). Anything unreadable keeps the 9-6 default.
export function setCallingHours(start, end) {
  const s = toMinutes(start, CALLING_HOURS.start), e = toMinutes(end, CALLING_HOURS.end);
  callingHours = s < e ? { start: s, end: e } : CALLING_HOURS;
}
export const getCallingHours = () => callingHours;
const hourLabel = (mins) => `${((Math.floor(mins / 60) + 11) % 12) + 1}:${String(mins % 60).padStart(2, '0')} ${mins < 720 ? 'AM' : 'PM'}`;

// Is it a good time to call? Judged in the lead's zone, never the agent's. Advisory only: it never blocks a call.
// status: 'ok' | 'early' | 'late'.
export function callingWindow(lead, now = new Date(), hours = callingHours) {
  const zone = leadZone(lead, now);
  const mins = minutesIn(zone.timezone, now);
  const status = mins < hours.start ? 'early' : mins >= hours.end ? 'late' : 'ok';
  const range = `${hourLabel(hours.start)} – ${hourLabel(hours.end)} ${zone.abbreviation}`;
  return {
    status, ok: status === 'ok', zone, range,
    localTime: formatLeadClock(now, lead),
    message: status === 'ok' ? `Within recommended calling hours (${range})` : `Outside recommended calling hours (${range})`,
  };
}

// Timezones to offer once a lead's country is chosen. Single-zone countries have one; big countries list their zones.
const MULTI = {
  US: [['America/New_York', 'Eastern'], ['America/Chicago', 'Central'], ['America/Denver', 'Mountain'], ['America/Phoenix', 'Arizona'],
    ['America/Los_Angeles', 'Pacific'], ['America/Anchorage', 'Alaska'], ['Pacific/Honolulu', 'Hawaii']],
  CA: [['America/St_Johns', 'Newfoundland'], ['America/Halifax', 'Atlantic'], ['America/Toronto', 'Eastern'], ['America/Winnipeg', 'Central'],
    ['America/Edmonton', 'Mountain'], ['America/Vancouver', 'Pacific']],
  AU: [['Australia/Sydney', 'Sydney / Melbourne'], ['Australia/Brisbane', 'Brisbane'], ['Australia/Adelaide', 'Adelaide'], ['Australia/Darwin', 'Darwin'], ['Australia/Perth', 'Perth']],
  BR: [['America/Sao_Paulo', 'Brasília'], ['America/Manaus', 'Amazon']],
  MX: [['America/Mexico_City', 'Central'], ['America/Tijuana', 'Pacific']],
  RU: [['Europe/Moscow', 'Moscow'], ['Asia/Yekaterinburg', 'Yekaterinburg'], ['Asia/Novosibirsk', 'Novosibirsk'], ['Asia/Vladivostok', 'Vladivostok']],
  ID: [['Asia/Jakarta', 'Western (Jakarta)'], ['Asia/Makassar', 'Central'], ['Asia/Jayapura', 'Eastern']],
};
const SINGLE = { IN: 'Asia/Kolkata', AE: 'Asia/Dubai', SG: 'Asia/Singapore', GB: 'Europe/London', IE: 'Europe/Dublin', SA: 'Asia/Riyadh', QA: 'Asia/Qatar',
  KW: 'Asia/Kuwait', BH: 'Asia/Bahrain', OM: 'Asia/Muscat', PK: 'Asia/Karachi', BD: 'Asia/Dhaka', LK: 'Asia/Colombo', NP: 'Asia/Kathmandu',
  MY: 'Asia/Kuala_Lumpur', TH: 'Asia/Bangkok', VN: 'Asia/Ho_Chi_Minh', PH: 'Asia/Manila', HK: 'Asia/Hong_Kong', JP: 'Asia/Tokyo', KR: 'Asia/Seoul',
  CN: 'Asia/Shanghai', DE: 'Europe/Berlin', FR: 'Europe/Paris', NL: 'Europe/Amsterdam', IT: 'Europe/Rome', ES: 'Europe/Madrid', CH: 'Europe/Zurich',
  BE: 'Europe/Brussels', AT: 'Europe/Vienna', SE: 'Europe/Stockholm', NO: 'Europe/Oslo', DK: 'Europe/Copenhagen', PL: 'Europe/Warsaw',
  ZA: 'Africa/Johannesburg', KE: 'Africa/Nairobi', NG: 'Africa/Lagos', EG: 'Africa/Cairo', TR: 'Europe/Istanbul', NZ: 'Pacific/Auckland', IL: 'Asia/Jerusalem' };

// [{ value, label }] for a country, or null when we have no list (then any zone may be typed).
export function zonesForCountry(iso, at = new Date()) {
  const label = (tz, name) => `${name ? `${name} · ` : ''}${tz.replace(/_/g, ' ')} (${zoneAbbreviation(tz, at)})`;
  if (MULTI[iso]) return MULTI[iso].map(([tz, name]) => ({ value: tz, label: label(tz, name) }));
  if (SINGLE[iso]) return [{ value: SINGLE[iso], label: label(SINGLE[iso]) }];
  return null;
}
