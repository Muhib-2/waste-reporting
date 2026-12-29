const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');
const { request, app } = h;

describe('cleaner jobs: self-service, manual assignment, completion', () => {
  const U = {};
  let A, B;
  const done = (id, who, { photo = h.PNG, note } = {}) => {
    const r = request(app).post(`/api/jobs/${id}/done`).set(h.as(who));
    if (note) r.field('note', note);
    if (photo) r.attach('photo', photo, { filename: 'after.png', contentType: 'image/png' });
    return r;
  };
  before(async () => {
    A = await h.areaId('Kota Setar'); B = await h.areaId('Kulim');
    U.resident = await h.login(await h.mkUser('resident'));
    U.admin = await h.login(await h.mkUser('admin', { area: A }));
    U.adminB = await h.login(await h.mkUser('admin', { area: B, label: 'adminb' }));
    U.c1 = await h.login(await h.mkUser('cleaner', { area: A, label: 'c1' }));
    U.c2 = await h.login(await h.mkUser('cleaner', { area: A, label: 'c2' }));
    U.cB = await h.login(await h.mkUser('cleaner', { area: B, label: 'cb' }));
  });
  after(h.cleanup);

  it('available jobs lists only verified, unassigned reports of the cleaner district', async () => {
    const mine = await h.seedReport(U.resident, A, { status: 'verified' });
    const other = await h.seedReport(U.resident, B, { status: 'verified' });
    const notApproved = await h.seedReport(U.resident, A, { status: 'submitted' });
    const r = await request(app).get('/api/jobs/available').set(h.as(U.c1));
    const ids = r.body.map((x) => x.id);
    assert.ok(ids.includes(mine));
    assert.ok(!ids.includes(other));
    assert.ok(!ids.includes(notApproved));
  });

  it('five cleaners take the same job at once: exactly one wins, the rest get 409', async () => {
    const extra = [];
    for (let i = 0; i < 3; i++) extra.push(await h.login(await h.mkUser('cleaner', { area: A, label: `race${i}` })));
    const racers = [U.c1, U.c2, ...extra];
    const id = await h.seedReport(U.resident, A, { status: 'verified' });
    const res = await Promise.all(racers.map((c) => request(app).post(`/api/jobs/${id}/take`).set(h.as(c))));
    const codes = res.map((r) => r.status).sort();
    assert.deepEqual(codes, [200, 409, 409, 409, 409]);
    const winner = racers[res.findIndex((r) => r.status === 200)];
    const row = (await h.pool.query('SELECT status, cleaner_id FROM reports WHERE id = $1', [id])).rows[0];
    assert.deepEqual(row, { status: 'in_progress', cleaner_id: winner.id });
    assert.equal((await h.pool.query("SELECT 1 FROM report_updates WHERE report_id = $1", [id])).rowCount, 1, 'one history row only');
  });

  it('a cleaner cannot take a job of another district, an unapproved report, or an already assigned one', async () => {
    const inB = await h.seedReport(U.resident, B, { status: 'verified' });
    const sub = await h.seedReport(U.resident, A, { status: 'submitted' });
    assert.equal((await request(app).post(`/api/jobs/${inB}/take`).set(h.as(U.c1))).status, 409);
    assert.equal((await request(app).post(`/api/jobs/${sub}/take`).set(h.as(U.c1))).status, 409);
    assert.equal((await request(app).post('/api/jobs/999999999/take').set(h.as(U.c1))).status, 409);
  });

  it('manual assignment: same-district active cleaner works; other district, disabled or resolved report are refused', async () => {
    const id = await h.seedReport(U.resident, A, { status: 'verified' });
    const give = (cid, who = U.admin, rid = id) => request(app).patch(`/api/reports/${rid}/cleaner`).set(h.as(who)).send({ cleaner_id: cid });
    assert.equal((await give(U.cB.id)).status, 400, 'cleaner from another district');
    const off = await h.mkUser('cleaner', { area: A, active: false, label: 'off' });
    assert.equal((await give(off.id)).status, 400, 'disabled cleaner');
    assert.equal((await give(U.admin.id)).status, 400, 'not a cleaner');
    assert.equal((await give(U.c1.id, U.adminB)).status, 403, 'admin of another district');
    const closed = await h.seedReport(U.resident, A, { status: 'resolved' });
    assert.equal((await give(U.c1.id, U.admin, closed)).status, 400, 'resolved report');
    const ok = await give(U.c1.id);
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    const row = (await h.pool.query('SELECT status, cleaner_id FROM reports WHERE id = $1', [id])).rows[0];
    assert.deepEqual(row, { status: 'in_progress', cleaner_id: U.c1.id });
  });

  it('completion needs an after photo; only the assigned cleaner can finish; a job cannot be finished twice', async () => {
    const id = await h.seedReport(U.resident, A, { status: 'verified' });
    await request(app).post(`/api/jobs/${id}/take`).set(h.as(U.c1));
    assert.equal((await done(id, U.c1, { photo: null })).status, 400, 'no photo');
    assert.equal((await done(id, U.c2)).status, 404, 'other cleaner');
    const ok = await done(id, U.c1, { note: 'All clean' });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    const row = (await h.pool.query('SELECT cleaner_done_at, after_photo_url, cleaner_note, status FROM reports WHERE id = $1', [id])).rows[0];
    assert.ok(row.cleaner_done_at && row.after_photo_url);
    assert.equal(row.cleaner_note, 'All clean');
    assert.equal(row.status, 'in_progress', 'still waiting for the admin check');
    assert.equal((await done(id, U.c1)).status, 400, 'second completion');
  });

  it('admin verification: send back needs a note, clears the finished marker; then resolve works after a new completion', async () => {
    const id = await h.seedReport(U.resident, A, { status: 'verified' });
    await request(app).post(`/api/jobs/${id}/take`).set(h.as(U.c1));
    await done(id, U.c1);
    const back = (b) => request(app).patch(`/api/reports/${id}/send-back`).set(h.as(U.admin)).send(b);
    assert.equal((await back({})).status, 400);
    assert.equal((await back({ note: 'Corner still dirty' })).status, 200);
    assert.equal((await h.pool.query('SELECT cleaner_done_at FROM reports WHERE id = $1', [id])).rows[0].cleaner_done_at, null);
    assert.equal((await request(app).patch(`/api/reports/${id}/status`).set(h.as(U.admin)).send({ status: 'resolved' })).status, 409, 'not finished again yet');
    assert.equal((await done(id, U.c1)).status, 200);
    assert.equal((await request(app).patch(`/api/reports/${id}/status`).set(h.as(U.admin)).send({ status: 'resolved' })).status, 200);
    const jobs = await request(app).get('/api/jobs').set(h.as(U.c1));
    const mine = jobs.body.find((j) => j.id === id);
    assert.equal(mine.status, 'resolved');
    assert.ok(mine.after_photo_url);
  });

  it('send-back of a job that is not finished is refused', async () => {
    const id = await h.seedReport(U.resident, A, { status: 'in_progress', cleaner_id: U.c1.id });
    assert.equal((await request(app).patch(`/api/reports/${id}/send-back`).set(h.as(U.admin)).send({ note: 'x' })).status, 400);
  });
});
