import test from 'node:test';
import assert from 'node:assert/strict';
import { can } from '../src/utils/permissions.js';

test('admins hold every permission', () => {
  assert.equal(can({ role: 'admin', permissions: [] }, 'leads.delete'), true);
  assert.equal(can({ role: 'super_admin' }, 'finance.manage'), true);
});

test('staff only hold what an admin granted', () => {
  const staff = { role: 'staff', permissions: ['leads.export'] };
  assert.equal(can(staff, 'leads.export'), true);
  assert.equal(can(staff, 'leads.delete'), false);
  assert.equal(can(staff, 'leads.import'), false);
  assert.equal(can({ role: 'staff', permissions: [] }, 'leads.export'), false);
});

test('before the list is known the control stays visible (the server still refuses)', () => {
  assert.equal(can({ role: 'staff' }, 'leads.delete'), true);
  assert.equal(can(null, 'leads.delete'), false);
});
