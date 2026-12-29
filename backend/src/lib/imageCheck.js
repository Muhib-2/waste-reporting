// Checks that an uploaded file really is a well-formed PNG or JPEG, from its bytes (not from the
// client-declared type). No extra dependency: PNG chunks (structure, CRC, size of the decompressed
// data) and JPEG segments (markers, lengths, end marker) are parsed directly.
const zlib = require('zlib');

const MAX_SIDE = 20000;          // pixels
const MAX_PIXELS = 100e6;        // 100 megapixels (protects against decompression bombs)
const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const CHANNELS = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
const DEPTHS = { 0: [1, 2, 4, 8, 16], 2: [8, 16], 3: [1, 2, 4, 8], 4: [8, 16], 6: [8, 16] };

const bad = (reason) => ({ ok: false, reason });

function checkPng(buf) {
  if (buf.length < 8 + 25 + 12) return bad('PNG is too short');
  let pos = 8, first = true, sawIend = false, w = 0, h = 0, depth = 0, color = 0, interlace = 0;
  const idat = [];
  while (pos < buf.length) {
    if (sawIend) return bad('data after the PNG end marker');
    if (pos + 12 > buf.length) return bad('truncated PNG chunk');
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('latin1', pos + 4, pos + 8);
    if (len > buf.length || pos + 12 + len > buf.length) return bad('PNG chunk longer than the file');
    const body = buf.subarray(pos + 8, pos + 8 + len);
    const crc = buf.readUInt32BE(pos + 8 + len);
    if (zlib.crc32(buf.subarray(pos + 4, pos + 8 + len)) !== crc) return bad(`PNG chunk ${type} has a bad checksum`);
    if (first) {
      if (type !== 'IHDR' || len !== 13) return bad('PNG must start with an IHDR chunk');
      w = body.readUInt32BE(0); h = body.readUInt32BE(4); depth = body[8]; color = body[9]; interlace = body[12];
      if (!w || !h || w > MAX_SIDE || h > MAX_SIDE || w * h > MAX_PIXELS) return bad('PNG dimensions are not acceptable');
      if (!DEPTHS[color] || !DEPTHS[color].includes(depth) || body[10] !== 0 || body[11] !== 0 || interlace > 1) return bad('PNG header is invalid');
      first = false;
    } else if (type === 'IDAT') idat.push(body);
    else if (type === 'IEND') { if (len !== 0) return bad('invalid IEND'); sawIend = true; }
    pos += 12 + len;
  }
  if (!sawIend) return bad('PNG has no end marker (truncated)');
  if (!idat.length) return bad('PNG has no image data');
  // The image data must decompress to exactly the size the header promises (not larger: bomb, not smaller: truncated).
  const bits = w * CHANNELS[color] * depth;
  const rowBytes = Math.ceil(bits / 8) + 1;
  const expected = h * rowBytes;
  const limit = interlace ? Math.ceil(expected * 1.6) + 64 : expected;
  let out;
  try { out = zlib.inflateSync(Buffer.concat(idat), { maxOutputLength: limit + 1 }); } catch { return bad('PNG image data is corrupt or too large'); }
  if (!interlace && out.length !== expected) return bad('PNG image data has the wrong size');
  return { ok: true, mime: 'image/png', width: w, height: h };
}

function checkJpeg(buf) {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return bad('not a JPEG');
  const end = buf.length;
  let pos = 2, sof = false, w = 0, h = 0;
  while (pos < end) {
    if (buf[pos] !== 0xff) return bad('JPEG segment marker expected');
    while (buf[pos] === 0xff && pos < end) pos++;           // fill bytes
    const m = buf[pos++];
    if (m === 0xd9) return sof ? { ok: true, mime: 'image/jpeg', width: w, height: h } : bad('JPEG has no image header');
    if (m === 0x00 || m === 0x01 || (m >= 0xd0 && m <= 0xd8)) continue; // markers without a length
    if (pos + 2 > end) return bad('truncated JPEG segment');
    const len = buf.readUInt16BE(pos);
    if (len < 2 || pos + len > end) return bad('JPEG segment longer than the file');
    if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) {
      if (![0xc0, 0xc1, 0xc2].includes(m)) return bad('unsupported JPEG type');
      if (len < 8) return bad('invalid JPEG header');
      h = buf.readUInt16BE(pos + 3); w = buf.readUInt16BE(pos + 5);
      const comps = buf[pos + 7];
      if (buf[pos + 2] !== 8 || !w || !h || w > MAX_SIDE || h > MAX_SIDE || w * h > MAX_PIXELS || ![1, 3, 4].includes(comps)) return bad('JPEG dimensions are not acceptable');
      sof = true;
    }
    if (m === 0xda) {
      if (!sof) return bad('JPEG scan before header');
      // Entropy-coded data follows. 0xFF is always stuffed with 0x00 inside it, so a real end-of-image
      // marker (FF D9) must appear after it; a truncated file has none. Data after it (some phones append
      // extra blocks) is tolerated.
      if (buf.indexOf(Buffer.from([0xff, 0xd9]), pos + len) === -1) return bad('JPEG has no end marker (truncated)');
      return { ok: true, mime: 'image/jpeg', width: w, height: h };
    }
    pos += len;
  }
  return bad('JPEG ended unexpectedly');
}

// Returns { ok: true, mime, width, height } or { ok: false, reason }.
function inspectImage(buf) {
  if (!Buffer.isBuffer(buf) || buf.length === 0) return bad('empty file');
  if (buf.length >= 8 && buf.subarray(0, 8).equals(PNG_SIG)) return checkPng(buf);
  if (buf[0] === 0xff && buf[1] === 0xd8) return checkJpeg(buf);
  return bad('not a PNG or JPEG image');
}

module.exports = { inspectImage };
