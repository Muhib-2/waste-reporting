const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { inspectImage } = require('../../src/lib/imageCheck');
const fx = (n) => fs.readFileSync(path.join(__dirname, '..', 'fixtures', n));

const chunk = (type, data) => {
  const t = Buffer.from(type, 'latin1'); const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(zlib.crc32(Buffer.concat([t, data])));
  return Buffer.concat([len, t, data, crc]);
};
const SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const ihdr = (w, h, depth = 8, color = 2) => { const b = Buffer.alloc(13); b.writeUInt32BE(w, 0); b.writeUInt32BE(h, 4); b[8] = depth; b[9] = color; return chunk('IHDR', b); };
const png = (w, h, raw) => Buffer.concat([SIG, ihdr(w, h), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);

test('accepts real PNG (RGB, RGBA, palette) and JPEG (baseline, progressive) files', () => {
  for (const f of ['photo.png', 'photo-rgba.png', 'photo-palette.png', 'photo.jpg', 'photo-progressive.jpg']) {
    const r = inspectImage(fx(f));
    assert.equal(r.ok, true, f);
    assert.equal(r.width, 96); assert.equal(r.height, 64);
    assert.equal(r.mime, f.endsWith('png') ? 'image/png' : 'image/jpeg');
  }
});

test('rejects text, PHP, HTML, an empty file and a PDF', () => {
  for (const b of ['<?php echo 1; ?>', '<html></html>', '%PDF-1.4', 'GIF89a....', '']) assert.equal(inspectImage(Buffer.from(b)).ok, false, JSON.stringify(b));
});

test('rejects a PNG signature followed by garbage', () => {
  assert.equal(inspectImage(Buffer.concat([SIG, Buffer.from('garbage-not-a-real-png-chunk-at-all')])).ok, false);
});

test('rejects a truncated PNG and a truncated JPEG', () => {
  const p = fx('photo.png'), j = fx('photo.jpg');
  assert.equal(inspectImage(p.subarray(0, p.length >> 1)).ok, false);
  assert.equal(inspectImage(p.subarray(0, p.length - 12)).ok, false, 'no IEND');
  assert.equal(inspectImage(j.subarray(0, j.length >> 1)).ok, false);
  assert.equal(inspectImage(j.subarray(0, j.length - 2)).ok, false, 'no EOI');
});

test('rejects a PNG with a flipped byte in its image data (checksum) and a JPEG with no header', () => {
  const p = Buffer.from(fx('photo.png'));
  p[Math.floor(p.length / 2)] ^= 0xff;
  assert.equal(inspectImage(p).ok, false);
  assert.equal(inspectImage(Buffer.from([0xff, 0xd8, 0xff, 0xd9])).ok, false);
});

test('rejects data after the PNG end marker', () => {
  assert.equal(inspectImage(Buffer.concat([fx('photo.png'), Buffer.from('<?php ?>')])).ok, false);
});

test('tolerates extra data after a JPEG end marker (phone motion photos)', () => {
  assert.equal(inspectImage(Buffer.concat([fx('photo.jpg'), Buffer.from('extra-block')])).ok, true);
});

test('a well-formed small PNG built by hand is accepted; wrong decompressed size is rejected', () => {
  const w = 4, h = 3;
  assert.equal(inspectImage(png(w, h, Buffer.alloc(h * (1 + w * 3)))).ok, true);
  assert.equal(inspectImage(png(w, h, Buffer.alloc(h * (1 + w * 3) - 5))).ok, false, 'too little data');
});

test('rejects a decompression bomb: a tiny PNG whose data inflates to 20 MB', () => {
  const bomb = png(100, 100, Buffer.alloc(20 * 1024 * 1024));
  assert.ok(bomb.length < 100 * 1024, `fixture is ${bomb.length} bytes, small as intended`);
  assert.equal(inspectImage(bomb).ok, false);
});

test('rejects absurd declared dimensions', () => {
  const big = Buffer.concat([SIG, ihdr(30000, 30000), chunk('IDAT', zlib.deflateSync(Buffer.alloc(10))), chunk('IEND', Buffer.alloc(0))]);
  assert.equal(inspectImage(big).ok, false);
});
