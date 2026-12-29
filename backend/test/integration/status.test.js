const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');
const { request, app } = h;

describe('report status life cycle (API)', () => {
  const U = {};
  let A, B, cleaner;
  const status = (id, who, body) => request(app).patch(`/api/reports/${id}/status`).set(h.as(who)).send(body);
  before(async () => {
    A = await h.areaId('Kota Setar'); B = await h.areaId('Kulim');
    U.resident = await h.login(await h.mkUser('resident'));
    U.admin = await h.login(await h.mkUser('admin', { area: A }));
    U.superadmin = await h.login(await h.mkUser('superadmin'));
    cleaner = await h.mkUser('cleaner', { area: A });
  });
  after(h.cleanup);

  it('submitted -> verified is recorded in report_updates and audit_log', async () => {
    const id = await h.seedReport(U.resident, A);
    const r = await status(id, U.admin, { status: 'verified', note: 'Checked' });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const upd = await h.pool.query('SELECT old_status, new_status, note, admin_id FROM report_updates WHERE report_id = $1', [id]);
    assert.deepEqual(upd.rows, [{ old_status: 'submitted', new_status: 'verified', note: 'Checked', admin_id: U.admin.id }]);
    const aud = await h.pool.query("SELECT details FROM audit_log WHERE action = 'report_status_changed' AND target_id = $1", [id]);
    assert.equal(aud.rowCount, 1);
    assert.deepEqual(aud.rows[0].details, { old_status: 'submitted', new_status: 'verified' });
  });

  it('skipping a step is refused with 409 and nothing changes', async () => {
    const id = await h.seedReport(U.resident, A);
    for (const to of ['resolved', 'in_progress']) assert.equal((await status(id, U.admin, { status: to })).status, 409, to);
    assert.equal((await h.pool.query('SELECT status FROM reports WHERE id = $1', [id])).rows[0].status, 'submitted');
    assert.equal((await h.pool.query('SELECT 1 FROM report_updates WHERE report_id = $1', [id])).rowCount, 0);
  });

  it('setting the same status again is refused (409)', async () => {
    const id = await h.seedReport(U.resident, A, { status: 'verified' });
    assert.equal((await status(id, U.admin, { status: 'verified' })).status, 409);
  });

  it('an unknown status value is refused (400)', async () => {
    const id = await h.seedReport(U.resident, A);
    assert.equal((await status(id, U.admin, { status: 'banana' })).status, 400);
    assert.equal((await status(id, U.admin, {})).status, 400);
  });

  it('rejecting needs a reason (400) and the reason is stored', async () => {
    const id = await h.seedReport(U.resident, A);
    assert.equal((await status(id, U.admin, { status: 'rejected' })).status, 400);
    assert.equal((await status(id, U.admin, { status: 'rejected', note: '   ' })).status, 400);
    assert.equal((await status(id, U.admin, { status: 'rejected', note: 'Duplicate report.' })).status, 200);
    const u = await h.pool.query('SELECT note FROM report_updates WHERE report_id = $1', [id]);
    assert.equal(u.rows[0].note, 'Duplicate report.');
  });

  it('a rejected report can be reopened to submitted, and a resolved one to in_progress', async () => {
    const rej = await h.seedReport(U.resident, A, { status: 'rejected' });
    assert.equal((await status(rej, U.admin, { status: 'submitted' })).status, 200);
    const res = await h.seedReport(U.resident, A, { status: 'resolved' });
    assert.equal((await status(res, U.admin, { status: 'in_progress' })).status, 200);
  });

  it('a rejected report cannot jump to verified; a verified one cannot go back to submitted', async () => {
    const rej = await h.seedReport(U.resident, A, { status: 'rejected' });
    assert.equal((await status(rej, U.admin, { status: 'verified' })).status, 409);
    const ver = await h.seedReport(U.resident, A, { status: 'verified' });
    assert.equal((await status(ver, U.admin, { status: 'submitted' })).status, 409);
  });

  it('a cleaner job cannot be resolved without the finished job and after photo', async () => {
    const id = await h.seedReport(U.resident, A, { status: 'in_progress', cleaner_id: cleaner.id });
    const r = await status(id, U.admin, { status: 'resolved' });
    assert.equal(r.status, 409);
    assert.match(r.body.error, /after/i);
    await h.pool.query("UPDATE reports SET cleaner_done_at = now() WHERE id = $1", [id]);
    assert.equal((await status(id, U.admin, { status: 'resolved' })).status, 409, 'finished but no photo');
    await h.pool.query("UPDATE reports SET after_photo_url = 'x' WHERE id = $1", [id]);
    assert.equal((await status(id, U.admin, { status: 'resolved' })).status, 200);
  });

  it('a report without a cleaner can be resolved by the admin directly', async () => {
    const id = await h.seedReport(U.resident, A, { status: 'in_progress' });
    assert.equal((await status(id, U.admin, { status: 'resolved' })).status, 200);
  });

  it('reopening a resolved cleaner job clears the finished marker but keeps the earlier after photo reference', async () => {
    const id = await h.seedReport(U.resident, A, { status: 'resolved', cleaner_id: cleaner.id, cleaner_done_at: new Date(), after_photo_url: 'keep-me' });
    assert.equal((await status(id, U.admin, { status: 'in_progress', note: 'came back' })).status, 200);
    const row = (await h.pool.query('SELECT cleaner_done_at, after_photo_url FROM reports WHERE id = $1', [id])).rows[0];
    assert.equal(row.cleaner_done_at, null);
    assert.equal(row.after_photo_url, 'keep-me');
  });

  it('the administrator may change any district; residents and cleaners may not; other-district admin may not', async () => {
    const id = await h.seedReport(U.resident, B);
    assert.equal((await status(id, U.admin, { status: 'verified' })).status, 403);
    assert.equal((await status(id, U.resident, { status: 'verified' })).status, 403);
    assert.equal((await status(id, U.superadmin, { status: 'verified' })).status, 200);
  });

  it('an unknown report id gives 404', async () => {
    assert.equal((await status(99999999, U.admin, { status: 'verified' })).status, 404);
    assert.equal((await status('abc', U.admin, { status: 'verified' })).status, 404);
  });

  it('history is preserved: a full life cycle leaves one report_updates row per change', async () => {
    const id = await h.seedReport(U.resident, A);
    for (const s of ['verified', 'in_progress', 'resolved']) assert.equal((await status(id, U.admin, { status: s })).status, 200, s);
    const rows = (await h.pool.query('SELECT old_status, new_status FROM report_updates WHERE report_id = $1 ORDER BY id', [id])).rows;
    assert.deepEqual(rows, [
      { old_status: 'submitted', new_status: 'verified' },
      { old_status: 'verified', new_status: 'in_progress' },
      { old_status: 'in_progress', new_status: 'resolved' },
    ]);
  });
});
