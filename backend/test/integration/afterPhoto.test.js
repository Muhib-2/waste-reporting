const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('zlib');
const h = require('./helpers');
const { request, app } = h;

// Same validation applies to the cleaner's "after" photo (POST /api/jobs/:id/done).
describe('after-photo upload validation', () => {
  let A, resident, cleaner, jobId;
  before(async () => {
    A = await h.areaId('Kota Setar');
    resident = await h.mkUser('resident');
    cleaner = await h.login(await h.mkUser('cleaner', { area: A }));
    jobId = await h.seedReport(resident, A, { status: 'in_progress', cleaner_id: cleaner.id });
  });
  after(h.cleanup);

  const send = (buf, { filename = 'a.png', contentType = 'image/png' } = {}) =>
    request(app).post(`/api/jobs/${jobId}/done`).set(h.as(cleaner)).attach('photo', buf, { filename, contentType });
  const stillOpen = async () => (await h.pool.query('SELECT cleaner_done_at, after_photo_url FROM reports WHERE id = $1', [jobId])).rows[0];

  it('rejects text, corrupt, truncated and type-mismatched files and leaves the job open', async () => {
    const cases = [
      ['text as png', Buffer.from('<?php system($_GET[1]); ?>'), {}],
      ['png signature + garbage', Buffer.concat([h.PNG.subarray(0, 8), Buffer.from('xxxxxxxxxxxxxxxxxxxxxxxxxxxx')]), {}],
      ['truncated png', h.PNG.subarray(0, h.PNG.length >> 1), {}],
      ['jpeg declared as png', h.JPG, {}],
      ['png declared as jpeg', h.PNG, { filename: 'a.jpg', contentType: 'image/jpeg' }],
      ['pdf', Buffer.from('%PDF-1.4'), { filename: 'a.pdf', contentType: 'application/pdf' }],
    ];
    for (const [label, buf, opt] of cases) {
      const r = await send(buf, opt);
      assert.equal(r.status, 400, `${label}: got ${r.status}`);
    }
    const row = await stillOpen();
    assert.equal(row.cleaner_done_at, null);
    assert.equal(row.after_photo_url, null);
  });

  it('rejects a file over 5 MB', async () => {
    assert.equal((await send(Buffer.concat([h.PNG, Buffer.alloc(5 * 1024 * 1024)]))).status, 400);
  });

  it('accepts a valid JPEG and records the after photo', async () => {
    const r = await send(h.JPG, { filename: 'a.jpg', contentType: 'image/jpeg' });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const row = await stillOpen();
    assert.ok(row.cleaner_done_at && row.after_photo_url);
  });
});
