const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');
const { request, app } = h;

let A, B;
const U = {};
before(async () => {
  A = await h.areaId('Kota Setar'); B = await h.areaId('Kulim');
  U.resident = await h.login(await h.mkUser('resident'));
  U.admin = await h.login(await h.mkUser('admin', { area: A }));
  U.superadmin = await h.login(await h.mkUser('superadmin'));
});
after(h.cleanup);

describe('district scope', () => {
  let resident, adminA, adminB, rA, rB, cleanerB;
  before(async () => {
    resident = U.resident;
    adminA = U.admin;
    adminB = await h.login(await h.mkUser('admin', { area: B, label: 'adminB' }));
    cleanerB = await h.mkUser('cleaner', { area: B, label: 'cleanerB' });
    rA = await h.seedReport(resident, A);
    rB = await h.seedReport(resident, B);
  });

  it('an area admin lists only reports of their own district', async () => {
    const r = await request(app).get('/api/reports').set(h.as(adminA));
    assert.equal(r.status, 200);
    assert.ok(r.body.length > 0);
    assert.ok(r.body.every((x) => x.area_id === A), 'every row must belong to the admin district');
    assert.ok(r.body.some((x) => x.id === rA));
    assert.ok(!r.body.some((x) => x.id === rB));
  });

  it('the administrator sees every district', async () => {
    const r = await request(app).get('/api/reports').set(h.as(U.superadmin));
    const ids = r.body.map((x) => x.id);
    assert.ok(ids.includes(rA) && ids.includes(rB));
  });

  it('an area admin cannot open, change, assign or delete another district report', async () => {
    assert.equal((await request(app).get(`/api/reports/${rB}`).set(h.as(adminA))).status, 404);
    assert.equal((await request(app).patch(`/api/reports/${rB}/status`).set(h.as(adminA)).send({ status: 'verified' })).status, 403);
    assert.equal((await request(app).patch(`/api/reports/${rB}/cleaner`).set(h.as(adminA)).send({ cleaner_id: cleanerB.id })).status, 403);
    assert.equal((await request(app).patch(`/api/reports/${rB}/send-back`).set(h.as(adminA)).send({ note: 'x' })).status, 403);
    assert.equal((await request(app).delete(`/api/reports/${rB}`).set(h.as(adminA))).status, 403);
    const still = await h.pool.query('SELECT status FROM reports WHERE id = $1', [rB]);
    assert.equal(still.rows[0].status, 'submitted');
  });

  it('an area admin cannot see or manage cleaners of another district', async () => {
    const list = await request(app).get('/api/cleaners').set(h.as(adminA));
    assert.ok(!list.body.some((c) => c.id === cleanerB.id));
    assert.equal((await request(app).patch(`/api/cleaners/${cleanerB.id}`).set(h.as(adminA)).send({ is_active: false })).status, 404);
  });

  it('an area admin asking for another district still creates the cleaner in their own district only', async () => {
    const email = `${h.TAG}-x@test.local`;
    const r = await request(app).post('/api/cleaners').set(h.as(adminA)).send({ name: 'X', email, password: 'longenough1', phone: '0123456789', area_id: B });
    assert.equal(r.status, 201);
    const row = (await h.pool.query('SELECT id, area_id FROM users WHERE email = $1', [email])).rows[0];
    assert.equal(row.area_id, A, 'must be the admin district, never the requested one');
    // remember the user for cleanup
    await h.pool.query('DELETE FROM audit_log WHERE target_id = $1 AND target_type = $2', [row.id, 'user']);
    await h.pool.query('DELETE FROM users WHERE id = $1', [row.id]);
  });

  it('a resident sees only their own reports and cannot open another resident report', async () => {
    const other = await h.login(await h.mkUser('resident', { label: 'other' }));
    const mine = await request(app).get('/api/reports').set(h.as(other));
    assert.equal(mine.body.length, 0);
    assert.equal((await request(app).get(`/api/reports/${rA}`).set(h.as(other))).status, 404);
    assert.equal((await request(app).get(`/api/reports/${rA}`).set(h.as(resident))).status, 200);
  });
});
