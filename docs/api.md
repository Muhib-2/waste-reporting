# Waste Reporting API

This is the reference for the REST API in `backend/src`. Field names and response shapes are taken from the code.

- **Base URL (local):** `http://localhost:5000/api`
- **Format:** JSON for requests and responses. The one exception is `POST /api/reports`, which takes `multipart/form-data`.
- **CORS:** only the origins in `FRONTEND_URL` (comma separated) are allowed. The default is `http://localhost:5173`.
- **Body size:** JSON bodies up to 100 KB; photos up to 5 MB.
- **Timestamps** are ISO 8601 strings in UTC, for example `"2026-12-17T08:15:30.123Z"`.

## Authentication

1. Call `POST /api/auth/login` and keep the `token` from the response.
2. Send it on protected requests:

   ```
   Authorization: Bearer <token>
   ```

3. Tokens expire after **1 day**. After that, protected endpoints return `401` and the user has to log in again.

The token payload holds the user's `id` and `role`. Use the `user` object from the login response, or `GET /api/auth/me`, to show who is logged in.

The server looks the user up in the database on **every** protected request, so a role change, area change or deactivation takes effect immediately, even for tokens that were issued earlier.

## Roles

| Role | Who | Can do |
| --- | --- | --- |
| `resident` | Anyone who registers | Submit reports (only residents can), see their own reports |
| `cleaner` | Signs up or is added by an admin; one district | Take and finish jobs, share location while working |
| `admin` | Area admin, one district (`area_id`) | Manage reports **in their own area only**: change status, delete; send escalations to the administrator; see stats for their area |
| `superadmin` | The administrator | Everything an admin can do, in **all** areas, plus: manage areas, create and manage admins, assign reports, answer escalations, read the audit log and per-admin stats |

Residents register themselves. Admins are created by the superadmin (`POST /api/admins`). A superadmin is created with `backend/scripts/create-admin.js --role superadmin`.

### Access levels

| Level | Meaning |
| --- | --- |
| Anyone | No token needed |
| Logged in | Valid token required |
| Admin | Valid token, and role `admin` or `superadmin` |
| Superadmin | Valid token, and role `superadmin` |

## Errors

Every error is a JSON object with one field:

```json
{ "error": "Human-readable message" }
```

| Code | When |
| --- | --- |
| 400 | Bad input. The message says which field. |
| 401 | Not logged in, or the token is missing, invalid or expired |
| 403 | Logged in but not allowed: wrong role, a report outside the admin's area, or a disabled account |
| 404 | The resource does not exist, or you may not see it |
| 409 | The status change is not allowed from the current status, or a job was already taken |
| 413 | JSON body larger than 100 KB |
| 429 | Rate limit reached (see below) |
| 500 | Unexpected server error: `{ "error": "Server error" }` |

These auth errors apply to every protected endpoint, so the tables below don't repeat them:

| Code | Message |
| --- | --- |
| 401 | `Not logged in`: there's no `Authorization` header, or it isn't in `Bearer <token>` form |
| 401 | `Invalid or expired token` |
| 403 | `Account disabled`: the user was deactivated by the superadmin |
| 403 | `Admins only`: admin endpoints, when the user is a resident |
| 403 | `Administrator only`: superadmin endpoints, when the user is a resident or an area admin |

Two things to watch for:
- An unknown path, such as `/api/nope`, returns Express's default **HTML** 404 page, not JSON.
- Malformed JSON returns `400 Invalid JSON`.

## Rate limits

| Scope | Default | Variable |
| --- | --- | --- |
| All `/api` requests except health, per address | 600 per 15 min | `RATE_LIMIT_MAX` |
| **Failed** logins, per address and also per e-mail | 10 per 15 min | `LOGIN_RATE_LIMIT_MAX` |
| Sign-ups, per address | 20 per hour | `SIGNUP_RATE_LIMIT_MAX` |

Blocked requests get `429` with `Retry-After`. Counters are held in memory, so each server instance counts separately and a restart clears them. Behind a proxy set `TRUST_PROXY`.

---

## Health

### `GET /api/health`

**Who:** Anyone
**Headers:** none

**200**

```json
{ "status": "ok" }
```

---

## Auth

### `POST /api/auth/register`

Creates a resident account. It does **not** log the user in, so call login afterwards.

**Who:** Anyone
**Headers:** `Content-Type: application/json`

**Body**

| Field | Type | Rules |
| --- | --- | --- |
| `name` | string | Required. Trimmed, 1 to 100 characters. |
| `email` | string | Required. Must be a valid email, at most 150 characters. Stored in lowercase. |
| `password` | string | Required. At least 8 characters. |

```json
{ "name": "Aisyah Rahman", "email": "aisyah@example.com", "password": "secret123" }
```

**201**

```json
{ "id": 7, "name": "Aisyah Rahman", "email": "aisyah@example.com", "role": "resident" }
```

**Errors**

| Code | Message |
| --- | --- |
| 400 | `Name is required (max 100 characters)` |
| 400 | `A valid email is required` |
| 400 | `Password must be at least 8 characters` |
| 400 | `Email is already registered` |

### `POST /api/auth/login`

**Who:** Anyone
**Headers:** `Content-Type: application/json`

