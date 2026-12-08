import test from 'node:test';
import assert from 'node:assert/strict';
import { setWorkspaceTimezone } from '../src/utils/dateTime.js';
import { leadZone, formatLeadTime, formatLeadClock, callingWindow, zoneAbbreviation, countryFlag } from '../src/utils/leadTime.js';

const lead = (timezone, extra = {}) => ({ lead_timezone: { timezone, source: 'region', country: 'US', fallback: false, ...extra } });

test('a lead is shown in its own zone with the abbreviation beside the time', () => {
  process.env.TZ = 'Asia/Kolkata';
  setWorkspaceTimezone('Asia/Kolkata');
  const t = '2026-12-01T08:00:00Z'; // 1:30 PM in India
  assert.match(formatLeadTime(t, lead('Asia/Kolkata')), /1:30\s?pm IST$/i);
  assert.match(formatLeadTime(t, lead('Asia/Dubai')), /12:00\s?pm GST$/i);
  assert.match(formatLeadTime(t, lead('America/New_York')), /3:00\s?am EST$/i);
  assert.match(formatLeadTime(t, lead('America/Los_Angeles')), /12:00\s?am PST$/i);
  assert.match(formatLeadClock(t, lead('America/Chicago')), /2:00\s?am CST$/i);
});

test('daylight saving is applied per date', () => {
  assert.equal(zoneAbbreviation('America/New_York', new Date('2026-07-01T12:00:00Z')), 'EDT');
  assert.equal(zoneAbbreviation('America/New_York', new Date('2026-12-01T12:00:00Z')), 'EST');
  assert.match(formatLeadTime('2026-07-01T12:00:00Z', lead('America/New_York')), /EDT$/);
});

test('without a lead zone the workspace zone is used and flagged as a fallback', () => {
  setWorkspaceTimezone('Asia/Dubai');
  const z = leadZone({ name: 'x' });
  assert.deepEqual([z.timezone, z.abbreviation, z.fallback, z.source], ['Asia/Dubai', 'GST', true, 'organization']);
  assert.equal(leadZone(lead('America/Chicago')).fallback, false);
  assert.equal(formatLeadTime(null, lead('Asia/Kolkata')), 'No date');
  setWorkspaceTimezone('Asia/Kolkata');
});

test('calling hours are judged in the lead\'s zone, not the agent\'s', () => {
  const now = new Date('2026-12-01T08:00:00Z'); // 1:30 PM IST, 3:00 AM EST
  assert.equal(callingWindow(lead('Asia/Kolkata'), now).status, 'ok');
  const ny = callingWindow(lead('America/New_York'), now);
  assert.equal(ny.status, 'early');
  assert.match(ny.localTime, /3:00\s?am EST$/i);
  assert.match(ny.message, /Outside recommended calling hours \(9:00 AM – 6:00 PM EST\)/);
  assert.equal(callingWindow(lead('Asia/Kolkata'), new Date('2026-12-01T13:00:00Z')).status, 'late'); // 6:30 PM IST
  assert.equal(callingWindow(lead('Asia/Kolkata'), new Date('2026-12-01T12:30:00Z')).status, 'late'); // 6:00 PM is already outside
  assert.equal(callingWindow(lead('Asia/Kolkata'), new Date('2026-12-01T03:30:00Z')).status, 'ok');   // 9:00 AM is inside
});

test('country flags', () => {
  assert.equal(countryFlag('US'), '🇺🇸');
  assert.equal(countryFlag('x'), '');
});

import { zonesForCountry } from '../src/utils/leadTime.js';
test('timezone choices follow the country', () => {
  assert.deepEqual(zonesForCountry('IN').map(z => z.value), ['Asia/Kolkata']);
  assert.deepEqual(zonesForCountry('US').map(z => z.value).slice(0, 3), ['America/New_York', 'America/Chicago', 'America/Denver']);
  assert.match(zonesForCountry('US', new Date('2026-12-01T12:00:00Z'))[1].label, /Central · America\/Chicago \(CST\)/);
  assert.equal(zonesForCountry('ZZ'), null);
});
