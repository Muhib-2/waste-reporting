// Shared helpers for integration tests. Everything runs against the TEST Supabase project only.
require('../setup-env');
const bcrypt = require('bcrypt');
const request = require('supertest');
const app = require('../../src/app');
const pool = require('../../src/db');
const { createClient } = require('@supabase/supabase-js');

const TAG = `it${Date.now().toString(36)}`;
const PASSWORD = 'Passw0rd!x';
let hash;
const created = { users: [] };

// Alor Setar (Kota Setar) and Kulim: two different districts.
const PIN_A = { latitude: 6.121, longitude: 100.3678 };
const PIN_B = { latitude: 5.365, longitude: 100.5617 };

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const JPG = Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=', 'base64');

async function areaId(name) {
  return (await pool.query('SELECT id FROM areas WHERE name = $1', [name])).rows[0].id;
}

async function mkUser(role, { area = null, approved = true, active = true, label } = {}) {
  hash = hash || (await bcrypt.hash(PASSWORD, 4));
  const email = `${TAG}-${label || role}-${created.users.length}@test.local`.toLowerCase();
  const { rows } = await pool.query(
    `INSERT INTO users (name, email, password_hash, role, area_id, is_active, approval_status, phone)
     VALUES ($1, $2, $3, $4, $5, $6, $7, '0123456789') RETURNING id`,
    [`${TAG} ${role}`, email, hash, role, area, active, approved ? 'approved' : 'pending']
  );
  const u = { id: rows[0].id, email, role, area };
  created.users.push(u.id);
  return u;
}

async function login(u) {
  const r = await request(app).post('/api/auth/login').send({ email: u.email, password: PASSWORD });
  if (r.status !== 200) throw new Error(`login failed for ${u.role}: ${r.status} ${JSON.stringify(r.body)}`);
  u.token = r.body.token;
  return u;
}
const as = (u) => ({ Authorization: `Bearer ${u.token}` });

async function mkReport(resident, { pin = PIN_A, category = 1, title = 'Overflowing bin near the market', area } = {}) {
  const req = request(app).post('/api/reports').set(as(resident))
    .field('category_id', String(category)).field('title', title)
    .field('latitude', String(pin.latitude)).field('longitude', String(pin.longitude));
  if (area) req.field('area_id', String(area));
  return req;
}

// Inserts a report row directly in a chosen state (for status / job tests).
async function seedReport(resident, areaIdValue, fields = {}) {
  const f = { status: 'submitted', ...fields };
  const { rows } = await pool.query(
    `INSERT INTO reports (user_id, category_id, area_id, title, latitude, longitude, status, cleaner_id, cleaner_done_at, after_photo_url)
     VALUES ($1, 1, $2, $3, 6.121, 100.3678, $4, $5, $6, $7) RETURNING id`,
    [resident.id, areaIdValue, `${TAG} seeded`, f.status, f.cleaner_id ?? null, f.cleaner_done_at ?? null, f.after_photo_url ?? null]
  );
  return rows[0].id;
}

async function cleanup() {
  const ids = created.users;
  if (ids.length) {
    await pool.query('DELETE FROM escalations WHERE admin_id = ANY($1) OR handled_by = ANY($1)', [ids]);
    await pool.query('DELETE FROM report_updates WHERE admin_id = ANY($1)', [ids]);
    await pool.query('DELETE FROM audit_log WHERE actor_id = ANY($1)', [ids]);
    await pool.query('DELETE FROM reports WHERE user_id = ANY($1) OR cleaner_id = ANY($1) OR assigned_to = ANY($1)', [ids]);
    await pool.query('DELETE FROM users WHERE id = ANY($1)', [ids]);
  }
  // Remove test photos (test project only).
  const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY);
  const walk = async (prefix) => {
    const { data } = await sb.storage.from('report-photos').list(prefix, { limit: 1000 });
    let out = [];
    for (const o of data || []) { const p = prefix ? `${prefix}/${o.name}` : o.name; if (o.id) out.push(p); else out = out.concat(await walk(p)); }
    return out;
  };
  const files = await walk('');
  if (files.length) await sb.storage.from('report-photos').remove(files);
  await pool.end();
}

module.exports = { request, app, pool, TAG, PASSWORD, PIN_A, PIN_B, PNG, JPG, areaId, mkUser, login, as, mkReport, seedReport, cleanup };
