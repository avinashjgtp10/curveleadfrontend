import { parsePhoneNumberFromString, getCountryCallingCode, getCountries } from 'libphonenumber-js';

// Common countries, listed first in phone pickers; the workspace's own country is the default.
export const PHONE_COUNTRIES = ['IN', 'AE', 'SA', 'QA', 'OM', 'KW', 'BH', 'US', 'GB', 'CA', 'AU', 'SG', 'MY', 'NP', 'LK', 'BD'];

let names = null;
export const phoneCountryName = (code) => {
  try { names = names || new Intl.DisplayNames(['en'], { type: 'region' }); return names.of(code) || code; } catch { return code; }
};

// Every country with a calling code: the common ones first, then the rest A-Z by name.
export const ALL_PHONE_COUNTRIES = [
  ...PHONE_COUNTRIES,
  ...getCountries().filter(c => !PHONE_COUNTRIES.includes(c)).sort((a, b) => phoneCountryName(a).localeCompare(phoneCountryName(b))),
];

export const defaultPhoneCountry = (workspaceCountryCode) => (ALL_PHONE_COUNTRIES.includes(workspaceCountryCode) ? workspaceCountryCode : 'IN');

// Checks what was typed against the chosen country. A number starting with + uses its own country code.
// Returns { error } or { number } (E.164, e.g. +919876543210).
export function validatePhone(raw, country, { required = true } = {}) {
  const text = String(raw || '').trim();
  if (!text) return required ? { error: 'Phone number is required' } : { number: '' };
  if (/[a-z]/i.test(text)) return { error: 'Use digits only (spaces and + are fine).' };
  const parsed = parsePhoneNumberFromString(text, { defaultCountry: country });
  if (!parsed || !parsed.isValid()) {
    return { error: `That isn't a valid ${country} number. Check the digits or the country code.` };
  }
  return { number: parsed.number };
}

// Splits a stored number into the country to preselect and the digits to show in the box.
// Numbers saved before country codes existed (no +) are read against the fallback country.
export function splitPhone(stored, fallbackCountry = 'IN') {
  const text = String(stored || '').trim();
  if (!text) return { country: fallbackCountry, national: '' };
  const parsed = parsePhoneNumberFromString(text, { defaultCountry: fallbackCountry });
  if (parsed?.country && ALL_PHONE_COUNTRIES.includes(parsed.country)) return { country: parsed.country, national: parsed.nationalNumber };
  return { country: fallbackCountry, national: text.replace(/^\+/, '') };
}

// How a stored number is shown: international format for its country, e.g. +91 98765 43210. Unreadable values show as saved.
export function displayPhone(stored, fallbackCountry = 'IN') {
  const text = String(stored || '').trim();
  if (!text) return '—';
  const parsed = parsePhoneNumberFromString(text, { defaultCountry: fallbackCountry });
  return parsed?.isValid() ? parsed.formatInternational() : text;
}

export const callingCode = (country) => { try { return getCountryCallingCode(country); } catch { return ''; } };
