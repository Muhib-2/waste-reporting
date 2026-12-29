# Kedah Waste Report

Smart Community Waste Reporting System: a cloud-based solution for Kedah, Malaysia. CDE2333 Cloud Computing, Albukhary International University.

Residents report a waste problem with a photo and a map pin. The report goes to the admin of that district, who approves it and gives it to a cleaner. The cleaner sends an "after" photo and the admin confirms the work.

The application has **not been deployed**. It has been run locally against Supabase. See [deployment readiness](docs/deployment.md).

## Features

- Four roles: resident, cleaner, district admin, administrator (superadmin)
- District found from the map pin using boundary polygons for Kedah's 12 districts
- Status flow enforced by the server: submitted, verified, in progress, resolved, rejected
- Automatic assignment of an approved report to the nearest working cleaner
- Live cleaner location, with consent, while the jobs page is open; positions are never stored
- Before and after photos in a private bucket, shown through signed links that expire
- Escalations, statistics, audit log

## Architecture

| Part | Technology | Intended host |
| --- | --- | --- |
| Frontend (`frontend/`) | React, Vite, Tailwind, Leaflet, Chart.js | Vercel |
| API and WebSocket (`backend/`) | Node.js, Express, `ws` | Render |
| Database | PostgreSQL | Supabase |
| Photos | Private storage bucket | Supabase |
| Maps, addresses, routes | OpenStreetMap, Nominatim, OSRM public server | third party |

## Database

Seven tables: `areas` (districts), `users`, `categories`, `reports`, `report_updates` (status history), `audit_log` and `escalations`. The full definition is in [database/schema.sql](database/schema.sql).

## Settings

Every environment variable is listed, without values, in [backend/.env.example](backend/.env.example) and [frontend/.env.example](frontend/.env.example). Never commit a real `.env` file.

## Run locally

Needs Node.js 22.2 or newer and a Supabase project.

```
cd backend
npm install
cp .env.example .env        # fill in the values
npm start                   # http://localhost:5000

cd frontend
npm install
cp .env.example .env        # VITE_API_URL=http://localhost:5000/api
npm run dev                 # http://localhost:5173
```

For a new database run `database/schema.sql`, then `database/seed_areas.sql`, then `database/migration_008_indexes_rls.sql`, and create the private photo bucket with `node scripts/create-bucket.js`. Existing databases need the numbered migrations in order. Create the first administrator with `node scripts/create-admin.js --role superadmin`.

With `VITE_API_URL` empty the dev server uses built-in sample data. A production build refuses to do that.

## Tests

| Command | Where | What |
| --- | --- | --- |
| `npm test` | `backend/` | Unit and API tests against a separate Supabase **test** project |
| `npm test` | `frontend/` | Vitest |
| `npx playwright test` | `e2e/` | Browser tests against the test project |

Setup is in [docs/testing.md](docs/testing.md), results in [docs/test-report.md](docs/test-report.md).

## Documents

- [Final technical report](docs/final-report.md)
- [API reference](docs/api.md)
- [Deployment readiness and limitations](docs/deployment.md)
- [Test report](docs/test-report.md), [bug log](docs/bug-log.md), [stabilization log](docs/stabilization-log.md)
- [Rollback](docs/rollback.md), [district boundaries](docs/district-boundaries.md)
- [Original implementation plan](docs/implementation-plan.md)

District boundaries: geoBoundaries (gbOpen, MYS ADM2), CC BY 3.0.
