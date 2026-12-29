const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');
const { request, app, pool } = h;
const { createClient } = require('@supabase/supabase-js');

const sb = () => createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY);
const objectExists = async (p) => {
  const dir = p.split('/').slice(0, -1).join('/'); const name = p.split('/').pop();
  const { data } = await sb().storage.from('report-photos').list(dir, { limit: 1000 });
  return !!(data || []).find((o) => o.name === name);
};
const get = async (url) => { const r = await fetch(url); return { status: r.status, bytes: Buffer.from(await r.arrayBuffer()) }; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

describe('private photo storage and signed URLs', () => {
  const U = {};
  let A, B, reportId, beforePath;
  const upload = (who, pin = h.PIN_A) => request(app).post('/api/reports').set(h.as(who)).field('category_id', '1').field('title', 'Photo storage test')
    .field('latitude', String(pin.latitude)).field('longitude', String(pin.longitude)).attach('photo', h.PNG, { filename: 'p.png', contentType: 'image/png' });

  before(async () => {
    A = await h.areaId('Kota Setar'); B = await h.areaId('Kulim');
    U.resident = await h.login(await h.mkUser('resident'));
    U.other = await h.login(await h.mkUser('resident', { label: 'other' }));
    U.admin = await h.login(await h.mkUser('admin', { area: A }));
    U.adminB = await h.login(await h.mkUser('admin', { area: B, label: 'adminb' }));
    U.superadmin = await h.login(await h.mkUser('superadmin'));
    U.cleaner = await h.login(await h.mkUser('cleaner', { area: A }));
    U.cleanerB = await h.login(await h.mkUser('cleaner', { area: B, label: 'cleanerb' }));
    const r = await upload(U.resident);
    assert.equal(r.status, 201, JSON.stringify(r.body));
    reportId = r.body.id;
    beforePath = (await pool.query('SELECT photo_url FROM reports WHERE id = $1', [reportId])).rows[0].photo_url;
  });
  after(h.cleanup);

  it('new uploads are stored as an object path, not as a URL', () => {
    assert.ok(!/^https?:/.test(beforePath), beforePath);
    assert.match(beforePath, new RegExp(`^${U.resident.id}/`));
  });

  it('the API returns a signed URL and the signed URL serves the exact bytes', async () => {
    const r = await request(app).get(`/api/reports/${reportId}`).set(h.as(U.resident));
    assert.match(r.body.photo_url, /\/storage\/v1\/object\/sign\/report-photos\/.+token=/);
    const got = await get(r.body.photo_url);
    assert.equal(got.status, 200);
    assert.ok(got.bytes.equals(h.PNG));
  });

  it('the bucket is private: the old public URL form no longer works', async () => {
    const pub = `${process.env.SUPABASE_URL}/storage/v1/object/public/report-photos/${beforePath}`;
    const got = await get(pub);
    assert.notEqual(got.status, 200, `public URL answered ${got.status}`);
  });

  it('a signed URL for a tampered path or token does not work', async () => {
    const r = await request(app).get(`/api/reports/${reportId}`).set(h.as(U.resident));
    assert.notEqual((await get(r.body.photo_url.replace(/token=[^&]+/, 'token=abc'))).status, 200);
    assert.notEqual((await get(r.body.photo_url.replace(beforePath, `${beforePath}x`))).status, 200);
  });

  it('who receives a signed URL: owner, district admin and administrator yes; others get no URL', async () => {
    for (const who of ['resident', 'admin', 'superadmin']) {
      const r = await request(app).get(`/api/reports/${reportId}`).set(h.as(U[who]));
      assert.equal(r.status, 200, who);
      assert.ok(r.body.photo_url, who);
    }
    for (const who of ['other', 'adminB', 'cleaner', 'cleanerB']) {
      const r = await request(app).get(`/api/reports/${reportId}`).set(h.as(U[who]));
      assert.equal(r.status, 404, who);
      assert.equal(JSON.stringify(r.body).includes('sign'), false, who);
    }
    assert.equal((await request(app).get(`/api/reports/${reportId}`)).status, 401);
  });

  it('list endpoints sign too, only for rows the caller may see', async () => {
    const mine = await request(app).get('/api/reports').set(h.as(U.resident));
    assert.ok(mine.body.find((x) => x.id === reportId).photo_url.includes('/object/sign/'));
    const other = await request(app).get('/api/reports').set(h.as(U.other));
    assert.equal(other.body.length, 0);
    const adminB = await request(app).get('/api/reports').set(h.as(U.adminB));
    assert.ok(!adminB.body.some((x) => x.id === reportId));
  });

  it('available jobs show signed before photos to cleaners of that district only', async () => {
    await pool.query("UPDATE reports SET status = 'verified' WHERE id = $1", [reportId]);
    const a = await request(app).get('/api/jobs/available').set(h.as(U.cleaner));
    const mine = a.body.find((x) => x.id === reportId);
    assert.ok(mine && mine.photo_url.includes('/object/sign/'));
    assert.equal((await get(mine.photo_url)).status, 200);
    const b = await request(app).get('/api/jobs/available').set(h.as(U.cleanerB));
    assert.ok(!b.body.some((x) => x.id === reportId));
  });

  it('rows that still hold a full public URL (existing photos) are signed as well', async () => {
    const legacy = await h.seedReport(U.resident, A, { status: 'submitted' });
    const pub = `${process.env.SUPABASE_URL}/storage/v1/object/public/report-photos/${beforePath}`;
    await pool.query('UPDATE reports SET photo_url = $1 WHERE id = $2', [pub, legacy]);
    const r = await request(app).get(`/api/reports/${legacy}`).set(h.as(U.resident));
    assert.ok(r.body.photo_url.includes('/object/sign/'), r.body.photo_url);
    assert.equal((await get(r.body.photo_url)).status, 200);
  });

  it('a reference to a file that does not exist yields null, not a broken or raw link', async () => {
    const ghost = await h.seedReport(U.resident, A, { status: 'submitted' });
    await pool.query("UPDATE reports SET photo_url = 'no/such/file.png' WHERE id = $1", [ghost]);
    const r = await request(app).get(`/api/reports/${ghost}`).set(h.as(U.resident));
    assert.equal(r.status, 200);
    assert.equal(r.body.photo_url, null);
  });

  it('signed URLs expire (TTL set to 2 seconds for this test)', async () => {
    process.env.PHOTO_URL_TTL_SECONDS = '2';
    try {
      const r = await request(app).get(`/api/reports/${reportId}`).set(h.as(U.resident));
      assert.equal((await get(r.body.photo_url)).status, 200, 'works while fresh');
      await sleep(4500);
      const late = await get(r.body.photo_url);
      assert.notEqual(late.status, 200, `still served after expiry (${late.status})`);
    } finally { delete process.env.PHOTO_URL_TTL_SECONDS; }
  });

  it('the default lifetime is one hour', () => {
    assert.equal(require('../../src/lib/photos').ttl(), 3600);
  });

  describe('after photo, evidence and cleanup', () => {
    let jobId, firstAfter;
    it('the after photo is stored privately and signed for the admin', async () => {
      jobId = await h.seedReport(U.resident, A, { status: 'verified' });
      await request(app).post(`/api/jobs/${jobId}/take`).set(h.as(U.cleaner));
      const d = await request(app).post(`/api/jobs/${jobId}/done`).set(h.as(U.cleaner)).attach('photo', h.PNG, { filename: 'a.png', contentType: 'image/png' });
      assert.equal(d.status, 200, JSON.stringify(d.body));
      firstAfter = (await pool.query('SELECT after_photo_url FROM reports WHERE id = $1', [jobId])).rows[0].after_photo_url;
      assert.match(firstAfter, new RegExp(`^after/${jobId}/`));
      const r = await request(app).get(`/api/reports/${jobId}`).set(h.as(U.admin));
      assert.ok(r.body.after_photo_url.includes('/object/sign/'));
      assert.equal((await get(r.body.after_photo_url)).status, 200);
    });

    it('finishing again after a send-back keeps the first after photo as evidence (audit entry, file still stored)', async () => {
      await request(app).patch(`/api/reports/${jobId}/send-back`).set(h.as(U.admin)).send({ note: 'again' });
      const d = await request(app).post(`/api/jobs/${jobId}/done`).set(h.as(U.cleaner)).attach('photo', h.JPG, { filename: 'b.jpg', contentType: 'image/jpeg' });
      assert.equal(d.status, 200);
      const now = (await pool.query('SELECT after_photo_url FROM reports WHERE id = $1', [jobId])).rows[0].after_photo_url;
      assert.notEqual(now, firstAfter);
      const a = await pool.query("SELECT details FROM audit_log WHERE action = 'after_photo_superseded' AND target_id = $1", [jobId]);
      assert.equal(a.rowCount, 1);
      assert.equal(a.rows[0].details.photo, firstAfter);
      assert.equal(await objectExists(firstAfter), true, 'evidence file must still exist');
    });

    it('deleting a report removes both of its photos from storage', async () => {
      const cur = (await pool.query('SELECT photo_url, after_photo_url FROM reports WHERE id = $1', [jobId])).rows[0];
      await pool.query("UPDATE reports SET photo_url = $1 WHERE id = $2", [beforePath, jobId]);
      const del = await request(app).delete(`/api/reports/${jobId}`).set(h.as(U.admin));
      assert.equal(del.status, 200);
      assert.equal(await objectExists(cur.after_photo_url), false, 'after photo removed');
      assert.equal(await objectExists(beforePath), false, 'before photo removed');
      // (reportId's photo is the same object; it is gone now, which is the point of the check above)
    });

    it('if saving the report fails after the upload, the uploaded photo is removed (no orphan)', async () => {
      const orig = pool.query.bind(pool);
      pool.query = (sql, ...rest) => (typeof sql === 'string' && /INSERT INTO reports/.test(sql) ? Promise.reject(new Error('simulated database failure')) : orig(sql, ...rest));
      let r;
      try { r = await upload(U.resident); } finally { pool.query = orig; }
      assert.equal(r.status, 500);
      const { data } = await sb().storage.from('report-photos').list(String(U.resident.id), { limit: 1000 });
      const stored = (await pool.query('SELECT photo_url FROM reports WHERE user_id = $1', [U.resident.id])).rows.map((x) => x.photo_url);
      for (const o of data || []) assert.ok(stored.includes(`${U.resident.id}/${o.name}`), `orphan left in storage: ${o.name}`);
    });
  });
});
