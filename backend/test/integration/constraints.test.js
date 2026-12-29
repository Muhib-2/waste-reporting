const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');

describe('database constraints (test database)', () => {
  let A, user;
  before(async () => { A = await h.areaId('Kota Setar'); user = await h.mkUser('resident'); });
  after(h.cleanup);
  const fails = async (sql, params, code) => {
    await assert.rejects(() => h.pool.query(sql, params), (e) => { assert.equal(e.code, code, e.message); return true; });
  };
  const ins = `INSERT INTO reports (user_id, category_id, area_id, title, latitude, longitude, status) VALUES ($1,$2,$3,'t',6.1,100.3,$4)`;

  it('rejects an invalid report status (check constraint 23514)', () => fails(ins, [user.id, 1, A, 'banana'], '23514'));
  it('rejects an unknown category (foreign key 23503)', () => fails(ins, [user.id, 99999, A, 'submitted'], '23503'));
  it('rejects an unknown user (foreign key 23503)', () => fails(ins, [99999999, 1, A, 'submitted'], '23503'));
  it('rejects an invalid user role (23514)', () => fails("INSERT INTO users (name,email,password_hash,role) VALUES ('n',$1,'h','wizard')", [`${h.TAG}-r@t.local`], '23514'));
  it('rejects an invalid approval status (23514)', () => fails("INSERT INTO users (name,email,password_hash,role,approval_status) VALUES ('n',$1,'h','resident','maybe')", [`${h.TAG}-a@t.local`], '23514'));
  it('rejects a duplicate email (unique 23505)', () => fails("INSERT INTO users (name,email,password_hash,role) VALUES ('n',$1,'h','resident')", [user.email], '23505'));
  it('rejects an invalid escalation status (23514)', () => fails("INSERT INTO escalations (admin_id, subject, message, status) VALUES ($1,'s','m','weird')", [user.id], '23514'));
  it('rejects a NULL title (not null 23502)', () => fails('INSERT INTO reports (user_id, category_id, area_id, title, latitude, longitude) VALUES ($1,1,$2,NULL,6.1,100.3)', [user.id, A], '23502'));
  it('deleting a user cascades to that user reports (documents current ON DELETE CASCADE)', async () => {
    const u = await h.mkUser('resident', { label: 'casc' });
    const id = await h.seedReport(u, A);
    await h.pool.query('DELETE FROM users WHERE id = $1', [u.id]);
    assert.equal((await h.pool.query('SELECT 1 FROM reports WHERE id = $1', [id])).rowCount, 0);
  });
  it('deleting a report cascades to its status history', async () => {
    const id = await h.seedReport(user, A);
    await h.pool.query("INSERT INTO report_updates (report_id, admin_id, old_status, new_status) VALUES ($1,$2,'submitted','verified')", [id, user.id]);
    await h.pool.query('DELETE FROM reports WHERE id = $1', [id]);
    assert.equal((await h.pool.query('SELECT 1 FROM report_updates WHERE report_id = $1', [id])).rowCount, 0);
  });
});
