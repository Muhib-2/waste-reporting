const { test } = require('node:test');
const assert = require('node:assert/strict');
const { TRANSITIONS, checkTransition } = require('../../src/lib/statusFlow');

const STATUSES = ['submitted', 'verified', 'in_progress', 'resolved', 'rejected'];
const done = { cleaner_id: 7, cleaner_done_at: '2026-01-01', after_photo_url: 'u' };

test('every allowed transition is accepted', () => {
  for (const [from, tos] of Object.entries(TRANSITIONS)) {
    for (const to of tos) assert.equal(checkTransition(from, to, done).ok, true, `${from} -> ${to}`);
  }
});

test('every transition not in the table is refused (exhaustive 5x5)', () => {
  for (const from of STATUSES) for (const to of STATUSES) {
    if (TRANSITIONS[from].includes(to)) continue;
    assert.equal(checkTransition(from, to, done).ok, false, `${from} -> ${to}`);
  }
});

test('skipping steps is refused', () => {
  assert.equal(checkTransition('submitted', 'resolved').ok, false);
  assert.equal(checkTransition('submitted', 'in_progress').ok, false);
  assert.equal(checkTransition('verified', 'resolved').ok, false);
});

test('a status cannot be set to itself', () => {
  assert.match(checkTransition('verified', 'verified').error, /already/);
});

test('unknown current status is refused', () => assert.equal(checkTransition('bogus', 'verified').ok, false));

test('resolving needs the cleaner after-photo when a cleaner was assigned', () => {
  assert.equal(checkTransition('in_progress', 'resolved', { cleaner_id: 7 }).ok, false);
  assert.equal(checkTransition('in_progress', 'resolved', { cleaner_id: 7, cleaner_done_at: 'x', after_photo_url: null }).ok, false);
  assert.equal(checkTransition('in_progress', 'resolved', { cleaner_id: 7, cleaner_done_at: null, after_photo_url: 'u' }).ok, false);
  assert.equal(checkTransition('in_progress', 'resolved', done).ok, true);
});

test('resolving without any cleaner (admin did the work) is allowed', () => {
  assert.equal(checkTransition('in_progress', 'resolved', { cleaner_id: null }).ok, true);
});
