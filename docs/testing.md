# Testing guide

## Layout
- `backend/test/unit/` — pure logic, no database (`npm run test:unit`).
- `backend/test/integration/` — Supertest against the real Express app and a **separate test Supabase project** (`npm run test:integration`).
- `frontend/src/*.test.js` — Vitest (`npm test` in `frontend/`).

## Test database (required for integration tests)
Integration tests create users, reports and photos, so they must never run against the live project.
`backend/test/setup-env.js` refuses to run unless `backend/.env.test` exists, contains `IS_TEST_DATABASE=yes`, and
its `DATABASE_URL` and `SUPABASE_URL` differ from the live `backend/.env`.

`backend/.env.test` is ignored by Git. Create it by hand with these keys (values come from the *test* project):

```
DATABASE_URL=            # Supabase test project -> Connect -> Session pooler connection string
SUPABASE_URL=            # Project Settings -> API -> Project URL
SUPABASE_SERVICE_KEY=    # Project Settings -> API -> service_role key (keep secret)
JWT_SECRET=              # any long random string, different from the live one
IS_TEST_DATABASE=yes
```

## Browser tests (Playwright)
They use the same test project and `backend/.env.test`, and start their own API (port 5055) and frontend (port 5199).
```
cd e2e
npm install
npx playwright install chromium
npx playwright test
```
Do not run them at the same time as the backend tests: both use the same test database and photo bucket.
`osrm.spec.js` and one assignment test call the public OSRM server, so they need internet access.
