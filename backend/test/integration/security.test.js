// Small limits, set BEFORE the app is loaded (this file runs in its own process).
process.env.LOGIN_RATE_LIMIT_MAX = '5';
process.env.SIGNUP_RATE_LIMIT_MAX = '4';
process.env.RATE_LIMIT_MAX = '150';
process.env.TRUST_PROXY = '1';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');
const { request, app, pool } = h;

// TRUST_PROXY=1: each test uses its own client address through X-Forwarded-For.
const from = (ip) => ({ 'X-Forwarded-For': ip });
const login = (ip, email, password) => request(app).post('/api/auth/login').set(from(ip)).send({ email, password });

describe('API security: rate limits, headers, TLS, pagination', () => {
  let A, user, resident, admin;
  before(async () => {
    A = await h.areaId('Kota Setar');
    user = await h.mkUser('resident');
    resident = await h.login(await h.mkUser('resident', { label: 'pager' }));
    admin = await h.login(await h.mkUser('admin', { area: A }));
    for (let i = 0; i < 5; i++) await h.seedReport(resident, A);
  });
  after(h.cleanup);

  it('brute force from one address: 5 wrong passwords are answered 401, the next attempt 429 (even with the right password)', async () => {
    for (let i = 0; i < 5; i++) assert.equal((await login('10.1.0.1', user.email, 'wrong-password')).status, 401, `attempt ${i + 1}`);
    const r = await login('10.1.0.1', user.email, h.PASSWORD);
    assert.equal(r.status, 429);
    assert.ok(r.headers['retry-after']);
  });

  it('brute force on one account from many addresses is stopped by the per-email limit', async () => {
    const email = `${h.TAG}-victim@test.local`;
    for (let i = 0; i < 5; i++) assert.equal((await login(`10.2.0.${i + 1}`, email, 'x')).status, 401);
    assert.equal((await login('10.2.0.99', email.toUpperCase(), 'x')).status, 429);
  });

  it('successful logins are not counted', async () => {
    const u = await h.mkUser('resident', { label: 'frequent' });
    for (let i = 0; i < 8; i++) assert.equal((await login('10.3.0.1', u.email, h.PASSWORD)).status, 200, `login ${i + 1}`);
  });

  it('sign-up is limited per address', async () => {
    const reg = () => request(app).post('/api/auth/register').set(from('10.4.0.1')).send({ name: '', email: 'x', password: 'y' });
    for (let i = 0; i < 4; i++) assert.equal((await reg()).status, 400);
    assert.equal((await reg()).status, 429);
  });

  it('the general limit applies to the API but not to the health check', async () => {
    let limited = false;
    for (let i = 0; i < 160 && !limited; i++) limited = (await request(app).get('/api/auth/me').set(from('10.5.0.1'))).status === 429;
    assert.ok(limited);
    assert.equal((await request(app).get('/api/health').set(from('10.5.0.1'))).status, 200);
  });

  it('security headers are set and the server does not announce Express', async () => {
    const r = await request(app).get('/api/health').set(from('10.6.0.1'));
    assert.equal(r.headers['x-content-type-options'], 'nosniff');
    assert.ok(r.headers['strict-transport-security']);
    assert.equal(r.headers['x-powered-by'], undefined);
  });

  it('CORS allows the configured frontend and no other site', async () => {
    const good = await request(app).get('/api/health').set(from('10.7.0.1')).set('Origin', 'http://localhost:5173');
    assert.equal(good.headers['access-control-allow-origin'], 'http://localhost:5173');
    const bad = await request(app).get('/api/health').set(from('10.7.0.1')).set('Origin', 'https://evil.example');
    assert.equal(bad.headers['access-control-allow-origin'], undefined);
  });

  it('a request body over 100 kB is refused', async () => {
    const r = await request(app).post('/api/auth/login').set(from('10.8.0.1')).send({ email: 'a@b.co', password: 'x'.repeat(200000) });
    assert.equal(r.status, 413);
  });

  it('database TLS verifies the certificate, refuses a wrong CA and forbids no-verify in production', async () => {
    const { sslConfig } = require('../../src/lib/dbSsl');
    assert.equal(sslConfig().rejectUnauthorized, true);
    assert.equal((await pool.query('select 1 as ok')).rows[0].ok, 1, 'connected with verification on');
    const { Client } = require('pg');
    const wrong = new Client({ connectionString: process.env.DATABASE_URL, ssl: { ca: require('tls').rootCertificates[0], rejectUnauthorized: true } });
    await assert.rejects(() => wrong.connect(), /certificate/i);
    const env = { ...process.env };
    try {
      process.env.DATABASE_SSL = 'no-verify'; process.env.NODE_ENV = 'production';
      assert.throws(() => sslConfig(), /not allowed/);
      process.env.DATABASE_SSL = 'off';
      assert.throws(() => sslConfig(), /Unknown/);
    } finally { delete process.env.DATABASE_SSL; process.env.NODE_ENV = env.NODE_ENV; }
  });

  it('pagination: without limit everything is returned; with limit, pages do not overlap and X-Total-Count is the full number', async () => {
    const get = (qs) => request(app).get(`/api/reports${qs}`).set(from('10.9.0.1')).set(h.as(resident));
    const all = await get('');
    assert.equal(all.body.length, 5);
    assert.equal(all.headers['x-total-count'], undefined);
    const p1 = await get('?limit=2'), p2 = await get('?limit=2&offset=2'), p3 = await get('?limit=2&offset=4');
    assert.deepEqual([p1.body.length, p2.body.length, p3.body.length], [2, 2, 1]);
    assert.equal(p1.headers['x-total-count'], '5');
    assert.deepEqual([...p1.body, ...p2.body, ...p3.body].map((x) => x.id), all.body.map((x) => x.id));
    for (const bad of ['?limit=0', '?limit=201', '?limit=abc', '?offset=-1', '?offset=1.5']) assert.equal((await get(bad)).status, 400, bad);
  });

  it('dashboard statistics are computed over all reports, independent of any page size', async () => {
    const r = await request(app).get('/api/stats').set(from('10.10.0.1')).set(h.as(admin));
    const total = r.body.by_status.reduce((n, s) => n + s.count, 0);
    const db = (await pool.query('select count(*)::int n from reports where area_id = $1', [A])).rows[0].n;
    assert.equal(total, db);
  });
});
