// Private photo storage: the bucket is not public, so the API turns stored photo references into
// short-lived signed URLs. Signing happens only in responses that already passed the route's own
// authorization (a user only ever receives rows they are allowed to see).
const { supabase, BUCKET, pathFromPublicUrl } = require('./supabase');

const ttl = () => Number(process.env.PHOTO_URL_TTL_SECONDS) || 3600; // seconds

// The database holds either an object path (new uploads) or a full Supabase URL (older rows).
function toObjectPath(value) {
  if (!value || typeof value !== 'string') return null;
  if (!/^https?:\/\//i.test(value)) return value;
  const m = '/storage/v1/object/';
  const i = value.indexOf(m);
  if (i === -1) return null;
  const rest = value.slice(i + m.length).replace(/^(public|sign|authenticated)\//, '');
  if (!rest.startsWith(`${BUCKET}/`)) return pathFromPublicUrl(value);
  return decodeURIComponent(rest.slice(BUCKET.length + 1).split('?')[0]);
}

// Returns Map(object path -> signed URL). Missing objects are left out.
async function signPaths(paths) {
  const unique = [...new Set(paths.filter(Boolean))];
  const out = new Map();
  if (!unique.length) return out;
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(unique, ttl());
  if (error) throw new Error(`signing failed: ${error.message}`);
  for (const d of data) if (d.signedUrl && !d.error) out.set(d.path, d.signedUrl);
  return out;
}

const KEYS = ['photo_url', 'after_photo_url'];
const rowsOf = (body) => (Array.isArray(body) ? body : body && typeof body === 'object' ? [body] : []);

async function signBody(body) {
  const rows = rowsOf(body).filter((r) => r && typeof r === 'object');
  const paths = [];
  for (const r of rows) for (const k of KEYS) if (r[k]) paths.push(toObjectPath(r[k]));
  const signed = await signPaths(paths);
  for (const r of rows) for (const k of KEYS) if (r[k]) r[k] = signed.get(toObjectPath(r[k])) || null;
  return body;
}

// Express middleware: res.json() output is signed before it is sent.
function signedPhotos(req, res, next) {
  const send = res.json.bind(res);
  res.json = (body) => {
    signBody(body).then(send).catch((err) => {
      console.error('photo signing:', err.message);
      for (const r of rowsOf(body)) if (r && typeof r === 'object') for (const k of KEYS) if (k in r) r[k] = null; // never leak a raw reference
      send(body);
    });
    return res;
  };
  next();
}

async function removeObjects(values) {
  const paths = values.map(toObjectPath).filter(Boolean);
  if (!paths.length) return { removed: 0, error: null };
  const { error } = await supabase.storage.from(BUCKET).remove(paths);
  return { removed: error ? 0 : paths.length, error: error ? error.message : null };
}

module.exports = { toObjectPath, signPaths, signedPhotos, removeObjects, ttl };
