import test from 'node:test';
import assert from 'node:assert/strict';
import { validatePhone, splitPhone, displayPhone, defaultPhoneCountry, ALL_PHONE_COUNTRIES, PHONE_COUNTRIES } from '../src/utils/phoneField.js';

test('validates against the chosen country and returns E.164', () => {
  assert.deepEqual(validatePhone('98765 43210', 'IN'), { number: '+919876543210' });
  assert.deepEqual(validatePhone('+971 50 123 4567', 'IN'), { number: '+971501234567' }); // + uses its own code
  assert.match(validatePhone('12345', 'IN').error, /valid IN number/);
  assert.match(validatePhone('98765 43210', 'AE').error, /valid AE number/);
  assert.match(validatePhone('abc', 'IN').error, /digits only/);
  assert.equal(validatePhone('', 'IN').error, 'Phone number is required');
  assert.deepEqual(validatePhone('', 'IN', { required: false }), { number: '' });
});
test('splits stored numbers into country and local digits', () => {
  assert.deepEqual(splitPhone('+919876543210'), { country: 'IN', national: '9876543210' });
  assert.equal(splitPhone('+971501234567').country, 'AE');
  assert.equal(splitPhone('9876543210', 'IN').country, 'IN'); // old number without a code
  assert.deepEqual(splitPhone('', 'AE'), { country: 'AE', national: '' });
});
test('shows numbers in international format and leaves odd values as saved', () => {
  assert.equal(displayPhone('+919876543210'), '+91 98765 43210');
  assert.equal(displayPhone('9876543210', 'IN'), '+91 98765 43210');
  assert.equal(displayPhone(''), '—');
  assert.equal(displayPhone('12345'), '12345');
});
test('every country is offered, common ones first', () => {
  assert.deepEqual(ALL_PHONE_COUNTRIES.slice(0, PHONE_COUNTRIES.length), PHONE_COUNTRIES);
  assert.ok(ALL_PHONE_COUNTRIES.length > 200 && ALL_PHONE_COUNTRIES.includes('DE') && ALL_PHONE_COUNTRIES.includes('NZ'));
  assert.equal(splitPhone('+4915112345678').country, 'DE');
  assert.equal(defaultPhoneCountry('DE'), 'DE');
  assert.equal(defaultPhoneCountry('ZZ'), 'IN');
});
