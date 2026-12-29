// Builds the schema, districts and photo bucket in the TEST Supabase project only.
// Run: node test/provision-test-db.js   (setup-env.js refuses anything that is not the test project)
require('./setup-env');
const { sslConfig } = require('../src/lib/dbSsl');
const fs = require('fs'), path = require('path');
const { Client } = require('pg');
const { createClient } = require('@supabase/supabase-js');

(async () => {
  const dbDir = path.join(__dirname, '..', '..', 'database');
  const c = new Client({ connectionString: process.env.DATABASE_URL, ssl: sslConfig() });
  await c.connect();
  const have = await c.query("SELECT count(*)::int n FROM information_schema.tables WHERE table_schema='public'");
  if (have.rows[0].n > 0) { console.log('Tables already exist, schema not re-applied.'); }
  else {
    await c.query(fs.readFileSync(path.join(dbDir, 'schema.sql'), 'utf8'));
    await c.query(fs.readFileSync(path.join(dbDir, 'seed_areas.sql'), 'utf8'));
    console.log('Schema and districts applied.');
  }
  // Later additive migrations (safe to repeat).
  await c.query(fs.readFileSync(path.join(dbDir, 'migration_007_location_consent.sql'), 'utf8'));
  await c.query(fs.readFileSync(path.join(dbDir, 'migration_008_indexes_rls.sql'), 'utf8'));
  const t = await c.query("SELECT (SELECT count(*) FROM areas)::int areas, (SELECT count(*) FROM categories)::int categories");
  console.log('rows:', t.rows[0]);
  await c.end();

  const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY);
  const { data: buckets, error: le } = await sb.storage.listBuckets();
  if (le) throw le;
  if (!buckets.some((b) => b.name === 'report-photos')) {
    const { error } = await sb.storage.createBucket('report-photos', { public: false, fileSizeLimit: 5 * 1024 * 1024 });
    if (error) throw error;
    console.log('Bucket report-photos created (private).');
  } else console.log('Bucket already exists.');
  const { data: b2 } = await sb.storage.listBuckets();
  console.log('buckets:', b2.map((b) => `${b.name} public=${b.public}`).join(', '));
})().catch((e) => { console.error('PROVISION FAILED:', String(e.message).replace(/postgresql:\/\/\S+/g, '<url>')); process.exit(1); });
