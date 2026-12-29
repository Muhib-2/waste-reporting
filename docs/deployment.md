# Deployment readiness

## Assessment

**Ready for a demonstration deployment after the steps below. Not ready to be called production-grade.** Nothing has been deployed, so no behaviour on Render or Vercel is verified.

## Steps before deploying

1. Done: `database/migration_008_indexes_rls.sql` is applied to the live database.
2. Done: the local backend connected to the live database runs the current code (TLS verification, rate limits, pool limits and query time limit active).
3. Done: `backend/certs/supabase-prod-ca-2021.crt` is byte-for-byte the same certificate as Supabase's official download (`prod-ca-2021.crt`, same SHA-256: `80:70:25:AD:50:D4:ED:21:9D:2C:9C:7D:29:9C:00:4F:82:4E:B0:0C:F7:F6:5A:FE:F6:07:D0:7B:72:E6:CA:FA`). You can also compare it with the file in the Supabase dashboard (Database settings, SSL).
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
| Performance | No load test and no measurement on cloud hosting. |
| Location | Live location tracking has not been tested on a real phone with real GPS. |
| Tests | BUG-002 (one unexplained frontend test failure, not seen again) is still open. |
| Photos | A signed link can be shared and works until it expires. Photo metadata such as GPS EXIF is not removed. Two old unreferenced after photos are kept on purpose. |
| Boundaries | Generalised 2020 polygons, not official survey data. |
| Data | Backups are manual JSON exports; a restore has never been exercised. |
| Testing | No load or performance test. Browser tests use desktop Chromium (phone size is emulated), with tiles and address lookup stubbed. No real phone GPS was tested. |
| Interface | Chart.js logs a warning about the missing `Filler` plugin on the dashboard, so the area fill is not drawn. |

Optional features were not implemented.
