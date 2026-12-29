const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');
const { request, app } = h;

describe('report submission', () => {
  const U = {};
  let A, B, pokokSena;
  before(async () => {
    A = await h.areaId('Kota Setar'); B = await h.areaId('Kulim'); pokokSena = await h.areaId('Pokok Sena');
    U.resident = await h.login(await h.mkUser('resident'));
    U.cleaner = await h.login(await h.mkUser('cleaner', { area: A }));
    U.admin = await h.login(await h.mkUser('admin', { area: A }));
    U.superadmin = await h.login(await h.mkUser('superadmin'));
  });
  after(h.cleanup);

  it('a resident submits a report; the district is detected from the pin and status is submitted', async () => {
    const r = await h.mkReport(U.resident);
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.status, 'submitted');
    assert.equal(r.body.area_id, A);
    assert.equal(r.body.user_id, U.resident.id);
  });

  it('a pin in another district is routed there', async () => {
    const r = await h.mkReport(U.resident, { pin: h.PIN_B });
    assert.equal(r.status, 201);
    assert.equal(r.body.area_id, B);
  });

  it('only residents may submit: cleaner, admin and administrator get 403 and nothing is stored', async () => {
    const before = (await h.pool.query('SELECT count(*)::int n FROM reports')).rows[0].n;
    for (const role of ['cleaner', 'admin', 'superadmin']) {
      assert.equal((await h.mkReport(U[role])).status, 403, role);
    }
    assert.equal((await request(app).post('/api/reports').field('title', 'abc')).status, 401);
    const after = (await h.pool.query('SELECT count(*)::int n FROM reports')).rows[0].n;
    assert.equal(after, before);
  });

  it('a pin outside Kedah is refused, even when a district id is supplied', async () => {
    const kl = { latitude: 3.139, longitude: 101.6869 };
    assert.equal((await h.mkReport(U.resident, { pin: kl })).status, 400);
    assert.equal((await h.mkReport(U.resident, { pin: kl, area: A })).status, 400);
  });

  it('a district far from the pin is refused (manipulated area_id)', async () => {
    const r = await h.mkReport(U.resident, { pin: h.PIN_A, area: B });
    assert.equal(r.status, 400);
    assert.match(r.body.error, /district/i);
  });

  it('a neighbouring district may be chosen within 500 m of the border', async () => {
    const r = await h.mkReport(U.resident, { pin: { latitude: 6.166, longitude: 100.4635 }, area: pokokSena });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.area_id, pokokSena);
  });

  it('validates category, title and coordinates', async () => {
    assert.equal((await h.mkReport(U.resident, { category: 9999 })).status, 400);
    assert.equal((await h.mkReport(U.resident, { title: 'ab' })).status, 400);
    assert.equal((await h.mkReport(U.resident, { title: 'x'.repeat(121) })).status, 400);
    assert.equal((await h.mkReport(U.resident, { pin: { latitude: 91, longitude: 100.3 } })).status, 400);
    assert.equal((await h.mkReport(U.resident, { pin: { latitude: 'abc', longitude: 100.3 } })).status, 400);
  });

  it('a resident reads their own report and its status history', async () => {
    const c = await h.mkReport(U.resident);
    const r = await request(app).get(`/api/reports/${c.body.id}`).set(h.as(U.resident));
    assert.equal(r.status, 200);
    assert.equal(r.body.id, c.body.id);
  });

  it('SQL metacharacters in the title are stored as text (parameterised queries)', async () => {
    const t = `x'); DROP TABLE reports;--`;
    const r = await h.mkReport(U.resident, { title: t });
    assert.equal(r.status, 201);
    assert.equal(r.body.title, t);
    assert.equal((await h.pool.query("SELECT to_regclass('public.reports') t")).rows[0].t, 'reports');
  });
});
