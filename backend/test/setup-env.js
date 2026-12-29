// Loads backend/.env.test BEFORE the app (and its db pool) is required, and refuses to run
// unless the target is clearly a separate test project. This protects the live database.
const path = require('path');
const dotenv = require('dotenv');

const test = dotenv.parse(require('fs').existsSync(path.join(__dirname, '..', '.env.test'))
  ? require('fs').readFileSync(path.join(__dirname, '..', '.env.test')) : '');
const live = dotenv.parse(require('fs').existsSync(path.join(__dirname, '..', '.env'))
  ? require('fs').readFileSync(path.join(__dirname, '..', '.env')) : '');

function fail(msg) { throw new Error(`Refusing to run integration tests: ${msg}`); }

if (!test.DATABASE_URL) fail('backend/.env.test is missing or has no DATABASE_URL (see docs/testing.md).');
if (test.IS_TEST_DATABASE !== 'yes') fail('backend/.env.test must contain IS_TEST_DATABASE=yes to confirm this is NOT the live project.');
if (live.DATABASE_URL && test.DATABASE_URL === live.DATABASE_URL) fail('DATABASE_URL in .env.test equals the live DATABASE_URL.');
if (live.SUPABASE_URL && test.SUPABASE_URL === live.SUPABASE_URL) fail('SUPABASE_URL in .env.test equals the live SUPABASE_URL.');

// process.env wins over dotenv's later load of .env (dotenv never overrides existing vars).
// The suites make hundreds of requests from one address; rate limiting has its own test file, which sets
// small limits before requiring the app.
for (const k of ['RATE_LIMIT_MAX', 'LOGIN_RATE_LIMIT_MAX', 'SIGNUP_RATE_LIMIT_MAX']) if (!process.env[k]) process.env[k] = '100000';
Object.assign(process.env, test, { NODE_ENV: 'test' });
