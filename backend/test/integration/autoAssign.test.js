const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');
const { request, app, pool } = h;
const { startServer, client, until, live } = require('./wsHelpers');
const { autoAssign, sweep } = require('../../src/lib/autoAssign');

// Destination of seeded reports: 6.121, 100.3678 (Alor Setar, Kota Setar).
const NEAR = [6.125, 100.37], FAR = [6.2, 100.45];

// Only the public OSRM server is replaced; everything else uses the real fetch.
const realFetch = global.fetch;
const osrm = { mode: 'fail', durations: null, urls: [] };
global.fetch = async (url, opts) => {
  if (!String(url).startsWith('https://router.project-osrm.org')) return realFetch(url, opts);
  osrm.urls.push(String(url));
  if (osrm.mode === 'fail') throw new Error('network down');
  if (osrm.mode === 'bad') return { json: async () => ({ code: 'NoRoute' }) };
  const coords = String(url).split('/driving/')[1].split('?')[0].split(';').slice(1).map((s) => s.split(',').map(Number));
  const out = coords.map(([lng, lat]) => [osrm.durations(lat, lng)]);
  return { json: async () => ({ code: 'Ok', durations: out, distances: out.map(([d]) => [d * 10]) }) };
};

describe('automatic cleaner assignment', () => {
  let srv, A, B, admin, resident;
  const sockets = [];
  const U = {};

  const share = async (user, [lat, lng]) => {
    const c = client(srv.port); sockets.push(c);
    const r = await c.auth(user);
    assert.ok(r && r.type === 'ready', `cleaner ${user.id} could not connect`);
    c.send({ type: 'location', lat, lng });
    assert.ok(await until(() => live.onlineCleaners(user.area).some((p) => p.id === user.id)), 'position not stored');
    return c;
  };
  const reset = async () => { for (const c of sockets.splice(0)) c.close(); await until(() => live.onlineAreas().length === 0, 3000); };
  const verified = async () => h.seedReport(resident, A, { status: 'verified' });
  const row = async (id) => (await pool.query('SELECT status, cleaner_id FROM reports WHERE id = $1', [id])).rows[0];

  before(async () => {
    srv = await startServer();
    A = await h.areaId('Kota Setar'); B = await h.areaId('Kulim');
    resident = await h.mkUser('resident');
    admin = await h.login(await h.mkUser('admin', { area: A }));
    for (const n of ['c1', 'c2', 'c3']) U[n] = await h.login(await h.mkUser('cleaner', { area: A, label: n }));
    U.cB = await h.login(await h.mkUser('cleaner', { area: B, label: 'cb' }));
  });
  beforeEach(async () => {
    await reset(); osrm.mode = 'fail'; osrm.urls = [];
    // Every test starts with all cleaners free and no waiting approved reports left over from earlier tests.
    await pool.query("UPDATE reports SET cleaner_done_at = now() WHERE cleaner_id = ANY($1) AND status = 'in_progress' AND cleaner_done_at IS NULL", [[U.c1.id, U.c2.id, U.c3.id, U.cB.id]]);
    await pool.query("UPDATE reports SET status = 'rejected' WHERE user_id = $1 AND status = 'verified' AND cleaner_id IS NULL", [resident.id]);
  });
  after(async () => { await reset(); await srv.close(); global.fetch = realFetch; await h.cleanup(); });

  it('with OSRM down it falls back to straight-line distance and picks the nearest cleaner', async () => {
    await share(U.c2, FAR); await share(U.c1, NEAR);
    const id = await verified();
    const res = await autoAssign(id, admin.id);
    assert.equal(res.cleaner_id, U.c1.id);
    assert.match(res.distance_text, /straight line/);
    assert.deepEqual(await row(id), { status: 'in_progress', cleaner_id: U.c1.id });
    const a = await pool.query("SELECT details FROM audit_log WHERE action = 'report_cleaner_auto_assigned' AND target_id = $1", [id]);
    assert.equal(a.rows[0].details.road, false);
    assert.equal((await pool.query('SELECT note FROM report_updates WHERE report_id = $1', [id])).rowCount, 1);
  });

  it('when OSRM answers, road time decides (a farther cleaner on a faster road wins) and the destination is sent first', async () => {
    await share(U.c1, NEAR); await share(U.c2, FAR);
    osrm.mode = 'ok';
    osrm.durations = (lat) => (Math.abs(lat - FAR[0]) < 1e-6 ? 120 : 900); // c2 is 2 min away by road, c1 is 15 min
    const id = await verified();
    const res = await autoAssign(id, admin.id);
    assert.equal(res.cleaner_id, U.c2.id);
    assert.ok(!/straight line/.test(res.distance_text));
    assert.match(osrm.urls[0], /\/table\/v1\/driving\/100\.367800,6\.121000;/, 'destination is the first coordinate');
    const a = await pool.query("SELECT details FROM audit_log WHERE action = 'report_cleaner_auto_assigned' AND target_id = $1", [id]);
    assert.equal(a.rows[0].details.road, true);
  });

  it('an OSRM error response (not Ok) falls back to straight line', async () => {
    await share(U.c1, NEAR); await share(U.c2, FAR);
    osrm.mode = 'bad';
    const id = await verified();
    const res = await autoAssign(id, admin.id);
    assert.equal(res.cleaner_id, U.c1.id);
    assert.match(res.distance_text, /straight line/);
  });

  it('a free cleaner is preferred over a nearer cleaner who already has an open job', async () => {
    await share(U.c1, NEAR); await share(U.c2, FAR);
    await h.seedReport(resident, A, { status: 'in_progress', cleaner_id: U.c1.id });
    const id = await verified();
    assert.equal((await autoAssign(id, admin.id)).cleaner_id, U.c2.id);
  });

  it('cleaners of another district are never chosen, even if standing on the report', async () => {
    await share(U.cB, [6.121, 100.3678]);
    const id = await verified();
    assert.equal(await autoAssign(id, admin.id), null);
    assert.deepEqual(await row(id), { status: 'verified', cleaner_id: null });
    await share(U.c2, FAR);
    assert.equal((await autoAssign(id, admin.id)).cleaner_id, U.c2.id);
  });

  it('ineligible cleaners are skipped: disabled after connecting, and not approved', async () => {
    await share(U.c1, NEAR); await share(U.c2, FAR);
    await pool.query('UPDATE users SET is_active = false WHERE id = $1', [U.c1.id]);
    const id = await verified();
    assert.equal((await autoAssign(id, admin.id)).cleaner_id, U.c2.id, 'disabled c1 skipped');
    await pool.query('UPDATE users SET is_active = true WHERE id = $1', [U.c1.id]);
    const pending = await h.login(await h.mkUser('cleaner', { area: A, label: 'pend' }));
    await pool.query("UPDATE users SET approval_status = 'pending', is_active = false WHERE id = $1", [pending.id]);
    const c = client(srv.port); sockets.push(c);
    await c.auth(pending);
    assert.equal(c.closed, 4001, 'a pending cleaner cannot even connect');
    assert.ok(!live.onlineCleaners(A).some((p) => p.id === pending.id));
  });

  it('a cleaner who is not sharing a location (offline) is not considered; with nobody online nothing happens', async () => {
    const id = await verified();
    assert.equal(await autoAssign(id, admin.id), null);
    assert.deepEqual(await row(id), { status: 'verified', cleaner_id: null });
  });

  it('two simultaneous auto-assignments give the job to exactly one cleaner, once', async () => {
    await share(U.c1, NEAR); await share(U.c2, FAR);
    const id = await verified();
    const res = await Promise.all([autoAssign(id, admin.id), autoAssign(id, admin.id), autoAssign(id, admin.id)]);
    assert.equal(res.filter(Boolean).length, 1, JSON.stringify(res));
    assert.equal((await pool.query('SELECT 1 FROM report_updates WHERE report_id = $1', [id])).rowCount, 1);
  });

  it('no double assignment across methods: after auto-assign, self-service take and manual assign to another cleaner do not duplicate', async () => {
    await share(U.c1, NEAR);
    const id = await verified();
    await autoAssign(id, admin.id);
    assert.equal((await request(app).post(`/api/jobs/${id}/take`).set(h.as(U.c2))).status, 409);
    assert.equal(await autoAssign(id, admin.id), null, 'already assigned');
    assert.equal((await row(id)).cleaner_id, U.c1.id);
  });

  it('a self-service take that wins blocks the automatic assignment', async () => {
    await share(U.c1, NEAR);
    const id = await verified();
    assert.equal((await request(app).post(`/api/jobs/${id}/take`).set(h.as(U.c2))).status, 200);
    assert.equal(await autoAssign(id, admin.id), null);
    assert.equal((await row(id)).cleaner_id, U.c2.id);
  });

  it('approving a report through the API triggers assignment and tells the admin', async () => {
    await share(U.c1, NEAR);
    const id = await h.seedReport(resident, A, { status: 'submitted' });
    const r = await request(app).patch(`/api/reports/${id}/status`).set(h.as(admin)).send({ status: 'verified' });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.auto_assigned.cleaner_id, U.c1.id);
    assert.equal(r.body.status, 'in_progress');
    assert.equal((await row(id)).cleaner_id, U.c1.id);
  });

  it('the one-minute sweep gives waiting approved reports to a cleaner who has just come online', async () => {
    const id = await verified();
    await pool.query("INSERT INTO report_updates (report_id, admin_id, old_status, new_status) VALUES ($1, $2, 'submitted', 'verified')", [id, admin.id]);
    await share(U.c1, NEAR);
    await sweep();
    assert.equal((await row(id)).cleaner_id, U.c1.id);
  });

  it('manual assignment still works and takes the job away from the waiting pool', async () => {
    const id = await verified();
    const r = await request(app).patch(`/api/reports/${id}/cleaner`).set(h.as(admin)).send({ cleaner_id: U.c3.id });
    assert.equal(r.status, 200);
    assert.equal(await autoAssign(id, admin.id), null);
    assert.equal((await row(id)).cleaner_id, U.c3.id);
  });
});
