const { test } = require('node:test');
const assert = require('node:assert/strict');
const geo = require('../../src/lib/geo');
const data = geo.data();
const get = (n) => data.districts.get(geo.norm(n));

// Main towns from database/seed_areas.sql
const TOWNS = {
  Baling: [5.6766, 100.9172], 'Bandar Baharu': [5.137, 100.498], 'Kota Setar': [6.121, 100.3678], 'Kuala Muda': [5.647, 100.4877],
  'Kubang Pasu': [6.2683, 100.4219], Kulim: [5.365, 100.5617], Langkawi: [6.326, 99.843], 'Padang Terap': [6.255, 100.612],
  Pendang: [5.995, 100.478], 'Pokok Sena': [6.17, 100.525], Sik: [5.816, 100.735], Yan: [5.803, 100.375],
};
const which = (lat, lng) => [...data.districts.values()].filter((d) => geo.contains(d, lat, lng)).map((d) => d.name);

test('boundary data loads with 12 districts and carries its source metadata', () => {
  assert.equal(data.districts.size, 12);
  assert.match(data.metadata.license, /Creative Commons/);
  assert.ok(data.metadata.sourceURL && data.metadata.boundaryYearRepresented);
});

test('every district main town lies inside its own district and no other (12/12)', () => {
  for (const [name, [la, lo]] of Object.entries(TOWNS)) assert.deepEqual(which(la, lo), [name], name);
});

test('points outside Kedah are in no district: Kuala Lumpur, Bangkok, George Town (Penang), Kangar (Perlis), open sea', () => {
  for (const [la, lo] of [[3.139, 101.6869], [13.75, 100.5], [5.414, 100.329], [6.4414, 100.1986], [6.0, 99.6]]) {
    assert.deepEqual(which(la, lo), [], `${la},${lo}`);
  }
});

test('no point of a 0.01-degree grid belongs to two districts (no overlap)', () => {
  for (let la = 5.05; la <= 6.75; la += 0.01) for (let lo = 99.55; lo <= 101.15; lo += 0.01) {
    assert.ok(which(la, lo).length <= 1, `${la},${lo}`);
  }
});

test('distanceMeters is 0 inside and positive outside, and matches a known synthetic square (about 1113 m per 0.01 degree)', () => {
  const sq = { polys: [[[[100, 6], [100.01, 6], [100.01, 6.01], [100, 6.01], [100, 6]]]], bbox: [100, 6, 100.01, 6.01] };
  assert.equal(geo.distanceMeters(sq, 6.005, 100.005), 0);
  const d = geo.distanceMeters(sq, 6.005, 100.02); // 0.01 degree east of the east edge
  assert.ok(d > 1080 && d < 1130, `got ${d}`);
});

test('the 500 m tolerance reaches only districts that touch the pin: Kota Setar pins are never within 500 m of far districts', () => {
  let nearNeighbour = 0, nearFar = 0;
  const ks = get('Kota Setar');
  for (let la = 5.97; la < 6.25; la += 0.002) for (let lo = 100.25; lo < 100.5; lo += 0.002) {
    if (!geo.contains(ks, la, lo)) continue;
    for (const d of data.districts.values()) {
      if (d === ks || geo.distanceMeters(d, la, lo) > 500) continue;
      if (['Pokok Sena', 'Kubang Pasu', 'Pendang', 'Yan', 'Kuala Muda'].includes(d.name)) nearNeighbour++; else nearFar++;
    }
  }
  assert.ok(nearNeighbour > 0, 'tolerance should be usable near real borders');
  assert.equal(nearFar, 0, 'non-adjacent districts must never fall within tolerance');
});
