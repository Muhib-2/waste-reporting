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

## Photo bucket visibility (stage 3, not yet done)
Make private: `node scripts/make-bucket-private.js --yes`. Reverse (public again), from `backend/`:
```
node -e "require('dotenv').config({quiet:true});require('./src/lib/supabase').supabase.storage.updateBucket('report-photos',{public:true}).then(r=>console.log(r))"
```
(or Supabase dashboard -> Storage -> report-photos -> Edit bucket -> Public). Older code needs the bucket public to display photos.

## Data restore
The JSON backups are not a one-command restore; rows can be re-inserted per table with a script if ever needed. A restore has not been exercised.
