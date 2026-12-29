# Bug log

Only defects actually observed or confirmed by reading the code are listed. Dates are not recorded here
unless a tool printed them; see the Git history for commit order.

| ID | Found in | Description | Evidence | Status |
|---|---|---|---|---|
| BUG-001 | Analysis (read-only review) | Password minimum differed: frontend `validateRegister` required 6 characters, backend (`auth.js`, `cleaners.js`, `admins.js`) required 8. A 6-7 character password passed the form and was rejected by the server. The old unit test used a 7-character password as "valid". | `frontend/src/validation.js`, `backend/src/routes/auth.js` | Fixed (Step 1): both 8; tests updated. |
| BUG-002 | Step 1 test run | One run of `npm test` (frontend) reported 1 failed / 14 passed with duration about 20 s. The failing test name was not captured. Four later runs: 15/15 passed in about 1.4 s. | Console output of the first run | Open: intermittent, cause not confirmed (suspected slow first load of the lazily imported ExcelJS test on a cold cache; unproven). Re-check when test config is added. |
| BUG-003 | Step 8 API test (`upload.test.js`) | The server decides a photo is valid only from the client-declared MIME type. Confirmed by running: a text file sent as `image/png` -> HTTP 201; a file with a PNG signature and garbage after it -> 201; JPEG bytes declared as PNG -> 201. | `backend/test/integration/upload.test.js` (3 failing tests); `backend/src/middleware/upload.js` | Open (fix planned: Step 5/11 content validation) |
| BUG-004 | Test runs against Supabase | Intermittent `getaddrinfo ENOTFOUND` for the pooler host from this PC (local DNS resolver timeouts, `nslookup` showed "DNS request timed out" while ping to 8.8.8.8 worked). It cancelled test files at the `before` hook; re-running passed. Seen on the live DB earlier as well. | Console output | Environmental, not a code defect. Not fixed; affects reliability of local runs. |
| BUG-005 | Test authoring | Test helper built an email with an uppercase letter; login lower-cases emails, so the first district test run failed with 401. One district test also asserted the wrong thing (an area admin sending another `area_id` gets 201 because the server ignores it and uses the admin's own district; the server behaviour is correct). | `backend/test/integration/helpers.js`, `district.test.js` | Fixed (tests only, no product change) |
