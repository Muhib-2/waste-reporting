const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');
const { request, app } = h;

describe('role-based access control', () => {
  const U = {};
  let A, B;
  before(async () => {
    A = await h.areaId('Kota Setar'); B = await h.areaId('Kulim');
    U.resident = await h.login(await h.mkUser('resident'));
    U.cleaner = await h.login(await h.mkUser('cleaner', { area: A }));
    U.admin = await h.login(await h.mkUser('admin', { area: A }));
    U.superadmin = await h.login(await h.mkUser('superadmin'));
  });
  after(h.cleanup);

  // [method, path, body, roles allowed]. "Allowed" means the request passes the role check (any non-401/403).
  const ALL = ['resident', 'cleaner', 'admin', 'superadmin'];
  const M = [
    ['get', '/api/admins', null, ['superadmin']],
    ['get', '/api/audit', null, ['superadmin']],
    ['get', '/api/stats', null, ['admin', 'superadmin']],
    ['get', '/api/stats/admins', null, ['superadmin']],
    ['get', '/api/cleaners', null, ['admin', 'superadmin']],
    ['post', '/api/cleaners', {}, ['admin', 'superadmin']],
    ['get', '/api/jobs', null, ['cleaner']],
    ['get', '/api/jobs/available', null, ['cleaner']],
    ['post', '/api/jobs/999999/take', {}, ['cleaner']],
    ['post', '/api/areas', {}, ['superadmin']],
    ['patch', '/api/areas/999999', {}, ['superadmin']],
    ['delete', '/api/areas/999999', null, ['superadmin']],
    ['post', '/api/admins', {}, ['superadmin']],
    ['get', '/api/escalations', null, ['admin', 'superadmin']],
    ['post', '/api/escalations', {}, ['admin']],
    ['patch', '/api/escalations/999999', {}, ['superadmin']],
    ['patch', '/api/reports/999999/status', { status: 'verified' }, ['admin', 'superadmin']],
    ['patch', '/api/reports/999999/assign', {}, ['superadmin']],
    ['patch', '/api/reports/999999/cleaner', { cleaner_id: 1 }, ['admin', 'superadmin']],
    ['patch', '/api/reports/999999/send-back', { note: 'x' }, ['admin', 'superadmin']],
    ['delete', '/api/reports/999999', null, ['admin', 'superadmin']],
    ['post', '/api/reports', {}, ['resident']],
    ['get', '/api/reports', null, ALL],
    ['get', '/api/auth/me', null, ALL],
  ];

  for (const [method, path, body, allowed] of M) {
    it(`${method.toUpperCase()} ${path}: anonymous gets 401`, async () => {
      const r = body === null ? await request(app)[method](path) : await request(app)[method](path).send(body);
      assert.equal(r.status, 401);
    });
    for (const role of ALL) {
      const ok = allowed.includes(role);
      it(`${method.toUpperCase()} ${path}: ${role} is ${ok ? 'allowed' : 'forbidden (403)'}`, async () => {
        const r0 = request(app)[method](path).set(h.as(U[role]));
        const r = body === null ? await r0 : await r0.send(body);
        if (ok) assert.notEqual(r.status, 403, `${role} should pass the role check, got ${r.status} ${JSON.stringify(r.body)}`);
        else assert.equal(r.status, 403, `${role} should be refused, got ${r.status}`);
        assert.notEqual(r.status, 401);
      });
    }
  }

  it('public endpoints work without login', async () => {
    for (const p of ['/api/health', '/api/categories', '/api/areas', '/api/stats/public', '/api/areas/detect?lat=6.12&lng=100.36']) {
      assert.equal((await request(app).get(p)).status, 200, p);
    }
  });

  it('visitors cannot list reports (401)', async () => {
    assert.equal((await request(app).get('/api/reports')).status, 401);
  });
});
