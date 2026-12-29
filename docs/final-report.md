# Final technical report

Kedah Waste Report. Phase 2 (design and development), as input for Phase 3 (prototype testing and validation).

## 1. Executive summary
The planned Priority 1 and Priority 2 work has been carried out, with the gaps listed below. The final test runs passed: backend 291/291, frontend 15/15, browser 12/12. The system has **not been deployed**. The newest security changes are not yet active on the live backend and database. No load or performance testing was done.

**Status words used here**
- **Verified:** implemented and covered by a test or a recorded check.
- **Verified (test only):** verified against the test project, not yet active on the live system.
- **Partial:** part of the item is missing or untested.
- **Unverified:** prepared but never exercised.

## 2. Comparison table
| ID | Issue | Priority | Previous Status | Action Taken | Current Status | Test Result | Source Evidence |
|---|---|---|---|---|---|---|---|
| 1 | Authentication, password length | 1 | Frontend 6, backend 8 characters | Both 8 | Verified | Pass | BUG-001; `auth.test.js` |
| 2 | Role-based access | 1 | No automated proof; admins could report | Resident-only reporting; role and district tests | Verified | Pass | `rbac.test.js`, `district.test.js`, `access.spec.js` |
| 3 | Status management | 1 | Transitions not restricted | Server-side status flow | Verified | Pass | `statusFlow.test.js`, `status.test.js` |
| 4 | Automatic assignment | 1 | Untested | Tests, including concurrent take and fallback | Verified | Pass; real OSRM used only in a few requests | `autoAssign.test.js`, `jobs.test.js`, `osrm.spec.js` |
| 5 | Live tracking and consent | 1 | Consent not checked by server; crash possible | Stored consent, origin check, fixes | Partial: no real phone GPS; frontend reconnect untested | Server tests pass | BUG-006/007/008; `live.test.js` |
| 6 | District detection | 1 | Nearest town (78.50% agreement with polygons on a grid) | Boundary polygons with 500 m tolerance | Verified against the dataset; dataset is not official | Pass | `districtDetect.test.js`; `district-boundaries.md` |
| 7 | Data privacy | 1 | Public photo bucket | Private bucket, signed links (live) | Partial: no retention period, no account deletion, no legal review | Pass, live check done | `photos.test.js`; stabilization log, stage 3 |
| 8 | Version control | 1 | Much code untracked | Branch `stabilization`, local commits | Verified; not pushed | Not applicable | `git log` |
| 9 | Cloud deployment | 1 | Not prepared | Render and Vercel settings, checklist | Unverified: never deployed | Build checks only | `deployment.md`, `render.yaml` |
| 10 | API security | 2 | No rate limits; database certificate not verified | Rate limits, verified TLS, limits, HS256 only | Verified (test only) for rate limits; TLS connection checked on test and live databases, live server not restarted | Pass | `security.test.js` |
| 11 | Upload security | 2 | Declared file type trusted | Content validation | Verified | Pass (failed before) | BUG-003; `imageCheck.test.js`, `upload.test.js` |
| 12 | Storage cleanup | 2 | Orphaned or lost photos possible | Cleanup on failure and delete; evidence kept | Verified | Pass | `photos.test.js` |
| 13 | Database optimisation | 2 | Missing indexes, no pool limits, no paging | Indexes, pool limits, optional paging | Partial: screens do not use paging; no query measured or rewritten; indexes not live | Tests pass | `migration_008`, `security.test.js` |
| 14 | Database access policies | 2 | Public roles held table privileges | RLS and removal of grants | Verified (test only). Separate least-privilege backend role not implemented | Pass | `dbAccess.test.js`; `deployment.md` |
| 15 | Documentation | 2 | Outdated | README, API, deployment and this report | Verified by reading; not reviewed by another person | Not applicable | `docs/` |
| 16 | Automated testing | 2 | Frontend unit tests only | Backend and browser tests | Verified | 291 + 15 + 12 pass | `test-report.md` |

## 3. Issues found, resolved and remaining
Every defect is in [bug-log.md](bug-log.md). Open: BUG-002 (one unexplained frontend test failure, not seen again). Environmental: BUG-004 (DNS timeouts on the development PC). The other defects are fixed.

Earlier results are kept for comparison: the preliminary backend run had 204 passed and 3 failed of 207 tests; the run before the security hardening had 277 of 277. See [test-report.md](test-report.md).

## 4. Changes
- **Backend:** new `lib/` modules for status flow, district polygons, image checks, signed photos and database TLS; changes to routes, middleware and `app.js`.
- **Frontend:** password length, resident-only reporting, location consent, API address check at build time. No redesign during this work.
- **Database:** migration 007 (one column, applied live). Migration 008 (indexes and row-level security, test database only). Live records were unchanged by migration 007 and the bucket change.
- **Security:** see items 7, 10, 11 and 14.

## 5. Architecture
React frontend, Express API with a WebSocket channel, Supabase PostgreSQL and a private Supabase Storage bucket. See the [README](../README.md).

## 6. Data retention and deletion
- There is no automatic expiry. Data is kept until someone deletes it.
- Deleting a report removes the report, its status history and both current photos. Its audit entries remain.
- An after photo replaced after a send-back stays in storage as evidence and is not removed by a later report deletion.
- Accounts can be disabled, not deleted, from the application.
- Cleaner positions are held in memory only and dropped after 10 minutes without an update. Only the consent time is stored.
- Backups contain personal data and are kept outside the repository.

No claim of compliance with Malaysia's PDPA or any other law is made.

## 7. Optional features (feasibility only, none implemented)
Effort is a rough relative judgement, not a measured estimate. External limits and prices must be checked before use.

| Feature | What it would need | Effort | Main concern |
|---|---|---|---|
| E-mail notifications | E-mail service account; send on status change | Low to medium | Third-party limits, verified sender |
| Push notifications | Service worker, stored subscriptions | Medium | Permission and iPhone install requirements |
| Password recovery | E-mail sending, one-time expiring tokens, new table | Medium | Depends on e-mail; must resist account probing |
| Malay language | Move all text to translation files | Medium | Every screen changes; needs a fluent reviewer |
| Installable web app (PWA) | Manifest and service worker | Low | Stale cached versions |
| Duplicate report detection | Distance, category and time query | Low for suggestions, high for image matching | False matches |
| Map marker clustering | One Leaflet plugin | Low | New dependency |
| Horizontal scaling | Shared state and rate-limit store | High | Paid hosting likely |
| Redis shared WebSocket state | Redis service and publish/subscribe | Medium | Extra service and cost |
| Own mapping and routing services | Servers for tiles, geocoding and OSRM | High | Hosting cost and upkeep |
| Fuller CI/CD | Workflow running the three test suites | Medium | Test credentials must be stored as secrets |

## 8. Deployment readiness and limitations
Ready for a demonstration deployment after the steps in [deployment.md](deployment.md); not production-grade. Known limitations are listed there.

## 9. Recommended next steps
1. Apply migration 008 to the live database and restart the live backend.
2. Rotate the test project's password and secret key.
3. Deploy following the checklist, then test on a real phone.
4. Phase 3: user testing with residents, cleaners and admins, and measured load tests.
5. Later: least-privilege database role, paging in the screens, a tested restore.
