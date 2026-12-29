// Switches the LIVE photo bucket from public to private. Run it ONLY after the new backend (signed URLs)
// is running, otherwise existing images stop loading.
//   node scripts/make-bucket-private.js          -> dry run: shows what it would do, changes nothing
//   node scripts/make-bucket-private.js --yes    -> performs the change
// It first checks that every photo reference in the database can be turned into a working signed URL.
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });
const pool = require('../src/db');
const { supabase, BUCKET } = require('../src/lib/supabase');
const { toObjectPath, signPaths } = require('../src/lib/photos');

(async () => {
  const yes = process.argv.includes('--yes');
  const { data: buckets, error: le } = await supabase.storage.listBuckets();
  if (le) throw le;
  const b = buckets.find((x) => x.name === BUCKET);
  if (!b) throw new Error(`Bucket ${BUCKET} not found`);
  console.log(`Bucket ${BUCKET} is currently ${b.public ? 'PUBLIC' : 'private'}.`);

  const { rows } = await pool.query("SELECT id, photo_url, after_photo_url FROM reports WHERE photo_url IS NOT NULL OR after_photo_url IS NOT NULL");
  const refs = rows.flatMap((r) => [['photo_url', r.photo_url, r.id], ['after_photo_url', r.after_photo_url, r.id]].filter((x) => x[1]));
  const paths = refs.map((x) => toObjectPath(x[1]));
  const signed = await signPaths(paths);
  const missing = refs.filter((x, i) => !paths[i] || !signed.has(paths[i]));
  console.log(`${refs.length} photo references in ${rows.length} reports; ${refs.length - missing.length} can be signed.`);
  for (const m of missing) console.log(`  cannot sign: report ${m[2]} ${m[0]} = ${m[1]}`);

  if (!yes) { console.log('Dry run only. Re-run with --yes to make the bucket private.'); return; }
  if (!b.public) { console.log('Already private, nothing to do.'); return; }
  const { error } = await supabase.storage.updateBucket(BUCKET, { public: false, fileSizeLimit: 5 * 1024 * 1024 });
  if (error) throw error;
  console.log('Bucket is now private.');
})().catch((e) => { console.error('Failed:', e.message); process.exit(1); }).finally(() => pool.end());
