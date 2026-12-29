# Test report

All numbers below were printed by the test runners. Nothing is estimated. Times are wall-clock on the author's PC
against a separate Supabase *test* project in eu-west-1 (so network latency is included). No performance conclusions
should be drawn from them.

## 1. Preliminary run (before the improvements in sections 2-5)
Backend 207 tests (unit 11 + integration 196, counting 6 tests that were cancelled once by a test-file structure error and then fixed): **204 passed, 3 failed**. The 3 failures were the image upload content checks (BUG-003). Frontend (Vitest): 15 passed.

## 2. Final combined run (`npm test` in `backend/`, one command, all files in sequence)
| Result | Count |
|---|---|
| Tests | 277 |
| Passed | **277** |
| Failed | 0 |
| Cancelled | 0 |
| Skipped | 0 |
| Duration | 5 min 55.8 s |

Frontend (`npm test` in `frontend/`): **15 passed (15)**. Combined: 292 passed, 0 failed.

The log of this run contained no `ENOTFOUND` (DNS), no uncaught exception and no failure line.

### Per suite
| Suite | File | Tests |
|---|---|---|
| Unit: district ranking, role check | `test/unit/districts.test.js` | 4 |
| Unit: boundary polygons | `test/unit/geo.test.js` | 6 |
| Unit: image content validation | `test/unit/imageCheck.test.js` | 10 |
| Unit: status life cycle | `test/unit/statusFlow.test.js` | 7 |
| Authentication | `test/integration/auth.test.js` | 18 |
| Role x endpoint matrix | `test/integration/rbac.test.js` | 122 |
| District scope | `test/integration/district.test.js` | 6 |
| District detection (polygons, 500 m rule) | `test/integration/districtDetect.test.js` | 10 |
| Report submission | `test/integration/reports.test.js` | 9 |
| Status life cycle (API) | `test/integration/status.test.js` | 13 |
| Cleaner jobs, concurrent take, completion | `test/integration/jobs.test.js` | 7 |
| Image upload (before photo) | `test/integration/upload.test.js` | 7 |
| Image upload (after photo) | `test/integration/afterPhoto.test.js` | 3 |
| Private storage and signed URLs | `test/integration/photos.test.js` | 15 |
| Automatic assignment | `test/integration/autoAssign.test.js` | 13 |
| Live tracking (WebSocket) | `test/integration/live.test.js` | 17 |
| Database constraints | `test/integration/constraints.test.js` | 10 |
| **Total** | | **277** |

## 3. Defects found by testing (details in `bug-log.md`)
BUG-003 (uploads trusted the declared type), BUG-006 (an oversized WebSocket message could crash the server), BUG-007 (null coordinates accepted as 0,0). All fixed, each with a regression test. BUG-002 (one unexplained intermittent frontend test failure) remains open and did not recur.

## 4. Environmental failures vs application defects
Intermittent `getaddrinfo ENOTFOUND` errors from this PC's DNS resolver cancelled several earlier single-file runs (BUG-004). They are not application defects: `nslookup` timed out while connectivity to 8.8.8.8 worked, and re-running passed. The final combined run had none.

## 5. What is NOT covered
- The browser interface (no end-to-end browser tests; the UI was only built, not driven).
- The cleaner's phone GPS and the frontend WebSocket reconnect timer (`frontend/src/live.js`); only the server side of reconnection is tested.
- The real public OSRM server (stubbed; the fallback path and the call format are tested).
- Nominatim address lookup in the browser.
- Load, concurrency beyond 5 simultaneous requests, and any performance measurement.
- The live production database and a deployed environment.
- Row-level-security behaviour, rate limiting, TLS verification and pagination (not implemented yet in this branch).

## 6. Test data cleanup
Each file deletes the users, reports, history, audit rows and stored photos it created. After the final run the test database held 0 reports, 0 audit rows, 0 status updates, 0 stored photos and 1 leftover test user from an earlier interrupted run. Nothing was ever written to the live database by the test suite.
