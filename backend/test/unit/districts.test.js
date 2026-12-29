const { test } = require('node:test');
const assert = require('node:assert/strict');
const { rankAreas, inKedah } = require('../../src/lib/districts');
const { requireResident } = require('../../src/middleware/role');

const areas = [
  { id: 1, center_lat: 6.12, center_lng: 100.37 },  // Kota Setar-like
  { id: 2, center_lat: 5.64, center_lng: 100.49 },  // Kuala Muda-like
  { id: 3, center_lat: 6.43, center_lng: 100.19 },  // Kubang Pasu-like
  { id: 4, center_lat: 5.37, center_lng: 100.57 },  // Kulim-like
  { id: 5, center_lat: 5.9,  center_lng: 99.7 },    // Langkawi-like
  { id: 6, center_lat: null, center_lng: null },    // no coordinates: ignored
];

test('rankAreas puts the nearest district first and ignores districts without coordinates', () => {
  const r = rankAreas(areas, 6.11, 100.38);
  assert.equal(r[0].id, 1);
  assert.equal(r.length, 5);
  assert.ok(!r.some((x) => x.id === 6));
});

test('rankAreas is ordered by increasing distance', () => {
  const r = rankAreas(areas, 5.6, 100.5);
  for (let i = 1; i < r.length; i++) assert.ok(r[i - 1].d <= r[i].d);
  assert.equal(r[0].id, 2);
});

test('inKedah accepts Alor Setar and rejects Kuala Lumpur and Bangkok', () => {
  assert.equal(inKedah(6.12, 100.37), true);
  assert.equal(inKedah(3.139, 101.6869), false);
  assert.equal(inKedah(13.75, 100.5), false);
});

function run(role) {
  let status = null, called = false;
  const res = { status(c) { status = c; return this; }, json() { return this; } };
  requireResident({ user: role ? { role } : undefined }, res, () => { called = true; });
  return { status, called };
}

test('requireResident lets only residents through', () => {
  assert.deepEqual(run('resident'), { status: null, called: true });
  for (const r of ['cleaner', 'admin', 'superadmin', undefined]) assert.deepEqual(run(r), { status: 403, called: false });
});
