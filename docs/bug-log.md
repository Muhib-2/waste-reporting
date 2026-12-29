# Bug log

Only defects actually observed or confirmed by reading the code are listed. Dates are not recorded here
unless a tool printed them; see the Git history for commit order.

| ID | Found in | Description | Evidence | Status |
|---|---|---|---|---|
| BUG-001 | Analysis (read-only review) | Password minimum differed: frontend `validateRegister` required 6 characters, backend (`auth.js`, `cleaners.js`, `admins.js`) required 8. A 6-7 character password passed the form and was rejected by the server. The old unit test used a 7-character password as "valid". | `frontend/src/validation.js`, `backend/src/routes/auth.js` | Fixed (Step 1): both 8; tests updated. |
| BUG-002 | Step 1 test run | One run of `npm test` (frontend) reported 1 failed / 14 passed with duration about 20 s. The failing test name was not captured. Four later runs: 15/15 passed in about 1.4 s. | Console output of the first run | Open: intermittent, cause not confirmed (suspected slow first load of the lazily imported ExcelJS test on a cold cache; unproven). Re-check when test config is added. |
