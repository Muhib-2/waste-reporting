-- Indexes for the queries the API runs most, and lock-down of direct database access.
-- Additive and safe to run more than once. No row is changed.
CREATE INDEX IF NOT EXISTS idx_reports_user ON reports(user_id, created_at DESC);          -- "my reports"
CREATE INDEX IF NOT EXISTS idx_report_updates_report ON report_updates(report_id, created_at); -- status history
CREATE INDEX IF NOT EXISTS idx_reports_assigned ON reports(assigned_to);

-- The application never uses Supabase's REST API for tables: only the backend (role "postgres", which
-- bypasses RLS) reads and writes them. So the public API roles get no policy and no privilege at all.
ALTER TABLE areas ENABLE ROW LEVEL SECURITY;
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE report_updates ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE escalations ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated;
