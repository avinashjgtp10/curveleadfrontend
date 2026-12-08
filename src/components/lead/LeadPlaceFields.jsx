import { useEffect, useMemo, useState } from 'react';
import { leadAPI } from '../../services/api';
import { countryName, sourceLabel, zoneAbbreviation, zonesForCountry } from '../../utils/leadTime.js';

const COUNTRIES = ['IN', 'AE', 'US', 'GB', 'CA', 'AU', 'SG', 'SA', 'QA', 'KW', 'BH', 'OM', 'PK', 'BD', 'LK', 'NP', 'MY', 'TH', 'VN', 'PH', 'HK', 'JP', 'KR', 'CN',
  'DE', 'FR', 'NL', 'IT', 'ES', 'CH', 'BE', 'AT', 'SE', 'NO', 'DK', 'PL', 'IE', 'ZA', 'KE', 'NG', 'EG', 'TR', 'NZ', 'IL', 'BR', 'MX', 'RU', 'ID'];
const ZONES = (() => { try { return Intl.supportedValuesOf('timeZone'); } catch { return []; } })();
const inputCls = 'w-full px-3 py-2 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-300';

// Country / State / Timezone for a lead, with the zone the system works out shown live. Everything is optional: leave them
// empty and the zone comes from the city, address or phone number. `value` holds phone, location, address, country, state, timezone.
export default function LeadPlaceFields({ value, onChange, compact = false }) {
  const { phone, location, address, country, state, timezone } = value;
  const [detected, setDetected] = useState(null);
  const countries = useMemo(() => COUNTRIES.map(c => ({ code: c, name: countryName(c) })).sort((a, b) => a.name.localeCompare(b.name)), []);

  useEffect(() => {
    let live = true;
    const t = setTimeout(() => {
      leadAPI.timezonePreview({ phone, city: location, location, address, state, country, timezone })
        .then(({ data }) => { if (live) setDetected(data.lead_timezone); })
        .catch(() => { if (live) setDetected(null); });
    }, 400);
    return () => { live = false; clearTimeout(t); };
  }, [phone, location, address, state, country, timezone]);

  const set = (k) => (e) => onChange({ [k]: e.target.value });
  // The timezone choices follow the country; changing the country clears a zone that no longer belongs to it.
  const options = zonesForCountry(country);
  const onCountry = (e) => onChange({ country: e.target.value, ...(zonesForCountry(e.target.value)?.some(z => z.value === timezone) ? {} : { timezone: '' }) });
  return (
    <div className={compact ? 'space-y-2' : 'grid grid-cols-2 gap-3'}>
      <div>
        <label className="block text-xs text-gray-500 mb-1">Country</label>
        <select value={country || ''} onChange={onCountry} className={inputCls}>
          <option value="">Not set</option>
          {countries.map(c => <option key={c.code} value={c.code}>{c.name}</option>)}
        </select>
      </div>
      <div>
        <label className="block text-xs text-gray-500 mb-1">State / Region</label>
        <input value={state || ''} onChange={set('state')} placeholder="e.g. Texas, California" className={inputCls} />
      </div>
      <div className="col-span-2">
        <label className="block text-xs text-gray-500 mb-1">Timezone <span className="text-gray-400">(optional — set from the country{country ? '' : ' once chosen'})</span></label>
        {options ? (
          <select value={timezone || ''} onChange={set('timezone')} className={inputCls}>
            <option value="">{options.length === 1 ? `Auto — ${options[0].label}` : 'Auto-detect from state / city'}</option>
            {options.map(z => <option key={z.value} value={z.value}>{z.label}</option>)}
            {timezone && !options.some(z => z.value === timezone) && <option value={timezone}>{timezone}</option>}
          </select>
        ) : (<>
          <input value={timezone || ''} onChange={set('timezone')} list="lead-timezones" placeholder="Auto" className={inputCls} />
          <datalist id="lead-timezones">{ZONES.map(z => <option key={z} value={z} />)}</datalist>
        </>)}
        {detected && (
          <p className="text-[11px] text-gray-500 mt-1">
            {detected.fallback
              ? `Not enough detail to tell where this lead is — using the workspace timezone (${detected.timezone}, ${zoneAbbreviation(detected.timezone)}). Add a state or city for the exact time.`
              : `Detected: ${detected.timezone} (${zoneAbbreviation(detected.timezone)}) · ${sourceLabel(detected)}`}
          </p>
        )}
      </div>
    </div>
  );
}
