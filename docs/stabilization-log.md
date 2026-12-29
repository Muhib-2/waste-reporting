# Stabilization log

Chronological record of problems, changes, reasons, files and *actual* results. Nothing here is estimated.
Dates are intentionally omitted; use `git log` for commit order (branch `stabilization`).

## Step 0 - Backup and baseline
- Problem: frontend and cleaner/jobs/live/auto-assign backend code were untracked; no backup existed.
- Change: read-only backup script (kept outside the repo) wrote all 7 tables to JSON and downloaded the 4 stored photos.
  Verification: every file re-hashed (SHA-256) against the manifest, 0 mismatches. Row counts: areas 12, audit_log 76,
  categories 6, escalations 2, report_updates 10, reports 3, users 9. Restore was **not** exercised.
- Git: two baseline commits; secret scan of the added files found nothing; `.env` files ignored.

## Step 1 - Password length (BUG-001)
- Change: frontend minimum 8 (`validation.js`, `Register.jsx`), tests updated/added. Result: Vitest 15/15 (4 runs); one earlier run had 1 unexplained failure (BUG-002).

## Step 2 (partial) - Resident-only reporting, district validation
- `middleware/role.js` `requireResident`; `routes/reports.js` POST; frontend `ReporterRoute`, Home button.
- Server-side: pin must be inside Kedah even if `area_id` is given; a client-chosen district must be among the 4 nearest.
- Results so far: 4 unit tests pass (nearest ranking, Kedah box, role middleware). API-level tests: pending test database.

## Step 3 - Status life cycle
- `lib/statusFlow.js`, `routes/reports.js` PATCH status -> HTTP 409 on invalid transition; resolving a cleaner's job needs finished job + after photo.
- Results so far: 7 unit tests pass (incl. exhaustive 5x5). API-level tests: pending.

## UI revert
- Home headings (4), two sub-lines and the district-map frame restored to the pre-redesign classes (`font-bold text-slate-900`, `text-slate-500`, `rounded-2xl border-slate-200 shadow-sm`). Build passes. Not visually compared in a browser by me.

## District boundary investigation (analysis only, nothing implemented)
- Dataset: geoBoundaries gbOpen MYS ADM2, "year represented 2020", CC BY 3.0, source citypopulation.de; 12 Kedah districts present, 3,356 vertices in total (generalised, not survey grade).
- Checks run on a local copy (not in the repo): 12/12 seed main-town coordinates fall inside their own polygon; 0 overlaps on a 0.01-degree grid (7,716 points).
- Against the polygons as reference: the current nearest-main-town method gives the polygon district for 78.50% of grid points; the true district is within the 3 nearest for 98.86% and within the 4 nearest for 100.00%.
- Limits: polygons are the only reference, not official JUPEM data; coastline and border accuracy at street level is unverified.

## Test environment
- Separate Supabase project (eu-west-1 session pooler), provisioned by `backend/test/provision-test-db.js`: `schema.sql` + `seed_areas.sql` applied (12 districts, 6 categories) and a **private** `report-photos` bucket created. Credentials are only in the Git-ignored `backend/.env.test`; the live `backend/.env` was not touched. The harness refuses to run if the test and live URLs match.

## Backend test results (actual, per file, test database)
| File | Tests | Passed | Failed |
|---|---|---|---|
| unit (districts, role, statusFlow) | 11 | 11 | 0 |
| auth.test.js | 16 | 16 | 0 |
| rbac.test.js (role x endpoint matrix, 24 endpoints x 5 identities + public checks) | 128 | 128 (first run: 122 pass, 6 cancelled by a test-structure error, fixed by moving them) | 0 |
| district.test.js | 6 | 6 | 0 |
| reports.test.js | 9 | 9 | 0 |
| status.test.js | 13 | 13 | 0 |
| jobs.test.js (incl. 5-way concurrent take) | 7 | 7 | 0 |
| constraints.test.js | 10 | 10 | 0 |
| upload.test.js | 7 | 4 | **3** (BUG-003, genuine defect) |
Run times are in the console output only; the totals above come from the runner summary lines. Files were run one at a time, so a single combined `npm test` run has not yet been recorded.
Local DNS timeouts (BUG-004) cancelled some runs; they were repeated and the repeat result is the one recorded.

## Update: boundaries, uploads, private photos, assignment, live tracking
- **District boundaries:** polygons (geoBoundaries gbOpen MYS ADM2, CC BY 3.0) replace the 4-nearest rule; 500 m border tolerance measured to the chosen district's own polygon; fallback to nearest town only if the data file cannot be loaded. See `district-boundaries.md`.
- **Image uploads (BUG-003):** `lib/imageCheck.js` parses PNG chunks (CRC, decompressed size) and JPEG segments; type mismatch, corrupt, truncated and oversized-dimension files are refused for before and after photos.
- **Private photos:** responses carry 1-hour signed URLs (`PHOTO_URL_TTL_SECONDS`); new uploads store object paths; older rows with full URLs are still signed; failed inserts remove their upload; deleting a report removes both photos; a replaced after photo is kept and logged (`after_photo_superseded`). The **live bucket has not been changed**; `scripts/make-bucket-private.js` (dry run by default) must be run after the new backend is running.
- **Live tracking:** migration 007 (`users.location_consent_at`), consent endpoints, server ignores locations without consent, Origin check, approved+active cleaners only, crash fix (BUG-006), numeric validation (BUG-007).
- **Results:** see `test-report.md` (277/277 backend, 15/15 frontend).

