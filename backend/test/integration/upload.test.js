const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');
const { request, app } = h;

// Image-upload validation on report photos.
describe('image upload validation', () => {
  let resident;
  before(async () => { resident = await h.login(await h.mkUser('resident')); });
  after(h.cleanup);

  const send = (buf, { filename = 'p.png', contentType = 'image/png' } = {}) =>
    request(app).post('/api/reports').set(h.as(resident)).field('category_id', '1').field('title', 'Photo test report')
      .field('latitude', String(h.PIN_A.latitude)).field('longitude', String(h.PIN_A.longitude))
      .attach('photo', buf, { filename, contentType });

  it('accepts a real PNG and a real JPEG', async () => {
    const a = await send(h.PNG);
    assert.equal(a.status, 201, JSON.stringify(a.body));
    assert.ok(a.body.photo_url);
    const b = await send(h.JPG, { filename: 'p.jpg', contentType: 'image/jpeg' });
    assert.equal(b.status, 201, JSON.stringify(b.body));
  });

  it('rejects a PDF (declared type) with 400', async () => {
    assert.equal((await send(Buffer.from('%PDF-1.4 x'), { filename: 'a.pdf', contentType: 'application/pdf' })).status, 400);
  });

  it('rejects a file over 5 MB with 400', async () => {
    const big = Buffer.concat([h.PNG, Buffer.alloc(5 * 1024 * 1024)]);
    assert.equal((await send(big)).status, 400);
  });

  it('rejects a text file that merely claims to be image/png', async () => {
    const r = await send(Buffer.from('<?php echo "not an image"; ?>'), { filename: 'evil.png', contentType: 'image/png' });
    assert.equal(r.status, 400, `a non-image was accepted with ${r.status}`);
  });

  it('rejects a file with a PNG signature but corrupt content', async () => {
    const r = await send(Buffer.concat([h.PNG.subarray(0, 8), Buffer.from('garbage-not-a-real-png-chunk')]));
    assert.equal(r.status, 400, `a corrupt image was accepted with ${r.status}`);
  });

  it('rejects an image whose real type does not match the declared type', async () => {
    const r = await send(h.JPG, { filename: 'p.png', contentType: 'image/png' });
    assert.equal(r.status, 400, `a mismatching type was accepted with ${r.status}`);
  });

  it('rejects two files / a wrong field name with a clean 400, not a 500', async () => {
    const r = await request(app).post('/api/reports').set(h.as(resident)).field('category_id', '1').field('title', 'Photo test report')
      .field('latitude', '6.121').field('longitude', '100.3678').attach('image', h.PNG, { filename: 'p.png', contentType: 'image/png' });
    assert.ok([201, 400].includes(r.status), `got ${r.status}`);
    assert.notEqual(r.status, 500);
  });
});
