# Rollback procedures

Backups live **outside** the repository: `C:\Users\muhib\Documents\waste-reporting-backups\backup-<timestamp>\`
(`tables/*.json`, `photos/`, `manifest.json` with SHA-256 hashes). They contain personal data; do not commit or share them.

## Migration 007 (`users.location_consent_at`)
What it does: adds one nullable column. No row is changed.
Roll back (only needed if the new backend must go back to the old code, and the old code does not use the column, so even leaving the column in place is harmless):
```sql
ALTER TABLE users DROP COLUMN IF EXISTS location_consent_at;   -- loses only the recorded consent times
```
Restoring the old backend code needs no database change.

## Backend code
`git checkout main` (or the commit before the `stabilization` branch) and restart: `cd backend && npm start`.
The old code still works with the new column present.

## Photo bucket visibility (live bucket is private since stage 3)
Make private again: `node scripts/make-bucket-private.js --yes`. Reverse (public again), from `backend/`:
```
node -e "require('dotenv').config({quiet:true});require('./src/lib/supabase').supabase.storage.updateBucket('report-photos',{public:true}).then(r=>console.log(r))"
```
(or Supabase dashboard -> Storage -> report-photos -> Edit bucket -> Public). Older code needs the bucket public to display photos.

## Migration 008 (indexes and row-level security)
Applied to the test and live databases. It changes no row. A rehearsal on the live database showed that the script below restores the permission state exactly. A copy is kept with the backup taken just before the migration (`rollback-008-live.sql`). The live database already had RLS on before 008, so leave RLS on. To undo it:
```sql
DROP INDEX IF EXISTS idx_reports_user, idx_report_updates_report, idx_reports_assigned;
```
The application does not use Supabase's public REST interface, so row-level security and the removed grants should not need undoing. If they must be, note that this **reopens direct table access** to the public roles:
```sql
ALTER TABLE areas DISABLE ROW LEVEL SECURITY;   -- repeat for users, categories, reports, report_updates, audit_log, escalations
GRANT ALL ON ALL TABLES IN SCHEMA public TO anon, authenticated;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO anon, authenticated;
```
Before applying it to the live database, note its current policies (the live database already had RLS enabled, with no policies).

## Security hardening code (commit e2121a2)
To return to the code before it: `git checkout 54b6c39` and restart the backend. That version does not verify the database certificate and has no rate limits.
If only the certificate check fails, investigate the certificate. `DATABASE_SSL=no-verify` is for local experiments and is refused when `NODE_ENV=production`.

## Data restore
The JSON backups are not a one-command restore; rows can be re-inserted per table with a script if ever needed. A restore has not been exercised.