## Needed on the LIVE database before the new backend is started
`database/migration_007_location_consent.sql` (additive column; not yet applied to the live database).

## Live rollout, stages 1-3 (actual results)
**Stage 1 - migration 007 on the live database.** Fresh backup taken first: 0 integrity mismatches (SHA-256), and its 7 tables and 4 photo files were identical to the first backup (so live data was unchanged since). Migration SQL reviewed (one `ADD COLUMN IF NOT EXISTS`, nullable). Already applied and exercised on the test database. Applied inside a transaction that compared a hash of every existing column of all 7 tables before and after: identical. Column now present (`timestamptz`, nullable); row counts areas 12, audit_log 76, categories 6, escalations 2, report_updates 10, reports 3, users 9; 0 consent values set. Rollback: `docs/rollback.md`.
**Stage 2 - backend restart.** Old process (PID 26692, old code) stopped by PID, new code started. Smoke tests (GET and WebSocket only; counts identical before and after): health ok; categories 200; wrong-password login 401; tokens for an existing resident, cleaner, district admin and administrator accepted with the right roles (tokens were signed with the server secret because the account passwords are not known to the assistant, so the password login path itself was **not** exercised; please log in by hand once); administrator sees 3 of 3 reports; both live before-photos returned as signed URLs and loaded (HTTP 200, 1,002,558 bytes each); status history returned (3 entries for the sampled report); dashboard statistics for administrator and district admin 200; public statistics 200; admin-only endpoints refuse a resident; WebSocket admin gets `ready` + `snapshot`; WebSocket cleaner `ready`; a WebSocket from `https://evil.example` was refused with 403. Limits of this check: the sampled district admin has no reports in their district (so district filtering was shown only as "0 rows, none from other districts"); the live data has 0 after photos, so the after-photo display was not exercised live; WebSocket location sharing was not exercised live (it would only hold data in memory).
**Stage 3 - private bucket, dry run only.** Bucket `report-photos` is currently PUBLIC. 2 photo references in 2 reports; 2 can be signed. `--yes` has NOT been run. Note: the bucket holds 4 files; 2 are not referenced by any report (earlier after-photos that were cleared when jobs were reassigned). They are kept, are not shown anywhere, and become unreachable by URL once the bucket is private.

## Stage 3 - live bucket made private (actual results)
- Dry run repeated first: still PUBLIC, 2 of 2 references signable, 4 stored objects (same as the backup).
- `node scripts/make-bucket-private.js --yes` -> "Bucket is now private."
- Verification: bucket `public=false`; all 4 files still stored (the 2 unreferenced after photos under `after/20/` were kept, nothing deleted); for both reports with photos the administrator and the owner received signed URLs that loaded (HTTP 200, 1,002,558 bytes); the old public URLs now answer HTTP 400; anonymous requests 401; every other resident, other-district admin and unassigned cleaner got 404 and no URL. One check in my script reported cleaner #57 receiving report 19 - #57 is the cleaner assigned to that report, so this is authorised (script error, not a defect).
- Records: areas, categories, escalations, report_updates and reports are identical to the pre-migration backup (hash). `users` differs only by the new column. `audit_log` has 6 new rows (ids 192-197, 18:23-18:26 UTC) from real use of the app after the restart: two cleaners gave location consent through the new "I agree" button, a district admin logged in and deactivated/reactivated a cleaner, the administrator logged in. None came from the scripts. These real logins are the first evidence that the password login path works on the new backend.
- Frontend: no frontend file changed for this step; images get their URL from the API as before.

## Stage 4 - security and database hardening
- **TLS:** the database connection previously did not verify the server certificate (`rejectUnauthorized: false`). Verification with the system certificates failed, so the public Supabase root certificate was added (`backend/certs/`). Result: verified connection works on the test and live databases; a wrong certificate is refused.
- **Rate limits:** general 600 per 15 minutes per address; failed logins 10 per 15 minutes per address and per e-mail; sign-ups 20 per hour. Request body limit 100 KB; login tokens restricted to HS256; the server refuses to start with a JWT secret under 32 characters.
- **Database pool:** maximum size, idle, connection and statement time limits, and an error listener.
- **Pagination:** optional on `GET /api/reports`. The screens still load the full list.
- **Indexes and row-level security:** `migration_008_indexes_rls.sql`, applied to the **test database only**. Finding on the live database: RLS was on with no policies, but the public `anon` and `authenticated` roles still held all table privileges; the backend role is `postgres` and bypasses RLS.
- **Deployment preparation:** `render.yaml`, `frontend/vercel.json`, environment examples; a production build fails if `VITE_API_URL` is empty.
- The running live backend has **not** been restarted on this code.

## Stage 5 - browser tests
New `e2e/` folder (Playwright). It runs its own API (port 5055) and frontend (port 5199) against the test project. Results and limits are in `test-report.md`, section 7. No UI change was made.

## Stage 6 - final runs and documentation
Backend 291/291, frontend 15/15, browser 12/12. README rewritten (the original plan is kept as `implementation-plan.md`), API reference updated, `deployment.md` and `final-report.md` added. Nothing was pushed or deployed.

## Stage 7 - live activation of migration 008 and the hardened backend
Fresh backup, certificate check, rehearsal with rollback, then migration 008 applied to the live database. The backend was restarted on the current code. BUG-011 was found and fixed, and the backend was restarted again. Final live checks: 45/45. Details are in `final-report.md`, section 2a.
