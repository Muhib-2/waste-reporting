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
