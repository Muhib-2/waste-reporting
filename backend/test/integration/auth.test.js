const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const h = require('./helpers');
const { request, app } = h;

describe('authentication', () => {
  let kotaSetar;
  before(async () => { kotaSetar = await h.areaId('Kota Setar'); });
  after(h.cleanup);

  const body = (o = {}) => ({ name: 'Test Resident', email: `${h.TAG}-reg-${Math.random().toString(36).slice(2)}@test.local`, password: 'longenough1', ...o });

  it('registers a resident (201) with role resident', async () => {
    const r = await request(app).post('/api/auth/register').send(body());
    assert.equal(r.status, 201);
    assert.equal(r.body.role, 'resident');
    assert.equal(r.body.password_hash, undefined);
    await h.pool.query('DELETE FROM users WHERE id = $1', [r.body.id]);
  });

  it('rejects a 7-character password (minimum 8)', async () => {
    const r = await request(app).post('/api/auth/register').send(body({ password: '1234567' }));
    assert.equal(r.status, 400);
  });

  it('accepts an 8-character password', async () => {
    const r = await request(app).post('/api/auth/register').send(body({ password: '12345678' }));
    assert.equal(r.status, 201);
    await h.pool.query('DELETE FROM users WHERE id = $1', [r.body.id]);
  });

  it('rejects an invalid email and a missing name', async () => {
    assert.equal((await request(app).post('/api/auth/register').send(body({ email: 'nope' }))).status, 400);
    assert.equal((await request(app).post('/api/auth/register').send(body({ name: '  ' }))).status, 400);
  });

  it('rejects a duplicate email (400)', async () => {
    const b = body();
    const first = await request(app).post('/api/auth/register').send(b);
    const second = await request(app).post('/api/auth/register').send({ ...b, email: b.email.toUpperCase() });
    assert.equal(second.status, 400);
    await h.pool.query('DELETE FROM users WHERE id = $1', [first.body.id]);
  });

  it('cleaner sign-up is created pending and inactive, and cannot log in', async () => {
    const email = `${h.TAG}-cl@test.local`;
    const r = await request(app).post('/api/auth/register-cleaner').send({ name: 'C', email, password: 'longenough1', phone: '0123456789', area_id: kotaSetar, location_consent: true });
    assert.equal(r.status, 201);
    assert.equal(r.body.approval_status, 'pending');
    const row = (await h.pool.query('SELECT is_active, approval_status, role FROM users WHERE id = $1', [r.body.id])).rows[0];
    assert.deepEqual(row, { is_active: false, approval_status: 'pending', role: 'cleaner' });
    const l = await request(app).post('/api/auth/login').send({ email, password: 'longenough1' });
    assert.equal(l.status, 403);
    await h.pool.query('DELETE FROM audit_log WHERE actor_id = $1', [r.body.id]);
    await h.pool.query('DELETE FROM users WHERE id = $1', [r.body.id]);
  });

  it('cleaner sign-up without location consent is refused (400) and records nothing', async () => {
    const email = `${h.TAG}-nc@test.local`;
    const r = await request(app).post('/api/auth/register-cleaner').send({ name: 'C', email, password: 'longenough1', phone: '0123456789', area_id: kotaSetar });
    assert.equal(r.status, 400);
    assert.equal((await h.pool.query('SELECT 1 FROM users WHERE email = $1', [email])).rowCount, 0);
    const r2 = await request(app).post('/api/auth/register-cleaner').send({ name: 'C', email, password: 'longenough1', phone: '0123456789', area_id: kotaSetar, location_consent: 'yes' });
    assert.equal(r2.status, 400, 'only boolean true counts');
  });

  it('cleaner sign-up with consent stores the consent time', async () => {
    const email = `${h.TAG}-yc@test.local`;
    const r = await request(app).post('/api/auth/register-cleaner').send({ name: 'C', email, password: 'longenough1', phone: '0123456789', area_id: kotaSetar, location_consent: true });
    assert.equal(r.status, 201);
    const row = (await h.pool.query('SELECT location_consent_at FROM users WHERE id = $1', [r.body.id])).rows[0];
    assert.ok(row.location_consent_at);
    await h.pool.query('DELETE FROM audit_log WHERE actor_id = $1', [r.body.id]);
    await h.pool.query('DELETE FROM users WHERE id = $1', [r.body.id]);
  });

  it('cleaner sign-up validates phone, district and password', async () => {
    const base = { name: 'C', email: `${h.TAG}-cl2@test.local`, password: 'longenough1', phone: '0123456789', area_id: kotaSetar, location_consent: true };
    assert.equal((await request(app).post('/api/auth/register-cleaner').send({ ...base, phone: 'abc' })).status, 400);
    assert.equal((await request(app).post('/api/auth/register-cleaner').send({ ...base, area_id: 999999 })).status, 400);
    assert.equal((await request(app).post('/api/auth/register-cleaner').send({ ...base, password: 'short' })).status, 400);
  });

  it('logs in with correct credentials and returns a token without the password hash', async () => {
    const u = await h.mkUser('resident');
    const r = await request(app).post('/api/auth/login').send({ email: u.email, password: h.PASSWORD });
    assert.equal(r.status, 200);
    assert.ok(r.body.token);
    assert.equal(JSON.stringify(r.body).includes('password_hash'), false);
  });

  it('rejects wrong password and unknown email with the same 401 message', async () => {
    const u = await h.mkUser('resident');
    const a = await request(app).post('/api/auth/login').send({ email: u.email, password: 'wrong-password' });
    const b = await request(app).post('/api/auth/login').send({ email: 'nobody@test.local', password: 'wrong-password' });
    assert.equal(a.status, 401); assert.equal(b.status, 401);
    assert.equal(a.body.error, b.body.error);
  });

  it('refuses a disabled account at login (403)', async () => {
    const u = await h.mkUser('resident', { active: false });
    const r = await request(app).post('/api/auth/login').send({ email: u.email, password: h.PASSWORD });
    assert.equal(r.status, 403);
  });

  it('refuses an unapproved (pending) cleaner at login (403)', async () => {
    const u = await h.mkUser('cleaner', { area: kotaSetar, approved: false, active: false });
    const r = await request(app).post('/api/auth/login').send({ email: u.email, password: h.PASSWORD });
    assert.equal(r.status, 403);
  });

  it('no token -> 401; garbage token -> 401; tampered signature -> 401', async () => {
    assert.equal((await request(app).get('/api/auth/me')).status, 401);
    assert.equal((await request(app).get('/api/auth/me').set('Authorization', 'Bearer abc.def.ghi')).status, 401);
    const u = await h.login(await h.mkUser('resident'));
    const tampered = u.token.slice(0, -2) + (u.token.endsWith('aa') ? 'bb' : 'aa');
    assert.equal((await request(app).get('/api/auth/me').set('Authorization', `Bearer ${tampered}`)).status, 401);
  });

  it('an expired token is refused (401)', async () => {
    const u = await h.mkUser('resident');
    const expired = jwt.sign({ id: u.id, role: 'resident' }, process.env.JWT_SECRET, { expiresIn: -10 });
    assert.equal((await request(app).get('/api/auth/me').set('Authorization', `Bearer ${expired}`)).status, 401);
  });

  it('a token signed with another secret, and an unsigned "alg none" token, are refused', async () => {
    const u = await h.mkUser('resident');
    const wrong = jwt.sign({ id: u.id }, 'another-secret');
    assert.equal((await request(app).get('/api/auth/me').set('Authorization', `Bearer ${wrong}`)).status, 401);
    const none = Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url') + '.' + Buffer.from(JSON.stringify({ id: u.id })).toString('base64url') + '.';
    assert.equal((await request(app).get('/api/auth/me').set('Authorization', `Bearer ${none}`)).status, 401);
  });

  it('a user disabled after login is blocked on the next request (403)', async () => {
    const u = await h.login(await h.mkUser('resident'));
    assert.equal((await request(app).get('/api/auth/me').set(h.as(u))).status, 200);
    await h.pool.query('UPDATE users SET is_active = false WHERE id = $1', [u.id]);
    assert.equal((await request(app).get('/api/auth/me').set(h.as(u))).status, 403);
  });

  it('the role in a forged token payload does not grant admin rights (role is read from the database)', async () => {
    const u = await h.mkUser('resident');
    const forged = jwt.sign({ id: u.id, role: 'superadmin' }, process.env.JWT_SECRET, { expiresIn: '1h' });
    assert.equal((await request(app).get('/api/admins').set('Authorization', `Bearer ${forged}`)).status, 403);
  });
});
