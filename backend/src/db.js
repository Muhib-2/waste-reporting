const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });
const { Pool } = require('pg');
const { sslConfig } = require('./lib/dbSsl');

const num = (v, d) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : d);

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: sslConfig(),                                         // verified TLS (see lib/dbSsl.js)
  max: num(process.env.DB_POOL_MAX, 10),                    // Supabase session pooler: keep well under its pool size
  idleTimeoutMillis: num(process.env.DB_IDLE_TIMEOUT_MS, 30000),
  connectionTimeoutMillis: num(process.env.DB_CONNECT_TIMEOUT_MS, 10000),
  // No query may hang the API forever. Set by a command after connecting: Supabase's session pooler
  // ignores statement_timeout sent as a startup parameter. The pool waits for this before using a connection.
  onConnect: (client) => client.query(`SET statement_timeout = ${Math.trunc(num(process.env.DB_STATEMENT_TIMEOUT_MS, 15000))}`),
});

// An idle connection dropped by the network emits 'error' on the pool; without a listener Node would
// treat it as an uncaught exception and stop the server. The pool replaces the connection by itself.
pool.on('error', (err) => console.error('database pool error:', err.message));

module.exports = pool;
