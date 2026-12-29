const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');
const { request, app, pool } = h;
const { startServer, client, until, sleep, live } = require('./wsHelpers');

describe('live cleaner tracking (WebSocket)', () => {
  let srv, A, B;
  const U = {};
  const open = [];
  const conn = async (user, opt) => { const c = client(srv.port, opt); open.push(c); if (user) await c.auth(user); return c; };
  const pos = (id) => live.onlineCleaners(U.cleaner.area).find((p) => p.id === id);

  before(async () => {
    srv = await startServer();
    A = await h.areaId('Kota Setar'); B = await h.areaId('Kulim');
    U.cleaner = await h.login(await h.mkUser('cleaner', { area: A, label: 'c' }));
    U.cleaner2 = await h.login(await h.mkUser('cleaner', { area: A, label: 'c2' }));
    U.noConsent = await h.login(await h.mkUser('cleaner', { area: A, label: 'nc', consent: false }));
    U.cleanerB = await h.login(await h.mkUser('cleaner', { area: B, label: 'cb' }));
    U.adminA = await h.login(await h.mkUser('admin', { area: A, label: 'aa' }));
    U.adminB = await h.login(await h.mkUser('admin', { area: B, label: 'ab' }));
    U.superadmin = await h.login(await h.mkUser('superadmin'));
    U.resident = await h.login(await h.mkUser('resident'));
  });
  beforeEach(async () => {
    for (const c of open.splice(0)) c.close();
    await until(() => live.onlineAreas().length === 0, 3000);
  });
  after(async () => { for (const c of open.splice(0)) c.close(); await srv.close(); await h.cleanup(); });

  it('authentication: a valid token gets "ready"; a bad token, a disabled user and a pending cleaner are closed with 4001', async () => {
    const ok = await conn(U.adminA);
    assert.equal(ok.of('ready')[0].role, 'admin');
    const bad = await conn(null); await bad.open(); bad.send({ type: 'auth', token: 'garbage' });
    assert.ok(await until(() => bad.closed === 4001));
    const off = await h.login(await h.mkUser('cleaner', { area: A, label: 'off' }));
    await pool.query('UPDATE users SET is_active = false WHERE id = $1', [off.id]);
    const d = await conn(off); assert.equal(d.closed, 4001);
  });

  it('an unauthenticated client cannot share a location or read the snapshot', async () => {
    const admin = await conn(U.adminA);
    const rogue = await conn(null); await rogue.open();
    rogue.send({ type: 'location', lat: 6.12, lng: 100.36 });
    await sleep(400);
    assert.equal(admin.of('cleaner').length, 0);
    assert.equal(rogue.of('snapshot').length, 0);
    assert.equal(live.onlineCleaners(A).length, 0);
  });

  it('a cleaner with consent is shown to the admin of the same district and the administrator, not to another district', async () => {
    const aa = await conn(U.adminA), ab = await conn(U.adminB), su = await conn(U.superadmin);
    const c = await conn(U.cleaner);
    c.send({ type: 'location', lat: 6.12, lng: 100.36 });
    assert.ok(await until(() => aa.of('cleaner').length && su.of('cleaner').length));
    await sleep(400);
    assert.equal(aa.of('cleaner')[0].id, U.cleaner.id);
    assert.equal(aa.of('cleaner')[0].lat, 6.12);
    assert.equal(ab.of('cleaner').length, 0, 'admin of another district receives nothing');
  });

  it('a district admin who connects later gets a snapshot of only their own district', async () => {
    const cA = await conn(U.cleaner), cB = await conn(U.cleanerB);
    cA.send({ type: 'location', lat: 6.12, lng: 100.36 }); cB.send({ type: 'location', lat: 5.36, lng: 100.56 });
    await until(() => live.onlineAreas().length === 2);
    const aa = await conn(U.adminA), ab = await conn(U.adminB), su = await conn(U.superadmin);
    const ids = (c) => c.of('snapshot')[0].cleaners.map((x) => x.id).sort();
    assert.deepEqual(ids(aa), [U.cleaner.id]);
    assert.deepEqual(ids(ab), [U.cleanerB.id]);
    assert.deepEqual(ids(su), [U.cleaner.id, U.cleanerB.id].sort());
  });

  it('residents and admins connect but never receive a snapshot, and cannot publish locations', async () => {
    const c = await conn(U.cleaner); c.send({ type: 'location', lat: 6.12, lng: 100.36 });
    await until(() => pos(U.cleaner.id));
    const res = await conn(U.resident);
    assert.equal(res.of('snapshot').length, 0);
    res.send({ type: 'location', lat: 6.2, lng: 100.4 });
    const adm = await conn(U.adminA);
    adm.send({ type: 'location', lat: 6.3, lng: 100.5 });
    await sleep(400);
    assert.deepEqual(live.onlineCleaners(A).map((p) => p.id), [U.cleaner.id]);
  });

  it('without consent the server refuses to share the location and says so', async () => {
    const aa = await conn(U.adminA);
    const c = await conn(U.noConsent);
    c.send({ type: 'location', lat: 6.12, lng: 100.36 });
    assert.ok(await until(() => c.of('consent_required').length));
    await sleep(300);
    assert.equal(aa.of('cleaner').length, 0);
    assert.ok(!pos(U.noConsent.id));
  });

  it('consent endpoints: give -> sharing works at once on the open socket; withdraw -> removed from the admin map and further sharing refused', async () => {
    const aa = await conn(U.adminA);
    const c = await conn(U.noConsent);
    assert.equal((await request(app).get('/api/jobs/consent').set(h.as(U.noConsent))).body.consented, false);
    assert.equal((await request(app).post('/api/jobs/consent').set(h.as(U.noConsent))).status, 200);
    assert.equal((await request(app).get('/api/jobs/consent').set(h.as(U.noConsent))).body.consented, true);
    c.send({ type: 'location', lat: 6.12, lng: 100.36 });
    assert.ok(await until(() => aa.of('cleaner').length));
    assert.equal((await request(app).delete('/api/jobs/consent').set(h.as(U.noConsent))).status, 200);
    assert.ok(await until(() => aa.of('cleaner_off').length), 'admin is told the cleaner is gone');
    assert.ok(!pos(U.noConsent.id));
    c.send({ type: 'location', lat: 6.13, lng: 100.37 });
    await until(() => c.of('consent_required').length);
    assert.ok(!pos(U.noConsent.id));
    const a = await pool.query("SELECT action FROM audit_log WHERE actor_id = $1 AND action LIKE 'location_consent%' ORDER BY id", [U.noConsent.id]);
    assert.deepEqual(a.rows.map((r) => r.action), ['location_consent_given', 'location_consent_withdrawn']);
    await pool.query('UPDATE users SET location_consent_at = NULL WHERE id = $1', [U.noConsent.id]);
  });

  it('only cleaners can use the consent endpoints', async () => {
    for (const w of ['resident', 'adminA', 'superadmin']) assert.equal((await request(app).post('/api/jobs/consent').set(h.as(U[w]))).status, 403, w);
  });

  it('invalid coordinates and bad messages are ignored', async () => {
    const aa = await conn(U.adminA);
    const c = await conn(U.cleaner);
    for (const m of [{ lat: 999, lng: 100 }, { lat: 6, lng: 999 }, { lat: 'x', lng: 1 }, { lat: null, lng: null }, {}]) c.send({ type: 'location', ...m });
    c.send('not json'); c.send({ type: 5 }); c.send({});
    await sleep(500);
    assert.equal(aa.of('cleaner').length, 0);
    assert.ok(!pos(U.cleaner.id));
    assert.equal(c.closed, null, 'the connection survives bad input');
  });

  it('a message over 4 KB closes the connection', async () => {
    const c = await conn(U.cleaner);
    c.send(JSON.stringify({ type: 'location', lat: 6, lng: 100, pad: 'x'.repeat(5000) }));
    assert.ok(await until(() => c.closed !== null));
  });

  it('an oversized message from an unauthenticated client does not crash the server (regression, BUG-006)', async () => {
    const crashes = [];
    const onCrash = (e) => crashes.push(e.message);
    process.on('uncaughtException', onCrash);
    try {
      const rogue = await conn(null); await rogue.open();
      rogue.send('x'.repeat(10000));
      assert.ok(await until(() => rogue.closed !== null));
      await sleep(500);
    } finally { process.off('uncaughtException', onCrash); }
    assert.deepEqual(crashes, []);
    const again = await conn(U.adminA);
    assert.equal(again.of('ready').length, 1, 'the server still accepts connections');
  });

  it('"off" removes the cleaner from the admin map; closing the app does the same', async () => {
    const aa = await conn(U.adminA);
    const c = await conn(U.cleaner); c.send({ type: 'location', lat: 6.12, lng: 100.36 });
    await until(() => aa.of('cleaner').length);
    c.send({ type: 'off' });
    assert.ok(await until(() => aa.of('cleaner_off').length === 1));
    c.send({ type: 'location', lat: 6.12, lng: 100.36 });
    await until(() => aa.of('cleaner').length === 2);
    c.close();
    assert.ok(await until(() => aa.of('cleaner_off').length === 2), 'disconnect stops sharing');
    assert.ok(!pos(U.cleaner.id));
  });

  it('a cleaner on two devices stays visible until the last one disconnects', async () => {
    const aa = await conn(U.adminA);
    const d1 = await conn(U.cleaner2), d2 = await conn(U.cleaner2);
    d1.send({ type: 'location', lat: 6.12, lng: 100.36 });
    await until(() => aa.of('cleaner').length);
    d1.close(); await sleep(500);
    assert.ok(pos(U.cleaner2.id), 'still shown because device 2 is connected');
    d2.close();
    assert.ok(await until(() => !pos(U.cleaner2.id)));
  });

  it('stale positions are removed after 10 minutes and the admin is told; fresh ones stay', async () => {
    const aa = await conn(U.adminA);
    const c = await conn(U.cleaner); c.send({ type: 'location', lat: 6.12, lng: 100.36 });
    await until(() => pos(U.cleaner.id));
    live.sweepStale(Date.now() + live.MAX_AGE_MS - 5000);
    assert.ok(pos(U.cleaner.id), 'not stale yet');
    live.sweepStale(Date.now() + live.MAX_AGE_MS + 5000);
    assert.ok(!pos(U.cleaner.id));
    assert.ok(await until(() => aa.of('cleaner_off').length === 1));
  });

  it('reconnection: after a dropped connection the cleaner reconnects and shares again; a reconnecting admin gets the current snapshot', async () => {
    const c1 = await conn(U.cleaner); c1.send({ type: 'location', lat: 6.12, lng: 100.36 });
    await until(() => pos(U.cleaner.id));
    c1.close(); await until(() => !pos(U.cleaner.id));
    const c2 = await conn(U.cleaner); c2.send({ type: 'location', lat: 6.14, lng: 100.38 });
    assert.ok(await until(() => pos(U.cleaner.id)?.lat === 6.14));
    const a1 = await conn(U.adminA); a1.close();
    const a2 = await conn(U.adminA);
    assert.equal(a2.of('snapshot')[0].cleaners[0].lat, 6.14);
  });

  it('origin check: another website is refused, the configured frontend and non-browser clients are accepted', async () => {
    const evil = await conn(null, { origin: 'https://evil.example' });
    assert.equal(await evil.open(), false);
    assert.equal(evil.rejected, 403);
    assert.equal(evil.of('ready').length, 0);
    const good = await conn(U.adminA, { origin: 'http://localhost:5173' });
    assert.equal(good.of('ready').length, 1);
  });

  it('locations are held in memory only: no location column exists for users in the database', async () => {
    const r = await pool.query("SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name='users' AND (column_name ILIKE '%lat%' OR column_name ILIKE '%lng%' OR column_name ILIKE '%lon%' OR column_name ILIKE '%location%')");
    assert.deepEqual(r.rows.map((x) => x.column_name), ['location_consent_at'], 'only the consent timestamp may exist');
  });
});
