const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');
const { request, app } = h;
const { detectArea, areaMatchesPoint, BORDER_TOLERANCE_M } = require('../../src/lib/districts');

const TOWNS = {
  Baling: [5.6766, 100.9172], 'Bandar Baharu': [5.137, 100.498], 'Kota Setar': [6.121, 100.3678], 'Kuala Muda': [5.647, 100.4877],
  'Kubang Pasu': [6.2683, 100.4219], Kulim: [5.365, 100.5617], Langkawi: [6.326, 99.843], 'Padang Terap': [6.255, 100.612],
  Pendang: [5.995, 100.478], 'Pokok Sena': [6.17, 100.525], Sik: [5.816, 100.735], Yan: [5.803, 100.375],
};
// Points inside Kota Setar at a known distance from the neighbour Pokok Sena (measured on the polygons).
const P = { m200: [6.166, 100.4635], m350: [6.08, 100.458], m800: [6.0755, 100.4585], m1500: [6.0685, 100.4595] };

describe('district detection with boundary polygons', () => {
  let ids;
  const U = {};
  before(async () => {
    ids = {};
    for (const n of Object.keys(TOWNS)) ids[n] = await h.areaId(n);
    U.resident = await h.login(await h.mkUser('resident'));
  });
  after(h.cleanup);

  const post = (pin, area) => h.mkReport(U.resident, { pin: { latitude: pin[0], longitude: pin[1] }, area });

  it('tolerance constant is 500 m', () => assert.equal(BORDER_TOLERANCE_M, 500));

  it('the detect endpoint returns the right district for all 12 main towns (method boundary)', async () => {
    for (const [name, [la, lo]] of Object.entries(TOWNS)) {
      const r = await request(app).get(`/api/areas/detect?lat=${la}&lng=${lo}`);
      assert.equal(r.status, 200, name);
      assert.equal(r.body.name, name);
      assert.equal(r.body.method, 'boundary');
    }
  });

  it('outside Kedah gives 404: Kuala Lumpur, Bangkok, George Town, Kangar, open sea', async () => {
    for (const [la, lo] of [[3.139, 101.6869], [13.75, 100.5], [5.414, 100.329], [6.4414, 100.1986], [6.0, 99.6]]) {
      assert.equal((await request(app).get(`/api/areas/detect?lat=${la}&lng=${lo}`)).status, 404, `${la},${lo}`);
    }
  });

  it('the address hint cannot override the boundaries', async () => {
    const r = await request(app).get('/api/areas/detect?lat=6.121&lng=100.3678&hint=Kulim&state=Kedah');
    assert.equal(r.body.name, 'Kota Setar');
  });

  it('a resident may correct the district to a neighbour within 500 m of the border (200 m and 350 m)', async () => {
    for (const k of ['m200', 'm350']) {
      const r = await post(P[k], ids['Pokok Sena']);
      assert.equal(r.status, 201, `${k}: ${JSON.stringify(r.body)}`);
      assert.equal(r.body.area_id, ids['Pokok Sena']);
    }
  });

  it('the same correction is refused at 800 m and 1500 m from the border', async () => {
    for (const k of ['m800', 'm1500']) assert.equal((await post(P[k], ids['Pokok Sena'])).status, 400, k);
  });

  it('a pin near one border cannot be routed to an unrelated district (no chaining of tolerance)', async () => {
    for (const far of ['Kulim', 'Langkawi', 'Baling', 'Sik', 'Kubang Pasu']) {
      assert.equal((await post(P.m200, ids[far])).status, 400, far);
    }
  });

  it('with no area_id the report goes to the polygon district', async () => {
    const r = await post(P.m200);
    assert.equal(r.status, 201);
    assert.equal(r.body.area_id, ids['Kota Setar']);
  });

  it('a pin outside Kedah is refused with or without area_id', async () => {
    assert.equal((await post([5.414, 100.329])).status, 400);
    assert.equal((await post([5.414, 100.329], ids.Kulim)).status, 400);
    assert.equal((await post([6.4414, 100.1986], ids['Kubang Pasu'])).status, 400);
  });

  it('fallback: without boundary data the nearest main town is used and a far district is still refused', async () => {
    const d = await detectArea(6.121, 100.3678, '', '', null);
    assert.equal(d.name, 'Kota Setar');
    assert.equal(d.method, 'nearest_town');
    assert.equal(await detectArea(3.139, 101.6869, '', '', null), null);
    assert.equal(await areaMatchesPoint(ids.Kulim, 6.121, 100.3678, null), false);
    assert.equal(await areaMatchesPoint(ids['Kota Setar'], 6.121, 100.3678, null), true);
  });
});
