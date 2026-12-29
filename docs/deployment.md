# Deployment readiness

## Assessment

**Ready for a demonstration deployment after the steps below. Not ready to be called production-grade.** Nothing has been deployed, so no behaviour on Render or Vercel is verified.

## Steps before deploying

1. Apply `database/migration_008_indexes_rls.sql` to the live database (applied to the test database only).
2. Restart the live backend on the current code. It was last started before the security hardening, so TLS verification, rate limits and pool limits are not active on it yet.
3. Compare `backend/certs/supabase-prod-ca-2021.crt` with the certificate offered in the Supabase dashboard (Database settings, SSL). SHA-256: `80:70:25:AD:50:D4:ED:21:9D:2C:9C:7D:29:9C:00:4F:82:4E:B0:0C:F7:F6:5A:FE:F6:07:D0:7B:72:E6:CA:FA`.
4. Rotate the test project's database password and secret key, which were shared in a chat during development.
5. Render: create the service from `render.yaml` and enter `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `JWT_SECRET`, `FRONTEND_URL`.
6. Vercel: root directory `frontend`, set `VITE_API_URL=https://<api-host>/api`, then set `FRONTEND_URL` on Render to the Vercel address.
7. On the live addresses, walk one report through the whole life cycle on a phone and a laptop.

Check the current free-plan limits of Render, Vercel and Supabase before relying on them.

## Database access and least privilege

The backend connects as `postgres`, which bypasses row-level security. Migration 008 enables RLS with no policies and removes the `anon` and `authenticated` grants, so Supabase's public REST interface cannot read or change the tables. It does **not** restrict the backend itself: access rules between users are enforced in the API code. A separate database role with only the needed table rights would limit the damage from a backend flaw. It is proposed, not implemented.

## Known limitations

| Area | Limitation |
| --- | --- |
| Scaling | Live positions, WebSocket clients and rate-limit counters are in memory. Run one backend instance. |
| Hosting | A sleeping free web service delays the first request and drops WebSocket connections and live positions. |
| Third parties | OSRM and Nominatim public servers have no availability guarantee. Auto-assignment falls back to straight-line distance. |
| Sessions | The login token is kept in `localStorage`, lasts 1 day, and cannot be revoked individually (disabling the account does block it). |
| Accounts | No password reset, e-mail verification or multi-factor login. |
| Lists | The API supports paging but the screens still load the full list. |
| Photos | A signed link can be shared and works until it expires. Photo metadata such as GPS EXIF is not removed. Two old unreferenced after photos are kept on purpose. |
| Boundaries | Generalised 2020 polygons, not official survey data. |
| Data | Backups are manual JSON exports; a restore has never been exercised. |
| Testing | No load or performance test. Browser tests use desktop Chromium (phone size is emulated), with tiles and address lookup stubbed. No real phone GPS was tested. |
| Interface | Chart.js logs a warning about the missing `Filler` plugin on the dashboard, so the area fill is not drawn. |

Optional features were not implemented.
