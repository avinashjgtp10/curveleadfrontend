import test from 'node:test';
import assert from 'node:assert/strict';
import { DUPLICATE_STAGE, isDuplicateStage, findDuplicateStage } from '../src/utils/duplicateStage.js';
import { stageBadgeClass } from '../src/utils/stageStyles.js';
import { stopText } from '../src/utils/automationInsights.js';
import { DEFAULT_HIDDEN_STAGES } from '../src/utils/leadSearch.js';

test('the Duplicate stage is recognised by name, ignoring case and spaces', () => {
  assert.equal(DUPLICATE_STAGE, 'Duplicate');
  for (const n of ['Duplicate', 'duplicate', ' DUPLICATE ']) assert.equal(isDuplicateStage(n), true, n);
  for (const n of ['Duplicates', 'Lost', '', null, undefined]) assert.equal(isDuplicateStage(n), false, String(n));
});
test('the workspace stage is found in the stages list, or reported missing', () => {
  const stages = [{ name: 'New Lead' }, { name: 'duplicate', color: 'gray' }, { name: 'Lost', is_lost: true }];
  assert.equal(findDuplicateStage(stages).name, 'duplicate');
  assert.equal(findDuplicateStage([{ name: 'New Lead' }]), undefined);
  assert.equal(findDuplicateStage(undefined), undefined);
});
test('Duplicate is hidden by default, has its own badge, and automation stops are explained', () => {
  assert.ok(DEFAULT_HIDDEN_STAGES.includes('duplicate'));
  assert.notEqual(stageBadgeClass('Duplicate'), stageBadgeClass('something else'));
  assert.equal(stopText('duplicate'), 'The lead was marked as a duplicate');
});