**Body**

| Field | Type | Rules |
| --- | --- | --- |
| `email` | string | Required. Case does not matter. |
| `password` | string | Required |

**200**

```json
{
  "token": "eyJhbGciOiJIUzI1NiIs...",
  "user": {
    "id": 7,
    "name": "Aisyah Rahman",
    "email": "aisyah@example.com",
    "role": "resident",
    "area_id": null,
    "area_name": null
  }
}
```

For an area admin, `area_id` and `area_name` are their district, for example `3` and `"Kulim"`. Logins by admins and superadmins are recorded in the audit log.

**Errors**

| Code | Message |
| --- | --- |
| 401 | `Wrong email or password`. The same message is returned for an unknown email, a wrong password or a missing field. |
| 403 | `Account disabled`: correct password, but the account was deactivated |

### `GET /api/auth/me`

Returns the logged-in user.

**Who:** Logged in
**Headers:** `Authorization: Bearer <token>`

**200**

```json
{
  "id": 7,
  "name": "Aisyah Rahman",
  "email": "aisyah@example.com",
  "role": "resident",
  "area_id": null,
  "area_name": null,
  "is_active": true,
  "created_at": "2026-12-17T08:15:30.123Z"
}
```

**Errors**

| Code | Message |
| --- | --- |
| 401 | See [Errors](#errors) |
| 404 | `User not found`: the token is valid, but the account has been deleted |

---

## Categories

### `GET /api/categories`

Lists the categories for the report form, ordered by `id`.

**Who:** Anyone
**Headers:** none

**200**

```json
[
  { "id": 1, "name": "Illegal dumping" },
  { "id": 2, "name": "Overflowing bin" },
  { "id": 3, "name": "Missed collection" },
  { "id": 4, "name": "Hazardous waste" },
  { "id": 5, "name": "River or drain litter" },
  { "id": 6, "name": "Other" }
]
```

---

## Areas

The 12 districts of Kedah are seeded. Every report belongs to one area, and every area admin manages one area.

### `GET /api/areas`

**Who:** Anyone
**Headers:** none

**200:** ordered by name

```json
[
  { "id": 6, "name": "Baling", "state": "Kedah", "main_town": "Baling" },
  { "id": 11, "name": "Bandar Baharu", "state": "Kedah", "main_town": "Serdang" },
  { "id": 1, "name": "Kota Setar", "state": "Kedah", "main_town": "Alor Setar" }
]
```

### `GET /api/areas/detect`

Finds the district for a map pin, so a report reaches that district's admin. The report form calls this every time the pin moves.

**Who:** Anyone
**Headers:** none

**Query parameters**

| Param | Required | Meaning |
| --- | --- | --- |
| `lat` | Yes | Latitude of the pin |
| `lng` | Yes | Longitude of the pin |
| `hint` | No | District name from the browser's OpenStreetMap address lookup (`address.district`), for example `Kuala Muda`. If it matches a district, that district wins. |
| `state` | No | State from the same lookup (`address.state`). Anything other than `Kedah` returns 404. This catches Penang, Perlis, Perak and Thailand, which fall inside Kedah's rectangle on the map. |

The district is found from boundary polygons (see `district-boundaries.md`). The nearest main town is used only if the boundary file cannot be loaded.

**200**

```json
{ "id": 5, "name": "Langkawi", "main_town": "Kuah", "method": "address" }
```

`method` says how the district was found.

**Errors**

| Code | Message |
| --- | --- |
| 400 | `Latitude must be between -90 and 90` |
| 400 | `Longitude must be between -180 and 180` |
| 404 | `This location is outside Kedah` |

### `POST /api/areas`

**Who:** Superadmin
**Headers:** `Authorization: Bearer <token>`, `Content-Type: application/json`

**Body**

| Field | Type | Rules |
| --- | --- | --- |
| `name` | string | Required. 1 to 80 characters, unique. |
| `state` | string | Optional. 1 to 60 characters. Default `Kedah`. |

**201**

```json
{ "id": 13, "name": "Kuala Nerang", "state": "Kedah" }
```

**Errors**

| Code | Message |
| --- | --- |
| 400 | `Name is required (max 80 characters)` |
| 400 | `State must be 1 to 60 characters` |
| 400 | `An area with that name already exists` |
| 401 / 403 | See [Errors](#errors) |

### `PATCH /api/areas/:id`

**Who:** Superadmin
**Headers:** `Authorization: Bearer <token>`, `Content-Type: application/json`

**Body:** `name` and/or `state`, with the same rules as POST.

**200**

```json
{ "id": 13, "name": "Kuala Nerang", "state": "Kedah" }
```

**Errors**

| Code | Message |
| --- | --- |
| 400 | `Send name and/or state` |
| 400 | `Name is required (max 80 characters)`, `State must be 1 to 60 characters`, `An area with that name already exists` |
| 401 / 403 | See [Errors](#errors) |
| 404 | `Area not found` |

### `DELETE /api/areas/:id`

**Who:** Superadmin
**Headers:** `Authorization: Bearer <token>`

An area can only be deleted when no report and no user uses it.

**200**

```json
{ "deleted": 13 }
```

**Errors**

| Code | Message |
| --- | --- |
| 400 | `Area is in use by 4 report(s) and 1 user(s)` |
| 401 / 403 | See [Errors](#errors) |
| 404 | `Area not found` |

---

## Reports

### Report object

The list, detail, create and assign endpoints all return reports in this shape:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | number | |
| `user_id` | number | The reporter's user id. Compare it with the logged-in user's `id` to spot "my" reports. |
| `category_id` | number | |
| `category_name` | string | |
| `reporter_name` | string | The reporter's email is never returned. |
| `area_id` | number or null | `null` only for reports created before areas existed |
| `area_name` | string or null | |
| `assigned_to` | number or null | User id of the area admin the superadmin assigned it to |
| `assigned_name` | string or null | |
| `title` | string | |
| `description` | string or null | |
| `latitude` | number | |
| `longitude` | number | |
| `address_text` | string or null | |
| `photo_url`, `after_photo_url` | string or null | **Signed** URL that works in `<img src>` and expires (default 1 hour, `PHOTO_URL_TTL_SECONDS`). The bucket is private. |
| `cleaner_id`, `cleaner_name`, `cleaner_assigned_at`, `cleaner_done_at`, `cleaner_note` | | Cleaner job fields |
| `status` | string | One of `submitted`, `verified`, `in_progress`, `resolved`, `rejected` |
| `created_at` | string | |
| `updated_at` | string | Changes on a status change or an assignment |

**Status flow:** `submitted` → `verified` → `in_progress` → `resolved`, plus rejection and reopening. The server enforces the allowed transitions (`backend/src/lib/statusFlow.js`) and answers `409` otherwise. A cleaner's job cannot be resolved before the cleaner has sent an after photo.

**Area rule:** an area admin may change or delete only reports whose `area_id` equals their own `area_id`. Anything else returns `403 This report is not in your area`. A report with no area can only be handled by the superadmin.

### `POST /api/reports`

Creates a report, optionally with one photo.

**Who:** Residents only (others get 403)
**Headers:** `Authorization: Bearer <token>`. Do **not** set `Content-Type` yourself, because the browser adds the multipart boundary. Send a `FormData`.

**Form fields**

| Field | Type | Rules |
| --- | --- | --- |
| `category_id` | number | Required. Must be an existing category id. |
| `area_id` | number | Optional. An existing area id. The form sends the detected district, which the resident may change. It must match the pin (500 m border tolerance). If left out, the backend detects it from the boundary polygons. |
| `title` | string | Required. Trimmed, 3 to 120 characters. |
| `latitude` | number | Required. Between -90 and 90. |
| `longitude` | number | Required. Between -180 and 180. |
| `description` | string | Optional. At most 2000 characters. |
| `address_text` | string | Optional. At most 200 characters. |
| `photo` | file | Optional. JPG or PNG only, at most 5 MB, one file. |

```js
const form = new FormData();
form.append('category_id', 1);
form.append('area_id', 1);
form.append('title', 'Rubbish dumped behind the market');
form.append('description', 'Several bags, smells bad');
form.append('latitude', 6.1248);
form.append('longitude', 100.3678);
form.append('address_text', 'Jalan Pasar, Alor Setar');
form.append('photo', fileInput.files[0]); // optional

await fetch(`${API}/reports`, {
  method: 'POST',
  headers: { Authorization: `Bearer ${token}` },
  body: form,
});
```

**201:** the new [report object](#report-object)

```json
{
  "id": 12,
  "user_id": 7,
  "category_id": 1,
  "category_name": "Illegal dumping",
  "reporter_name": "Aisyah Rahman",
  "area_id": 1,
  "area_name": "Kota Setar",
  "assigned_to": null,
  "assigned_name": null,
  "title": "Rubbish dumped behind the market",
  "description": "Several bags, smells bad",
  "latitude": 6.1248,
  "longitude": 100.3678,
  "address_text": "Jalan Pasar, Alor Setar",
  "photo_url": "https://<project>.supabase.co/storage/v1/object/sign/report-photos/7/1734423330123-3f2b....png?token=...",
  "status": "submitted",
  "created_at": "2026-12-17T08:15:30.123Z",
  "updated_at": "2026-12-17T08:15:30.123Z"
}
```

**Errors**

| Code | Message |
| --- | --- |
| 400 | `category_id is required` (missing, or not a positive whole number) |
| 400 | `area_id must be an area id` |
| 400 | `This location is outside Kedah, so no district can handle it`: no `area_id` was sent and the pin is outside Kedah |
| 400 | `Category does not exist` |
| 400 | `Area does not exist` |
| 400 | `The chosen district does not match the map pin` |
| 400 | The file content is not a valid JPG or PNG of the declared type |
| 400 | `Title must be 3 to 120 characters` |
| 400 | `Latitude must be between -90 and 90` |
| 400 | `Longitude must be between -180 and 180` |
| 400 | `Description must be at most 2000 characters` |
| 400 | `Address must be at most 200 characters` |
| 400 | `Photo must be a JPG or PNG image` |
| 400 | `Photo must be 5 MB or smaller` |
| 400 | `Upload error: <detail>`, for example when more than one file is sent or the field name is not `photo` |
| 401 / 403 | See [Errors](#errors) |
| 500 | `Server error`, which includes a failed photo upload to storage |

### `GET /api/reports`

Lists reports, newest first.

**Who:** Logged in. A resident sees only their own reports, an area admin only their district, the superadmin all.
**Headers:** `Authorization: Bearer <token>`

**Query parameters (all optional; they can be combined)**

| Param | Example | Meaning |
| --- | --- | --- |
| `status` | `?status=verified` | Only reports with this status |
| `category` | `?category=2` | Only reports with this category id |
| `area_id` | `?area_id=3` | Only reports in this area |
| `from` | `?from=2026-12-01` | Only reports created on or after this date (`YYYY-MM-DD`) |
| `to` | `?to=2027-01-01` | Only reports created **before** this date (`YYYY-MM-DD`, exclusive) |
| `mine` | `?mine=true` | Only the logged-in user's reports |
| `managed` | `?managed=true` | The admin work list. **Admin:** always limited to their own area; any `area_id` sent is ignored. **Superadmin:** all areas, or one with `area_id`. |

| `limit` | `?limit=50` | Optional paging, 1 to 200 (default 50 when only `offset` is sent) |
| `offset` | `?offset=50` | Rows to skip |

Without `limit`/`offset` the full list is returned. With them, the header `X-Total-Count` gives the number of matches.

**200:** an array of [report objects](#report-object), which may be empty

**Errors**

| Code | Message |
| --- | --- |
| 400 | `Invalid status filter` |
| 400 | `Invalid category filter` |
| 400 | `Invalid area_id filter` |
| 400 | `from must be a date in YYYY-MM-DD format` |
| 400 | `to must be a date in YYYY-MM-DD format` |
| 400 | `limit must be between 1 and 200`, `offset must be 0 or more` |
| 401 | No valid token |
| 403 | `Admins only`: `managed=true` by a resident |

### `GET /api/reports/:id`

One report with its status history, oldest change first.

**Who:** The reporter, the assigned cleaner, or an admin who manages it. Others get `404`.
**Headers:** `Authorization: Bearer <token>`

**200:** a [report object](#report-object) plus `history`

```json
{
  "id": 12,
  "user_id": 7,
  "category_id": 1,
  "category_name": "Illegal dumping",
  "reporter_name": "Aisyah Rahman",
  "area_id": 1,
  "area_name": "Kota Setar",
  "assigned_to": null,
  "assigned_name": null,
  "title": "Rubbish dumped behind the market",
  "description": "Several bags, smells bad",
  "latitude": 6.1248,
  "longitude": 100.3678,
  "address_text": "Jalan Pasar, Alor Setar",
  "photo_url": null,
  "status": "verified",
  "created_at": "2026-12-17T08:15:30.123Z",
  "updated_at": "2026-12-17T09:02:11.456Z",
  "history": [
    {
      "id": 3,
      "old_status": "submitted",
      "new_status": "verified",
      "note": "Checked on site",
      "created_at": "2026-12-17T09:02:11.456Z",
      "admin_name": "Kota Setar Admin"
    }
  ]
}
```

`history` is an empty array until an admin changes the status. `note` can be `null`.

**Errors**

| Code | Message |
| --- | --- |
| 404 | `Report not found`, also returned when `:id` isn't a positive whole number |

### `PATCH /api/reports/:id/status`

Changes a report's status and records the change in its history and in the audit log. All of this happens in one transaction.

**Who:** Admin (own area only) or superadmin (any report)
**Headers:** `Authorization: Bearer <token>`, `Content-Type: application/json`

**Body**

| Field | Type | Rules |
| --- | --- | --- |
| `status` | string | Required. One of `submitted`, `verified`, `in_progress`, `resolved`, `rejected`. |
| `note` | string | Optional, but required for `rejected`. At most 1000 characters. |

```json
{ "status": "verified", "note": "Checked on site" }
```

**200**

```json
{ "id": 12, "old_status": "submitted", "status": "verified" }
```

**Errors**

| Code | Message |
| --- | --- |
| 400 | `Status must be one of: submitted, verified, in_progress, resolved, rejected` |
| 400 | `Note must be text, at most 1000 characters` |
| 401 / 403 | See [Errors](#errors) |
| 403 | `This report is not in your area` |
| 404 | `Report not found` |
| 409 | The transition is not allowed |

### `PATCH /api/reports/:id/assign`

Moves a report to an area and, optionally, assigns it to one admin of that area.

**Who:** Superadmin
**Headers:** `Authorization: Bearer <token>`, `Content-Type: application/json`

**Body**

| Field | Type | Rules |
| --- | --- | --- |
| `area_id` | number | Required. Must be an existing area. |
| `assigned_to` | number or null | Optional. Must be an **active** user with role `admin` whose `area_id` is this `area_id`. `null` or left out clears the assignment. |

```json
{ "area_id": 3, "assigned_to": 14 }
```

**200:** the updated [report object](#report-object)

**Errors**

| Code | Message |
| --- | --- |
| 400 | `area_id is required` |
| 400 | `Area does not exist` |
| 400 | `assigned_to must be a user id or null` |
| 400 | `assigned_to must be an active admin of that area` |
| 401 / 403 | See [Errors](#errors) |
| 404 | `Report not found` |

### `DELETE /api/reports/:id`

Deletes a report, its status history, and both of its photos in storage.

**Who:** Admin (own area only) or superadmin (any report)
**Headers:** `Authorization: Bearer <token>`

**200**

```json
{ "deleted": 12, "photo_deleted": true }
```

`photo_deleted` is `false` when the report had no photo, or when removing the photo from storage failed. The report is deleted either way.

**Errors**

| Code | Message |
| --- | --- |
| 401 / 403 | See [Errors](#errors) |
| 403 | `This report is not in your area` |
| 404 | `Report not found` |

---

## Admins

Management of area admins. Every action here is recorded in the audit log.

### Admin object

| Field | Type | Notes |
| --- | --- | --- |
| `id` | number | |
| `name` | string | |
| `email` | string | |
| `role` | string | `admin` or `superadmin` |
| `area_id` | number or null | `null` for a superadmin |
| `area_name` | string or null | |
| `is_active` | boolean | `false` means the account is disabled and cannot log in |
| `created_at` | string | |
| `reports_handled` | number | Distinct reports this user has changed the status of |

### `GET /api/admins`

Lists all area admins and superadmins: superadmins first, then by name.

**Who:** Superadmin
**Headers:** `Authorization: Bearer <token>`

**200**

```json
[
  {
    "id": 14,
    "name": "Kulim Admin",
    "email": "kulim.admin@example.com",
    "role": "admin",
    "area_id": 4,
    "area_name": "Kulim",
    "is_active": true,
    "created_at": "2026-12-17T08:15:30.123Z",
    "reports_handled": 9
  }
]
```

### `POST /api/admins`

Creates an area admin (role `admin`). The new admin logs in with this email and password.

**Who:** Superadmin
**Headers:** `Authorization: Bearer <token>`, `Content-Type: application/json`

**Body**

| Field | Type | Rules |
| --- | --- | --- |
| `name` | string | Required. 1 to 100 characters. |
| `email` | string | Required. Valid email, unique. Stored in lowercase. |
| `password` | string | Required. At least 8 characters. |
| `area_id` | number | Required. Existing area id. |

**201:** the new [admin object](#admin-object)

**Errors**

| Code | Message |
| --- | --- |
| 400 | `Name is required (max 100 characters)` |
| 400 | `A valid email is required` |
| 400 | `Password must be at least 8 characters` |
| 400 | `A valid area_id is required` |
| 400 | `Email is already registered` |
| 401 / 403 | See [Errors](#errors) |

### `PATCH /api/admins/:id`

Changes an area admin's name or area, or disables or re-enables the account. It only works on users with role `admin`, not on superadmins.

**Who:** Superadmin
**Headers:** `Authorization: Bearer <token>`, `Content-Type: application/json`

**Body:** at least one of:

| Field | Type | Rules |
| --- | --- | --- |
| `name` | string | 1 to 100 characters |
| `area_id` | number | Existing area id |
| `is_active` | boolean | `false` disables the account immediately, so even an existing token stops working. `true` re-enables it. |

```json
{ "is_active": false }
```

**200:** the updated [admin object](#admin-object)

**Errors**

| Code | Message |
| --- | --- |
| 400 | `Send at least one of name, area_id, is_active` |
| 400 | `Name must be 1 to 100 characters` |
| 400 | `A valid area_id is required` |
| 400 | `is_active must be true or false` |
| 401 / 403 | See [Errors](#errors) |
| 404 | `Admin not found`: no such user, or the user is not an area admin |

---

## Escalations

An area admin uses an escalation to report a problem to the administrator, such as a lack of trucks or a report they cannot handle. The administrator answers and closes it. Every action is recorded in the audit log.

### Escalation object

| Field | Type | Notes |
| --- | --- | --- |
| `id` | number | |
| `admin_id` | number | The admin who sent it |
| `admin_name` | string | |
| `area_id` | number or null | The sending admin's area |
| `area_name` | string or null | |
| `report_id` | number or null | The linked report, if any. Becomes `null` if the report is deleted. |
| `report_title` | string or null | |
| `subject` | string | |
| `message` | string | |
| `status` | string | `open`, `reviewed` or `closed` |
| `response` | string or null | The administrator's answer |
| `handled_by` | number or null | The superadmin who last updated it |
| `handled_by_name` | string or null | |
| `created_at` | string | |
| `updated_at` | string | |

### `POST /api/escalations`

**Who:** Area admin only. A superadmin gets 403, because escalations go *to* the superadmin.
**Headers:** `Authorization: Bearer <token>`, `Content-Type: application/json`

**Body**

| Field | Type | Rules |
| --- | --- | --- |
| `subject` | string | Required. 3 to 120 characters. |
| `message` | string | Required. At most 5000 characters. |
| `report_id` | number | Optional. Must be a report in the admin's own area. |

```json
{ "subject": "Need more trucks", "message": "Our area has too many reports this week.", "report_id": 12 }
```

**201:** the new [escalation object](#escalation-object), with `status` set to `open`

**Errors**

| Code | Message |
| --- | --- |
| 400 | `Subject must be 3 to 120 characters` |
| 400 | `Message is required (max 5000 characters)` |
| 400 | `report_id must be a report id` |
| 400 | `Report does not exist` |
| 400 | `The report must be in your area` |
| 401 / 403 | See [Errors](#errors) |
| 403 | `Only area admins send escalations`: sent by a superadmin |

### `GET /api/escalations`

Newest first. An **admin** sees only their own escalations. A **superadmin** sees all of them.

**Who:** Admin or superadmin
**Headers:** `Authorization: Bearer <token>`

**Query parameters (optional)**

| Param | Example | Meaning |
| --- | --- | --- |
| `status` | `?status=open` | `open`, `reviewed` or `closed` |
| `admin_id` | `?admin_id=14` | Superadmin only: one admin's escalations. Ignored for an admin. |

**200:** an array of [escalation objects](#escalation-object)

**Errors**

| Code | Message |
| --- | --- |
| 400 | `Invalid status filter` |
| 400 | `Invalid admin_id filter` |
| 401 / 403 | See [Errors](#errors) |

### `GET /api/escalations/:id`

**Who:** The admin who sent it, or a superadmin
**Headers:** `Authorization: Bearer <token>`

**200:** an [escalation object](#escalation-object)

**Errors**

| Code | Message |
| --- | --- |
| 401 / 403 | See [Errors](#errors) |
| 404 | `Escalation not found`. An admin also gets this for another admin's escalation. |

### `PATCH /api/escalations/:id`

Answers an escalation and/or changes its status. This also sets `handled_by` to the current superadmin and updates `updated_at`.

**Who:** Superadmin
**Headers:** `Authorization: Bearer <token>`, `Content-Type: application/json`

**Body:** at least one of:

| Field | Type | Rules |
| --- | --- | --- |
| `status` | string | `open`, `reviewed` or `closed` |
| `response` | string | At most 5000 characters |

```json
{ "status": "closed", "response": "Two extra trucks sent on Monday." }
```

**200:** the updated [escalation object](#escalation-object)

**Errors**

| Code | Message |
| --- | --- |
| 400 | `Status must be one of: open, reviewed, closed` |
| 400 | `Response must be text, at most 5000 characters` |
| 400 | `Send status and/or response` |
| 401 / 403 | See [Errors](#errors) |
| 404 | `Escalation not found` |

---

## Stats

### `GET /api/stats`

Counts for the dashboards.

**Who:** Admin or superadmin
**Headers:** `Authorization: Bearer <token>`

**Scope:** an **admin** always gets their own area, and any `area_id` sent is ignored. A **superadmin** gets all areas, or one area with `area_id`, and also receives `by_area`.

**Query parameters (optional)**

| Param | Example | Meaning |
| --- | --- | --- |
| `from` | `?from=2026-12-01` | Only reports created on or after this date (`YYYY-MM-DD`) |
| `to` | `?to=2027-01-01` | Only reports created **before** this date (`YYYY-MM-DD`, exclusive) |
| `area_id` | `?area_id=3` | Superadmin only: one area |

**200**

```json
{
  "area_id": null,
  "by_status": [
    { "status": "resolved", "count": 4 },
    { "status": "submitted", "count": 9 }
  ],
  "by_category": [
    { "category": "Illegal dumping", "count": 6 },
    { "category": "Overflowing bin", "count": 5 },
    { "category": "Missed collection", "count": 2 },
    { "category": "Hazardous waste", "count": 0 },
    { "category": "River or drain litter", "count": 3 },
    { "category": "Other", "count": 0 }
  ],
  "per_day": [
    { "day": "2026-12-15", "count": 2 },
    { "day": "2026-12-17", "count": 5 }
  ],
  "by_month": [
    { "month": "2026-12", "count": 7 }
  ],
  "by_area": [
    { "area_id": 6, "area": "Baling", "count": 0 },
    { "area_id": 1, "area": "Kota Setar", "count": 7 }
  ]
}
```

How each field behaves:
- `area_id` is the area the numbers cover. `null` means all areas.
- `by_status` only includes statuses that have at least one report, ordered alphabetically. Treat a missing status as 0.
- `by_category` always includes all categories, including those with 0 reports, ordered by category id.
- `per_day` covers the `from`/`to` range if given, otherwise the last 30 days. It only includes days with at least one report, oldest first. `day` is `YYYY-MM-DD` in UTC.
- `by_month` (`YYYY-MM`) only includes months with at least one report, oldest first.
- `by_area` is **superadmin only**. It lists every area, including those with 0 reports, ordered by name.

The frontend's `api.stats()` converts these keys to `byStatus`, `byCategory`, `byDay` and `byMonth`.

**Errors**

| Code | Message |
| --- | --- |
| 400 | `from must be a date in YYYY-MM-DD format` |
| 400 | `to must be a date in YYYY-MM-DD format` |
| 400 | `Invalid area_id filter` |
| 401 / 403 | See [Errors](#errors) |

### `GET /api/stats/admins`

Workload and activity for each area admin, ordered by area name.

**Who:** Superadmin
**Headers:** `Authorization: Bearer <token>`

**200**

```json
[
  {
    "id": 14,
    "name": "Kulim Admin",
    "email": "kulim.admin@example.com",
    "area_id": 4,
    "area_name": "Kulim",
    "is_active": true,
    "status_changes": 23,
    "reports_resolved": 11,
    "open_reports_in_area": 5,
    "last_activity": "2026-12-17T09:02:11.456Z"
  }
]
```

| Field | Meaning |
| --- | --- |
| `status_changes` | Total status changes this admin has made |
| `reports_resolved` | Distinct reports this admin set to `resolved` |
| `open_reports_in_area` | Reports in their area that are `submitted`, `verified` or `in_progress` |
| `last_activity` | Time of their latest audit log entry, such as a login or status change. `null` if none. |

**Errors**

| Code | Message |
| --- | --- |
| 401 / 403 | See [Errors](#errors) |

---

## Audit log

Every important action by an admin or superadmin is recorded.

| `action` | When | `target_type` |
| --- | --- | --- |
| `login` | An admin or superadmin logs in | `user` |
| `report_status_changed` | Status change. `details` holds `old_status` and `new_status`. | `report` |
| `report_deleted` | Report deleted | `report` |
| `report_assigned` | Report moved or assigned | `report` |
| `admin_created` | Superadmin creates an admin | `user` |
| `admin_updated` | Superadmin changes an admin | `user` |
| `admin_deactivated` | Superadmin disables an admin | `user` |
| `area_created`, `area_updated`, `area_deleted` | Area changes | `area` |
| `escalation_created` | Admin sends an escalation | `escalation` |
| `escalation_updated` | Superadmin answers or changes one | `escalation` |

### `GET /api/audit`

Newest first, with paging.

**Who:** Superadmin
**Headers:** `Authorization: Bearer <token>`

**Query parameters (optional)**

| Param | Example | Meaning |
| --- | --- | --- |
| `actor_id` | `?actor_id=14` | Only actions by this user |
| `action` | `?action=login` | Only this action, from the table above |
| `from` | `?from=2026-12-01` | On or after this date |
| `to` | `?to=2027-01-01` | Before this date (exclusive) |
| `limit` | `?limit=50` | 1 to 200. Default 50. |
| `offset` | `?offset=50` | Rows to skip. Default 0. |

**200**

```json
{
  "total": 134,
  "limit": 50,
  "offset": 0,
  "rows": [
    {
      "id": 134,
      "actor_id": 14,
      "actor_name": "Kulim Admin",
      "actor_role": "admin",
      "action": "report_status_changed",
      "target_type": "report",
      "target_id": 12,
      "details": { "old_status": "submitted", "new_status": "verified" },
      "created_at": "2026-12-17T09:02:11.456Z"
    }
  ]
}
```

`total` is the number of rows that match the filters, so use it for paging.

**Errors**

| Code | Message |
| --- | --- |
| 400 | `Invalid actor_id` |
| 400 | `Invalid action` |
| 400 | `from must be a date in YYYY-MM-DD format` |
| 400 | `to must be a date in YYYY-MM-DD format` |
| 400 | `limit must be 1 to 200` |
| 400 | `offset must be 0 or more` |
| 401 / 403 | See [Errors](#errors) |

---

## Endpoint summary

| Method and path | Who |
| --- | --- |
| `GET /api/health` | Anyone |
| `POST /api/auth/register` | Anyone |
| `POST /api/auth/login` | Anyone |
| `GET /api/auth/me` | Logged in |
| `GET /api/categories` | Anyone |
| `GET /api/areas` | Anyone |
| `GET /api/areas/detect` | Anyone |
| `GET /api/stats/public` | Anyone |
| `POST /api/areas` | Superadmin |
| `PATCH /api/areas/:id` | Superadmin |
| `DELETE /api/areas/:id` | Superadmin |
| `POST /api/reports` | Resident |
| `GET /api/reports` | Logged in (scoped by role) |
| `GET /api/reports/:id` | Reporter, assigned cleaner, managing admin |
| `PATCH /api/reports/:id/status` | Admin (own area) or superadmin |
| `PATCH /api/reports/:id/assign` | Superadmin |
| `DELETE /api/reports/:id` | Admin (own area) or superadmin |
| `GET /api/admins` | Superadmin |
| `POST /api/admins` | Superadmin |
| `PATCH /api/admins/:id` | Superadmin |
| `POST /api/escalations` | Area admin |
| `GET /api/escalations` | Admin (own) or superadmin (all) |
| `GET /api/escalations/:id` | Admin (own) or superadmin |
| `PATCH /api/escalations/:id` | Superadmin |
| `GET /api/stats` | Admin (own area) or superadmin |
| `GET /api/stats/admins` | Superadmin |
| `GET /api/audit` | Superadmin |

---

## Cleaners (Phase 2c)

A **cleaner** belongs to one district. The district admin gives them jobs; the cleaner must upload an "after" photo to finish a job; the admin then approves (resolves) it or sends it back. Migration: `database/migration_004_cleaners.sql`.

Flow: `verified` → admin gives job to cleaner (`in_progress`) → cleaner finishes with photo (waiting for check) → admin resolves, or sends back to the cleaner.

| Method | Path | Who | Body / query | Notes |
|---|---|---|---|---|
| GET | `/api/cleaners` | admin, superadmin | `area_id` (superadmin) | An area admin sees only their district. Includes `open_jobs`, `finished_jobs`. |
| POST | `/api/cleaners` | admin, superadmin | `name, email, password (8+), phone?, area_id (superadmin)` | An area admin's cleaner is always in their own district. |
| PATCH | `/api/cleaners/:id` | admin, superadmin | `name?, phone?, is_active?` | 404 for a cleaner of another district. |
| PATCH | `/api/reports/:id/cleaner` | admin, superadmin | `cleaner_id, note?` | Report must be open and in your district; cleaner must be active and in the same district. Sets status `in_progress`. |
| PATCH | `/api/reports/:id/send-back` | admin, superadmin | `note` (required) | Only after the cleaner finished. Job goes back to the cleaner. |
| GET | `/api/jobs` | cleaner | | The cleaner's own jobs: open first, then waiting for check, then finished. |
| POST | `/api/jobs/:id/done` | cleaner | multipart: `photo` (required, JPG/PNG ≤ 5 MB), `note?` | Saves the after photo; the admin is notified. |

Other changes:
- `PATCH /api/reports/:id/status` with `rejected` now requires a `note` (the reason).
- `GET /api/reports` requires login: a resident sees only their own reports, an area admin only their district.
- `GET /api/reports/:id` is allowed for the reporter, the assigned cleaner and the admins who manage it.
- `GET /api/stats/public` (no login): totals only (`total, this_month, this_year, resolved, active, districts, by_month`).
- Report responses now include `cleaner_id, cleaner_name, cleaner_assigned_at, cleaner_done_at, after_photo_url, cleaner_note`.

### Cleaner sign-up, location and open jobs (Phase 2d)

Migrations: `005_cleaner_signup` (`approval_status`), `006_remove_location` (no location columns: positions are never stored), `007_location_consent` (time of consent), `008_indexes_rls` (indexes, row-level security).

| Method | Path | Who | Body | Notes |
|---|---|---|---|---|
| POST | `/api/auth/register-cleaner` | anyone | `name, email, password (8+), phone, area_id` | Creates a **pending** cleaner. Also needs `location_consent: true`. Login returns 403 until approved. |
| PATCH | `/api/cleaners/:id/approval` | admin of that district, superadmin | `approve: true/false` | Only for pending cleaners. |
| GET | `/api/jobs/available` | cleaner | | Approved (`verified`) reports in the cleaner's district that no cleaner has taken. |
| GET / POST / DELETE | `/api/jobs/consent` | cleaner | | Read, give or withdraw consent to share location. Withdrawing removes the cleaner from the admin map at once. |
| POST | `/api/jobs/:id/take` | cleaner | | First cleaner wins; 409 if already taken or not in their district. Status becomes `in_progress`. |

`GET /api/cleaners` now also returns `approval_status`. Live positions are described below.

### Live cleaner tracking (WebSocket) and routing (OSRM)

No database change: live positions are kept **in server memory only** and removed when the cleaner goes off duty, closes the app, or sends nothing for 10 minutes.

**WebSocket** `ws://<host>/ws` (`backend/src/lib/live.js`)

| Direction | Message | Notes |
|---|---|---|
| handshake | `Origin` header | Only the `FRONTEND_URL` origins; others get 403. Messages are limited to 4 KB. |
| client → server | `{type:'auth', token}` | Must be sent first (within 10 s). Invalid token or disabled account: socket closed (4001). |
| server → client | `{type:'ready', role}` | |
| server → admin | `{type:'snapshot', cleaners:[{id,name,area_id,lat,lng,at}]}` | On connect. Area admin: own district only; superadmin: all. |
| cleaner → server | `{type:'location', lat, lng}` | Only accepted from approved, active cleaners who gave consent (otherwise `{type:'consent_required'}`). Numbers only. Sent about every 15 s while the jobs page is open. |
| cleaner → server | `{type:'off'}` | Off duty: position removed. |
| server → admin | `{type:'cleaner', id,name,area_id,lat,lng,at}` / `{type:'cleaner_off', id}` | Live updates for the admin's district. |

**OSRM** (free public server `router.project-osrm.org`, called from the browser in `frontend/src/osrm.js`): the Table service gives the road distance and travel time from every on-duty cleaner to a report; the Route service draws the road route. The admin's "Give to cleaner" panel marks the **nearest available** cleaner (no job now, shortest travel time) and pre-selects them.

## Automatic job giving (nearest cleaner)

When an admin sets a report to `verified` (`PATCH /api/reports/:id/status`), the server gives it straight to the
nearest working cleaner of the report's district (`backend/src/lib/autoAssign.js`):

- Candidates: approved, active cleaners of that district who are sharing a live location (WebSocket).
- Order: cleaners with no open job first, then shortest road time (free OSRM server; straight-line distance if OSRM does not answer).
- The report becomes `in_progress` with that cleaner; a history note records the cleaner and distance; audit action `report_cleaner_auto_assigned`.
- Response adds `auto_assigned: { cleaner_id, cleaner_name, distance_text }` (or `null`), and `status` is `in_progress` when given.
- If no cleaner is working, the report stays `verified` (open for any cleaner to take). A background check every 60 s
  gives waiting approved reports to the nearest cleaner as soon as one is online.
- The admin can still change the cleaner with `PATCH /api/reports/:id/cleaner`.
