const { describe, it, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');
const { pool } = h;

const TABLES = ['areas', 'audit_log', 'categories', 'escalations', 'report_updates', 'reports', 'users'];

describe('direct database access (migration 008)', () => {
  after(h.cleanup);

  it('row level security is enabled on all seven tables with no policy', async () => {
    const r = await pool.query("SELECT relname, relrowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind = 'r' ORDER BY 1");
    assert.deepEqual(r.rows.map((x) => x.relname), TABLES);
    assert.ok(r.rows.every((x) => x.relrowsecurity));
    assert.equal((await pool.query("SELECT count(*)::int n FROM pg_policies WHERE schemaname = 'public'")).rows[0].n, 0);
  });

  it('the public API roles cannot read, write or truncate any table', async () => {
    const client = await pool.connect();
    try {
      for (const role of ['anon', 'authenticated']) {
        for (const t of TABLES) {
          for (const sql of [`SELECT * FROM ${t} LIMIT 1`, `DELETE FROM ${t} WHERE false`, `TRUNCATE ${t}`]) {
            await client.query('BEGIN');
            await client.query(`SET LOCAL ROLE ${role}`);
            await assert.rejects(() => client.query(sql), (e) => e.code === '42501', `${role}: ${sql}`);
            await client.query('ROLLBACK');
          }
        }
      }
    } finally { client.release(); }
  });

  it('the new indexes exist', async () => {
    const r = await pool.query("SELECT indexname FROM pg_indexes WHERE schemaname = 'public' AND indexname IN ('idx_reports_user', 'idx_report_updates_report', 'idx_reports_assigned')");
    assert.equal(r.rowCount, 3);
  });

  it('the query time limit is active on pooled connections', async () => {
    // Supabase's session pooler ignores the startup parameter, so this asks the server what it really uses.
    const r = await pool.query('SHOW statement_timeout');
    assert.equal(r.rows[0].statement_timeout, '15s');
  });
});
