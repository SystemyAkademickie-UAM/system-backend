# HTTP API

Base URL (example): `http://127.0.0.1:8080`  
Global prefix: `/api`

## Health (smoke)

**Endpoint:** `GET /api/counter/health`

**Response:** `200 OK` with JSON body:

| Field | Type    | Description   |
| ----- | ------- | ------------- |
| `ok`  | boolean | Always `true` |

## Increment counter

**Endpoint:** `POST /api/counter/increment`

**Request body (JSON):**

| Field            | Type    | Rules       | Description                          |
| ---------------- | ------- | ----------- | ------------------------------------ |
| `currentCount`   | integer | integer ≥ 0 | Last count from the client’s state   |

**Response:** `201 Created` with JSON body:

| Field   | Type    | Description        |
| ------- | ------- | ------------------ |
| `count` | integer | `currentCount + 1` |

**Example**

```http
POST /api/counter/increment HTTP/1.1
Host: 127.0.0.1:8080
Content-Type: application/json

{"currentCount": 3}
```

```json
{ "count": 4 }
```

Validation errors return `400` with:

| Field | Type | Description |
| ----- | ---- | ----------- |
| `statusCode` | integer | Always `400` for validation failures. |
| `message` | string | Human-readable summary (comma-separated when multiple rules fail). |
| `errors` | string[] (optional) | Individual validation messages. |
| `error` | string | `"Bad Request"`. |

Clients send the previous value; the response carries the incremented value.

---

## Admin organizations (super role) 

Manage institutional SAML configuration stored in **`auth.organizations`** and **`auth.idp_certificates`**. Requires **`super`** role on the caller's **`auth.accounts`** row.

| Endpoint | Method | Description |
| -------- | ------ | ----------- |
| `/api/admin/organizations` | `POST` | Create organization. Required: `name`, `loginMethod` (`saml` or `email`), `accountLimit` (1–100000), `domain`, `representative` (`fullName`, `email`), `address` (`town`, `street`). `saml` also requires `metadataUrl`, or `entityId` + `ssoLoginUrl` + `certificatePem`. Domain may be a hostname, `localhost`, `127.0.0.1`, or `192.168.0.0`–`192.168.0.255`. `PUT` accepts `accountLimit`. Creating another account past the limit returns 400. |
| `/api/admin/organizations` | `GET` | List organizations. Each row is `id`, `name`, `isActive`, `domain`. |
| `/api/admin/organizations/bulk` | `POST` | Body `{ "ids": [11, 12] }`, 1–50 ids. Returns `{ "organizations": [...] }` where each item is the full stored record (login method, domain, representative, address, SAML fields, certificate summary, timestamps). |
| `/api/admin/organizations/:id` | `GET` | Full organization record, including domain, representative, and address. |
| `/api/admin/organizations/:id` | `PATCH` | Update name, contact, SSO URLs, `isActive`. |
| `/api/admin/organizations/:id` | `DELETE` | Soft-delete (`is_active = false`). |
| `/api/admin/organizations/:id/sync-from-metadata` | `POST` | Re-fetch IdP metadata from stored `metadata_url` and rotate signing certificate. |
| `/api/admin/organizations/:id/certificates` | `POST` | Rotate IdP signing certificate (PEM body). |
| `/api/admin/organizations/:id/certificates/:certId` | `DELETE` | Revoke certificate. |
| `/api/admin/organizations/administrators` | `GET` | Administrators of every active organization. Each item adds `organizationId` and `organizationName`. |
| `/api/admin/organizations/:organizationId/administrators` | `GET` | List organization administrators (`administrator` role). |
| `/api/admin/organizations/:organizationId/administrators/candidates` | `GET` | People already in the organization who do not hold `administrator`. |
| `/api/admin/organizations/:organizationId/administrators` | `POST` | Grant `administrator` to one of those people. Body: `{ "userId": 7 }`. The caller cannot grant the role to themselves. |
| `/api/admin/organizations/:organizationId/administrators/email` | `POST` | Email organizations only. Body: `{ "email", "name", "surname" }`. Creates the person when they do not exist yet, or reuses them, and grants `administrator`. Works whether or not the organization already has other accounts. Magic-link login can then find them. SAML organizations do not use this call. |
| `/api/admin/organizations/:organizationId/administrators/:accountId` | `DELETE` | Revoke organization administrator role. |

**Bootstrap super admin:** set `SUPERADMIN_BOOTSTRAP_EMAIL` in `.env`. On first startup (or first SAML login with that email), when no `super` account exists, the API inserts one row in `auth.accounts`. Optional `SUPERADMIN_BOOTSTRAP_ORGANIZATION_ID` (default: first active organization).

---

## Organization accounts (organization administrator or super)

An organization administrator can use these routes only when the session organization is the organization in the URL. A super administrator can use them for any active organization. Accounts from any other organization are not listed, exported, changed, or removed.

An organization administrator may assign `student` or `lecturer`. A super administrator may also assign `administrator`. The `super` role is not assigned here. Add and import reuse an existing person and do not change that person's email, name, surname, or nickname. Creating a new person and that person's account is one database transaction: if the account row fails, the person row is undone. `PATCH` is the call that edits those fields. A profile change and a role change in the same `PATCH` are one transaction. `PATCH` refuses the edit when the person also belongs to another organization.

| Endpoint | Method | Description |
| -------- | ------ | ----------- |
| `/api/admin/organizations/:organizationId/accounts` | `GET` | Every account in the organization: `accountId`, `userId`, `email`, `name`, `surname`, `nickname`, `role`. |
| `/api/admin/organizations/:organizationId/accounts/page` | `GET` | One page ordered by `accountId`. Query `afterAccountId` (default `0`) and `limit` (default and maximum `100`). Response `{ "items": [...], "nextAfterAccountId": 100 }` or `nextAfterAccountId: null` on the last page. |
| `/api/admin/organizations/:organizationId/accounts/:accountId` | `GET` | One account. `404` when that account is not in this organization. |
| `/api/admin/organizations/:organizationId/accounts` | `POST` | Body `email`, `name`, `surname`, `role`, optional `nickname`. Creates the person when the email is new. When the person already exists, adds the role and leaves their email, name, surname, and nickname as stored. |
| `/api/admin/organizations/:organizationId/accounts/:accountId` | `PATCH` | Any of `email`, `name`, `surname`, `nickname`, `role`. |
| `/api/admin/organizations/:organizationId/accounts/import` | `POST` | Body `{ "users": [ ... ] }` with at most 500 rows. Response `{ "created", "updated", "skipped", "failed" }`. An existing person is reused. A role that is already present is `skipped`. `updated` stays `0`. |
| `/api/admin/organizations/:organizationId/accounts/export` | `GET` | `text/csv` of every account in this organization. |
| `/api/admin/organization-log` | `GET` | Organization administrator log for the session organization. Query: `category` (`all`, `organization`, `group`), `limit`, and together `before`, `beforeId`, `beforeSource`. |
| `/api/admin/organizations/:organizationId/accounts/:accountId/magic-link` | `POST` | Sends the existing email magic link. Allowed only when the organization `loginMethod` is `email`. |
| `/api/admin/organizations/:organizationId/accounts/:accountId` | `DELETE` | Removes the account in this organization. The user row is deleted only when no membership remains. |

Register organizations via admin API (no migration seed). Example: UAM — `metadataUrl` = `https://sso.amu.edu.pl/simplesaml/saml2/idp/metadata.php`. Local dev IdP — see [saml-local-idp.md](./saml-local-idp.md).

---

## Production logs (super role + file archive)

The API writes Nest and browser-forwarded lines to **one plaintext file per calendar day** (`live/YYYY-MM-DD.log`, timezone `Europe/Warsaw`). Closed days are **gzip-compressed** to `archive/YYYY-MM-DD.log.gz`. After a month ends, those gzip files are packed into `archive/YYYY-MM.zip`. Files older than `PRODUCTION_LOG_TTL_DAYS` (default 90 days; deprecated alias `PRODUCTION_LOG_TTL_SLOTS`) are deleted. There is **no env for rotation interval**. Directory: `PRODUCTION_LOG_DIR` or `../logs` (workspace `logs/` next to `system-backend`).

**List days —** `GET /api/admin/logs`

**Authorization:** **super** role via the `maq_session` cookie. A session token in the query string is not accepted. Missing or non-super → `403 Forbidden`.

**Response:** `200 OK`

```json
{ "days": ["2026-09-04", "2026-09-05"], "timeZone": "Europe/Warsaw" }
```

**Export one day (ciphertext) —** `POST /api/admin/logs/export`

The HTTP body is **not** log plaintext. The client sends an uncompressed P-256 public key (base64). The server replies with AES-256-GCM fields; the browser derives the key via ECDH and decrypts locally.

**Request body (JSON):**

| Field | Type | Rules | Description |
| ----- | ---- | ----- | ----------- |
| `clientPublicKey` | string | base64, 65-byte uncompressed P-256 | Browser ECDH public key |
| `day` | string (optional) | `today` or `YYYY-MM-DD` | Default `today` (current Warsaw calendar day) |
| `auth` | string (optional) | — | Bearer alternative to `maq_session` |

**Response:** `200 OK` — `day`, `algorithm`, `serverPublicKey`, `iv`, `ciphertext`, `authTag` (all secrets as base64). `404` if that day has no file.

## Admin database backup (super role)

Encrypted `pg_dump` (custom format) wrapped in gzip + AES-256-GCM. Super role only. Server-key files start with a 16-byte IV, then ciphertext and a 16-byte auth tag. Key: `BACKUP_ENCRYPTION_KEY` (min 32 characters; SHA-256 derived). Required when `NODE_ENV=production`. Password files start with `MAQBKPV2`, a 16-byte salt, and a 16-byte IV. The key is PBKDF2-SHA-256 (100000 iterations). The password is accepted only in the POST body, not in a header.

**Schedule —** `GET /api/admin/backup/schedule` and `PUT /api/admin/backup/schedule`

**PUT body:** `{ "enabled": true, "interval": "daily", "timeOfDay": "02:00" }`. `interval` is `daily`, `every_3_days`, `weekly`, `every_2_weeks`, or `custom`. `custom` also requires `customIntervalDays` from 1 to 365. `timeOfDay` is `HH:mm` in the server's local clock. A daily run is skipped when a backup already exists on that local calendar day.

**Export —** `GET /api/admin/backup/export` uses the server key. `POST /api/admin/backup/export` with `{ "password": "..." }` (at least 8 characters) writes a password file.

**Authorization:** **super** role (`maq_session`). Missing or non-super → `403 Forbidden`. Missing/short key → `500`. A short password → `400`.

**Response:** `200 OK` — `application/octet-stream` attachment (`backup-<iso>.enc`). Streamed; do not buffer the whole dump in the browser when possible.

**Import —** `POST /api/admin/backup/import`

**Content-Type:** `multipart/form-data` field `file` (`.enc` only, max 100 MiB) and optional `password` for a password file. A password file without a password, or with a wrong password, → `400`.

**Authorization:** **super** role. Invalid file → `400`. Restore runs `pg_restore --clean --if-exists` against the configured `DATABASE_*` (destructive).

**Response:** `200 OK`

```json
{ "restored": true, "message": "Database restored successfully" }
```

## Admin statistics (super role)

`GET /api/admin/statistics/requirements`, `/overview`, `/activity`, `/performance`, `/teachers`, `/organizations`, and `/system`.

**Authorization:** the selected session role must be **super** (`maq_session`). A person who holds a super account but is currently working as another role is refused. Missing session or any other selected role → `403` `{ "message": "Not authorized" }`.

**Window:** `from` and `to` (`YYYY-MM-DD` in Europe/Warsaw, or an ISO datetime) or `semester` such as `2026Z`. Do not send `semester` together with `from` or `to`. The default window is the last 30 days. `/requirements` defaults to semester `2026Z`. Maximum window is 400 days.

Request timing and “who was active” start when the collector is deployed. There is no history before that. The collector stores numeric user, organization, and role ids only. It does not store email addresses, IP addresses, or raw URLs, and `analytics.user_daily_activity` has no foreign key to `auth.users`, so the rows remain after an account is deleted. Rows older than `STATISTICS_RETENTION_DAYS` (default 400) are deleted even when `STATISTICS_COLLECTOR_ENABLED=false`. Set that flag to `false` to stop collection. Request timing has no organization column: `performance.organizationId` and overview `requests.organizationId` are `null`, while `range.organizationId` still filters users, sign-ins, and adoption.

A group counts toward adoption when it has at least `minStudents` enrollments (default 1) and it was created in the window or had an organization-log, backlog, or activity-backlog event in the window. The field definitions and example JSON live with the statistics screen notes, not in this file.

---

**Browser ingest —** `POST /api/client-logs`

**Authorization:** any valid session. No session → `403`. Rate-limited per client IP.

| Field | Type | Rules | Description |
| ----- | ---- | ----- | ----------- |
| `level` | string | `error` or `warn` | Severity |
| `message` | string | max 4000 chars | Line text (tokens stripped server-side where `Bearer …` appears) |
| `source` | string (optional) | max 4000 chars | e.g. script URL |

**Response:** `{ "accepted": true }`

---

## Login (opaque API bearer issuance)

Issues a **plaintext** opaque bearer token. Clients send it back as the **`maq_auth`** HTTP-only cookie (browsers, automatic) **or** an **`Authorization: Bearer <token>`** header (non-browser API clients). The token is **never** read from the URL query string. The server persists only **`hex(HMAC-SHA256(SESSION_HMAC_SECRET, plaintext))`** (`API_TOKEN_HMAC_SECRET` is the legacy alias) in Postgres **`autoryzacja.tokens.token_hmac`** plus **`user_id`**, **`browser_uuid`** (**PostgreSQL `uuid`** — clients MUST send an RFC 4122 UUID in **`X-Browser-ID`**), **`created_at`**, **`expired_at`** — recovering the plaintext from the database digest is intentionally infeasible without brute-forcing candidate tokens offline.

**Prerequisite (legacy exchange path):** authenticate via **SAML** so the browser holds HTTP-only **`saml_session`**, then call this endpoint to mint **`maq_auth`**. When ACS receives a valid **`browserId`** in RelayState, it mints **`maq_auth`** directly and the SPA can skip this call.

**Endpoint:** `POST /api/login`

**Headers:**

| Header | Description |
| ------ | ----------- |
| `X-Browser-ID` | Required RFC 4122 UUID. Binds issuance (and downstream **strong** checks) to `autoryzacja.tokens.browser_uuid`. |

**Request body**

Optional JSON is **reserved for future email/password provisioning** — omit the body entirely for the SAML-exchange flow today.

**Response:** `200 OK` with JSON body:

| Field | Type | Description |
| ----- | ---- | ----------- |
| `auth` | string | One-time-visible opaque token (transport over **HTTPS only** outside local dev). |

**Errors:**

| Situation | HTTP | Notes |
| --------- | ---: | ----- |
| Missing / invalid `X-Browser-ID` (non-UUID) | `400` | Validation error envelope. |
| Missing / invalid SSO cookie | `401` | JSON body includes `error` codes `SAML_SESSION_REQUIRED` / `SAML_SESSION_INVALID`. |

Rotate previous rows for `(user_id, browser_uuid)` on each issuance (single active bearer per browser install).

Configure **`SESSION_HMAC_SECRET`** (≥ 32 ASCII characters in **`NODE_ENV=production`**; **`API_TOKEN_HMAC_SECRET`** is the legacy alias and is still accepted when the current name is unset), **`API_TOKEN_IDLE_TIMEOUT_SECONDS`** (sliding idle, default 24 min), and **`API_TOKEN_ABSOLUTE_MAX_SECONDS`** (absolute cap, default 8 h).

**Session lifetime:** `maq_auth` and `saml_session` are **session cookies** (no `Max-Age`) — dropped on browser close. Server-side `expired_at` is the source of truth: a sliding idle window is refreshed on each authenticated request, never past the absolute cap measured from `created_at`. After idle expiry or the cap, the token is rejected and the user must re-authenticate.

**Rate limiting:** `POST /api/login`, `POST /api/login/active-role`, `POST /api/login/context`, and `GET /api/auth/saml/login` are throttled per client IP (`@nestjs/throttler`); exceeding the limit returns `429 Too Many Requests`.

---

## Magic-link login (email)

**Request —** `POST /api/login/magic-link/request`

Body: `{ "email": "…", "organizationId": 11 }` (`organizationId` optional). Super role on org 1 is allowed without an email tenant.

The email **verify URL** uses the requesting SPA origin (`Origin` / `X-Forwarded-Host`) when it matches this API host, otherwise `MAGIC_LINK_VERIFY_BASE_URL`. That way WMI production and the testing playground can share one backend image.

**Verify —** `POST /api/login/magic-link/verify` body `{ "token": "…" }` — consumes the one-time token and sets the session cookie.

---

## Login session (API token cookie)

Browser clients that already hold **`maq_auth`** (e.g. after SAML ACS mint with RelayState browser id) can verify the session without a live SAML cookie.

**Endpoint:** `GET /api/login/me`

**Headers:**

| Header | Description |
| ------ | ----------- |
| `X-Browser-ID` | Required RFC 4122 UUID bound to the token row. |

**Response:** `200 OK` with JSON body (same shape as **`GET /api/auth/saml/me`**):

| Field | Type | Description |
| ----- | ---- | ----------- |
| `authenticated` | boolean | Whether the token resolves to a user. |
| `user` | object | Present when authenticated; includes `email`, `displayName`, `role`, `availableRoles`, etc. |

The `user` object exposes role information:

| Field | Type | Description |
| ----- | ---- | ----------- |
| `role` | string | **Active** role in the session organization. Omitted while `selectionRequired` is true and no role has been confirmed. |
| `availableRoles` | string[] | All distinct roles the user holds, ordered highest → lowest privilege (`super`, `administrator`, `lecturer`, `student`). |
| `organizationId` | number \| null | Organization bound to this session. |
| `selectionRequired` | boolean | True when the user belongs to more than one organization/role pair and has not confirmed one for this session. |
| `memberships` | object[] | Active organizations: `{ organizationId, name, roles }`. Inactive organizations are omitted. |

When not authenticated, returns `{ "authenticated": false }` (still `200`).

Uses **strong** auth (`maq_auth` + matching `X-Browser-ID`) when the header is present; falls back to **soft** auth (`maq_auth` cookie only) so the SPA can restore UI session state when the browser id header is missing or mismatched.

---

## Organization and role selection

After login, a remembered organization and role are applied when that account still exists. A user with only one organization and one role is signed in as that pair and the pair is remembered. Otherwise `user.selectionRequired` is true until the user confirms a choice. The confirmation is stored on the user, so the next login skips the question.

**Endpoint:** `POST /api/login/context`

**Body:**

| Field | Type | Description |
| ----- | ---- | ----------- |
| `organizationId` | number | Active organization the user belongs to. |
| `role` | string | Role held in that organization (`super`, `administrator`, `lecturer`, `student`). |

**Response:** `200 OK` — same shape as `GET /api/login/me`, with `selectionRequired` false. `400` when the user does not hold that role in the organization. `401` when the session is missing. `409 Conflict` (`error: "MAINTENANCE_ROLE_SWITCH_BLOCKED"`) when attempting to change role (or pick a non-`super` role while holding `super`) during active maintenance mode.

---

## Active role selection

Lets a user with more than one role choose which role is active for the UI. The choice is stored on the session row and reflected by `GET /api/login/me` (`user.role`). Prefer `POST /api/login/context` when the user can also belong to more than one organization. Cleared on logout.

**Endpoint:** `POST /api/login/active-role`

**Headers:** `X-Browser-ID` (RFC 4122 UUID bound to the token row).

**Authorization:** **strong** token + browser binding when possible; **soft** fallback (`maq_auth` cookie only).

**Request body:**

| Field | Type | Description |
| ----- | ---- | ----------- |
| `role` | string | Role to activate. Must be held in the session organization. |

**Response:** `200 OK` — same shape as `GET /api/login/me`, with `user.role` set to the selected role.

**Errors:**

| Status | When |
| ------ | ---- |
| `400 Bad Request` | The requested role is not held in the session organization. |
| `401 Unauthorized` | No valid session. |
| `409 Conflict` | Role switching is disabled while technical maintenance mode is active (`error: "MAINTENANCE_ROLE_SWITCH_BLOCKED"`). |

---

## Logout (clear API auth cookies)

Clears HTTP-only **`maq_auth`**, **`maq_active_role`**, and SAML session cookies for this browser origin. Revokes the current `maq_auth` database row when present. Does **not** perform IdP single logout — use **`GET /api/auth/saml/logout`** for institutional SSO sign-out.

**Endpoint:** `POST /api/logout`

**Request body:** none.

**Response:** `200 OK` with JSON body:

| Field | Type | Description |
| ----- | ---- | ----------- |
| `success` | boolean | Always `true` when cookies were cleared. |

---

## Registration wizard (`/login` UI)

After SAML, first-time users complete nickname, avatar, and EULA in the SPA before accessing `/groups`. All steps require **`maq_auth`** (from ACS mint or **`POST /api/login`**) and **`X-Browser-ID`** unless noted.

**Endpoint:** `GET /api/login/registration-status`

**Headers:** `X-Browser-ID` (RFC 4122 UUID).

**Authorization:** **strong** token + browser binding when possible; **soft** fallback (`maq_auth` cookie only).

**Response:** `200 OK`

| Field | Type | Description |
| ----- | ---- | ----------- |
| `userId` | integer | `auth.users.id`. |
| `email` | string | User email from SAML provisioning. |
| `nickname` | string | Display nickname (empty until profile step). |
| `avatarId` | integer | Selected avatar id. |
| `registrationCompleted` | boolean | Profile step done. |
| `eulaAccepted` | boolean | EULA accepted. |

**Endpoint:** `POST /api/login/profile`

**Request body:** `{ "nickname": string (1–15 chars), "avatarId": integer }`

**Authorization:** **strong** only.

**Endpoint:** `POST /api/login/accept-eula`

**Request body:** `{}` (optional)

**Authorization:** **strong** only.

---

## User profile (authenticated)

**Endpoint:** `GET /api/profile`

**Authorization:** **soft** (`maq_auth` cookie, `Authorization: Bearer` header, or body `auth`). No `X-Browser-ID` required.

Returns the current user's profile row (nickname, avatar, registration flags, etc.).

**Endpoint:** `PATCH /api/profile/settings`

Updates nickname and/or avatar for the logged-in user. Nickname: 1–15 characters (non-empty after trim).

---

## Activity completions (lecturer)

Bulk read/write of which students completed a group activity (for assign-activity modal).

**Endpoint:** `GET /api/groups/:groupId/activities/:activityId/completions`

**Authorization:** lecturer + soft auth. Activity must belong to the group (via stage join). `404` if group/activity missing or activity not in group.

**Response:** `200 OK`

```json
{ "activityId": 42, "completedAccountIds": [101, 105, 112] }
```

**Endpoint:** `PATCH /api/groups/:groupId/activities/:activityId/completions`

**Body:** `{ "accountIds": [101, 105, 112] }` — target set of enrolled students with activity **completed**. Idempotent.

**Response:** `200 OK`

```json
{
  "activityId": 42,
  "granted": 2,
  "revoked": 1,
  "completedAccountIds": [101, 105, 112]
}
```

Adjusts `gamification.student_stats.currency` and `totalEarned` like `POST .../activities/:activityId/toggle`. All account IDs must be enrolled in the group.

---

## User groups (student & lecturer)

Retrieves groups the authenticated user belongs to: student enrollments and lecturer-owned groups.

**Endpoint:** `GET /api/groups`

**Headers:**

| Header | Description |
| ------ | ----------- |
| `X-Browser-ID` | Required UUID binding for strong session verification. |

**Query parameters:**

| Parameter | Type | Description |
| --------- | ---- | ----------- |
| `auth` | string (optional) | Plaintext bearer token (alternative to `maq_auth` cookie). |

**Authorization:** **strong** token + browser binding.

**Unauthenticated / invalid session:** returns `{ "statusCode": 200, "groups": [] }` — same shape as an authenticated user with zero groups. Check auth separately before treating an empty list as “no memberships”.

**Response:** `200 OK` with JSON body:

| Field | Type | Description |
| ----- | ---- | ----------- |
| `statusCode` | integer | Always `200`. |
| `groups` | array | Array of `UserGroupListItem` objects. |

**UserGroupListItem object:**

| Field | Type | Description |
| ----- | ---- | ----------- |
| `id` | integer | Public group ID (includes `GROUP_RESPONSE_GROUP_ID_OFFSET`). |
| `groupName` | string | Group display name (`education.groups.name`). |
| `subjectName` | string | Currently mirrors `groupName` until subject is stored separately. |
| `bannerId` | string \| null | Group banner reference (`education.groups.image_ref`). |
| `lecturers` | string | Lecturer full name; empty string when unknown. |
| `description` | string \| null | Group description. |
| `shopOpen` | boolean | Indicates whether the group's shop is currently open. |
| `isHidden` | boolean | Whether the authenticated lecturer or enrolled student has hidden this group on their personal group list (`education.hidden_groups`). Always `false` for `otherGroups` and non-member views. |

**Example**

```http
GET /api/groups HTTP/1.1
Host: 127.0.0.1:8080
X-Browser-ID: <BrowserUUID>
Cookie: maq_auth=<token>
```

```json
{
  "statusCode": 200,
  "groups": [
    {
      "id": 100001,
      "groupName": "Grupa A",
      "subjectName": "Grupa A",
      "bannerId": "banner-uuid",
      "lecturers": "Jan Kowalski",
      "description": "Opis grupy",
      "isHidden": false
    }
  ]
}
```

### Hide or unhide a group (student & lecturer)

**Endpoint:** `PUT /api/groups/:groupId/hidden`

**Authorization:** Authenticated lecturer owning the group or student enrolled in the group (`maq_session` / `maq_auth` cookie, `Authorization: Bearer`, or body `auth`). Uses `GroupAccessPolicy` (`activeRole` and `organizationId`). Personal preference stored in `education.hidden_groups` — does not affect group membership or other users.

**Request body (JSON):**

| Field | Type | Rules | Description |
| ----- | ---- | ----- | ----------- |
| `hidden` | boolean | required | `true` to hide the group on the caller's list, `false` to unhide it (idempotent). |
| `auth` | string (optional) | — | Optional legacy soft auth token. |

**Response:** `200 OK`

```json
{
  "groupId": 100001,
  "isHidden": true
}
```

**Errors:** `400 Bad Request` (invalid `groupId` or non-boolean `hidden`), `401 Unauthorized` (missing/invalid session), `403 Forbidden` (caller is neither the owning lecturer nor an enrolled student of `:groupId`), `404 Not Found` (group does not exist).

---

## Groups (lecturer)

Requires **PostgreSQL** and matching TypeORM entities (see `.env.example`: `DATABASE_*`, optional `TYPEORM_SYNC=true` for local schema sync).

**Endpoint:** `POST /api/groups/new`

**Headers:**

| Header | Description |
| ------ | ----------- |
| `X-Browser-ID` | UUID; must match `autoryzacja.tokens.browser_uuid` for this bearer. |

**Request body (JSON):**

| Field | Type | Description |
| ----- | ---- | ----------- |
| `auth` | string | Plaintext bearer; server matches `hex(HMAC-SHA256(secret, auth))` against `autoryzacja.tokens.token_hmac`. |
| `group.name` | string | Group display name (`edukacja.grupy.nazwa`). |
| `group.description` | string (optional) | Maps to `edukacja.grupy.opis`. |
| `group.currency` | string (optional) | Maps to `edukacja.grupy.waluta`. |
| `group.currencyIcon` | string (optional; numeric JSON is accepted—coerced to string) | Maps to `edukacja.grupy.ikona_waluty`. |
| `group.life` | integer (optional, ≥ 0) | Maps to `edukacja.grupy.zycie`; numeric strings are parsed where sent as strings. |
| `group.lifeIcon` | string (optional; numeric JSON accepted—coerced) | Maps to `edukacja.grupy.ikona_zycia`. |
| `group.bannerRef` | string (optional) | Maps to `edukacja.grupy.obrazek_ref`. |
| `group.entryCode` | string (optional) | Maps to `edukacja.grupy.kod_wstepu`. |

**Errors:** JSON **`group: 0`** means creation failed—check Nest logs (`GroupsService`) for the Postgres **`detail`** (FK/type/null violations).

**Authorization:** **strong** check — plaintext `auth` must map to a non-expired stored HMAC row, and `X-Browser-ID` must match `browser_uuid`. Then **`autoryzacja.konta`** must contain **`rola = lecturer`** for **`id_uzytkownika`** matching the token user. New **`edukacja.grupy`** rows set **`id_konta_prowadzacego`** to that lecturer row's **`autoryzacja.konta.id`**. Other endpoints can reuse **soft** token-only resolution via `resolveSubjectSoft` where browser binding is not required.

**Response:** `200 OK` with JSON body:

| Field | Type | Description |
| ----- | ---- | ----------- |
| `statusCode` | integer | Example contract uses `200` on success. |
| `group` | integer | Success: **`edukacja.grupy.id` + 100 000** (see constant `GROUP_RESPONSE_GROUP_ID_OFFSET`); `0` if creation failed; `1` if not authorized. |

**Note:** The offset keeps API `group` values distinct from reserved codes `0` and `1`. Use this value as **`groupId`** in paths such as **`GET /api/groups/:groupId/invite`**.

**Example**

```http
POST /api/groups/new HTTP/1.1
Host: 127.0.0.1:8080
Content-Type: application/json
X-Browser-ID: <BrowserUUID>

{"auth":"<token>","group":{"name":"...","description":"...","currency":"Coin","currencyIcon":"21","life":3,"lifeIcon":"13","bannerRef":"<uuid>","entryCode":"<optional>"}}
```

```json
{ "statusCode": 200, "group": 100137 }
```

*(Example: database row id `137` → JSON `group` `100137` when offset is `100000`.)*

---

### Update shop status (lecturer)

**Endpoint:** `PATCH /api/groups/:groupId/shop-status`

**Headers:**

| Header | Description |
| ------ | ----------- |
| `X-Browser-ID` | UUID; must match `autoryzacja.tokens.browser_uuid` for this bearer. |

**Request body (JSON):**

| Field | Type | Description |
| ----- | ---- | ----------- |
| `auth` | string (optional) | Plaintext bearer. |
| `shopOpen` | boolean | Set to `true` to open the shop, `false` to close it. |

**Authorization:** **strong** token + browser binding. Caller must have the **lecturer** role and must own the group. Missing or invalid auth yields `401 Unauthorized` or `403 Forbidden`.

**Response:** `200 OK` with JSON body:

| Field | Type | Description |
| ----- | ---- | ----------- |
| `statusCode` | integer | Always `200` on success. |
| `group` | integer | Public group id. |
| `updated` | boolean | `true` if successful. |

---

### Get lives system config

**Endpoint:** `GET /api/groups/:groupId/lives-config`

**Headers:**

| Header | Description |
| ------ | ----------- |
| `X-Browser-ID` | UUID; must match `auth.tokens.browser_uuid` for this bearer. |

**Authorization:** **strong** token + browser binding. Any authenticated user (lecturer or enrolled student) can read the config.

**Response:** `200 OK` with JSON body:

| Field | Type | Description |
| ----- | ---- | ----------- |
| `livesEnabled` | boolean | Whether the lives system is active for this group. |
| `livesMax` | integer \| null | Maximum number of lives per student. |
| `livesLabel` | string \| null | Custom display name for lives (e.g. "Tarcze"). |
| `livesIcon` | string \| null | Icon reference for lives. |
| `livesShopEnabled` | boolean | Whether "extra life" appears as a shop product. |

---

### Update lives system config (lecturer)

**Endpoint:** `PATCH /api/groups/:groupId/lives-config`

**Headers:**

| Header | Description |
| ------ | ----------- |
| `X-Browser-ID` | UUID; must match `auth.tokens.browser_uuid` for this bearer. |

**Request body (JSON):** All fields are optional; only provided fields are updated.

| Field | Type | Description |
| ----- | ---- | ----------- |
| `auth` | string (optional) | Plaintext bearer. |
| `livesEnabled` | boolean (optional) | Enable or disable the lives system. |
| `lives` | integer (optional, ≥ 1) | Maximum number of lives. |
| `livesLabel` | string (optional) | Custom display name for lives. |
| `livesIcon` | string (optional) | Icon reference for lives. |
| `livesShopEnabled` | boolean (optional) | Whether "extra life" appears in shop. |

**Authorization:** **strong** token + browser binding. Caller must have the **lecturer** role and must own the group. Missing or invalid auth yields `401 Unauthorized` or `403 Forbidden`.

**Response:** `200 OK` with JSON body:

| Field | Type | Description |
| ----- | ---- | ----------- |
| `statusCode` | integer | Always `200` on success. |
| `group` | integer | Public group id. |
| `updated` | boolean | `true` if at least one field was changed. |

---

## Group posts management (lecturer & student)

Manages announcements / posts in **`education.posts`** for a given course group. Posts support a publishing workflow: new posts start unpublished (hidden); the lecturer can publish/unpublish them at any time.

`title` is plain text, at most **64** characters. `content` is **CommonMark + GFM markdown source**, stored as-is in **`education.posts.content`** (PostgreSQL `text`; no database length constraint). The API accepts at most **5000** characters and strips NUL characters before that check. Existing longer rows stay readable; a later write must bring the field down to the limit. The API does not render the markdown. Raw HTML in the source is not rendered. Fenced code blocks with the language `mermaid` are rendered client-side. Images use markdown image syntax and only render for `https://` URLs or `drive:<uuid>` references (a file in drive storage). A `drive:<uuid>` reference inside an exported template post points at a file of the **source organization**. After that template is imported into another organization the file is not copied, and the client shows a placeholder.

### Create post (lecturer)

**Endpoint:** `POST /api/groups/:id/post`

**Headers:**

| Header | Description |
| ------ | ----------- |
| `X-Browser-ID` | UUID; must match `autoryzacja.tokens.browser_uuid` for this bearer. |

**Request body (JSON):**

| Field | Type | Description |
| ----- | ---- | ----------- |
| `auth` | string | Plaintext bearer (same HMAC rules as groups). |
| `title` | string | Title of the announcement (non-empty, max 64 characters). |
| `content` | string | CommonMark + GFM markdown source (non-empty, max 5000 characters). HTML is not rendered. |
| `createdAt` | string (ISO-8601) | (Optional) Creation date from the frontend. Defaults to server `now()` if omitted. |

Posts are created with `isPublished: false` and `publishedAt: null`.

**Authorization:** **strong** token + browser binding. Caller must have **`autoryzacja.konta`** with **`rola = lecturer`** and must own the group (`edukacja.grupy.teacher_account_id`). Missing lecturer account, invalid token, browser mismatch, or ownership mismatch yields `{ "status": 200, "post": -1 }` (or `-2` for creation error).

**Response example:**
```json
{ "status": 200, "post": 15 }
```

---

### Get posts (lecturer & student)

**Endpoint:** `GET /api/groups/:id/post` (also aliased as `GET /api/groups/:id/posts`)

**Headers:**

| Header | Description |
| ------ | ----------- |
| `X-Browser-ID` | UUID; must match `autoryzacja.tokens.browser_uuid` for this bearer. |

**Query parameters:**

| Field | Type | Description |
| ----- | ---- | ----------- |
| `auth` | string | Plaintext bearer (optional if passed via `maq_auth` cookie). |

**Authorization:** **strong** token + browser binding. Caller must either be the lecturer owning the group OR a student enrolled in the group (`grywalizacja.zapisy`). Unauthorized callers receive an empty posts array.
- **Lecturer (group owner):** sees **all** posts (published and unpublished).
- **Student (enrolled):** sees **only published** posts (`isPublished: true`).

**Response example:**
```json
{
  "status": 200,
  "posts": [
    {
      "id": 15,
      "title": "Zmiana terminu zajęć",
      "content": "Zajęcia w czwartek zostają odwołane.",
      "isPublished": true,
      "createdAt": "2026-06-15T20:00:00.000Z",
      "publishedAt": "2026-06-15T21:30:00.000Z"
    }
  ]
}
```

---

### Update post (lecturer)

**Endpoint:** `PATCH /api/groups/:id/post/:postId`

**Authorization:** lecturer + strong token + browser binding. Must own the group.

**Request body (all fields optional):**

| Field | Type | Description |
| ----- | ---- | ----------- |
| `title` | string | New title (max 64 characters). |
| `content` | string | New CommonMark + GFM markdown source (max 5000 characters). HTML is not rendered. |
| `isPublished` | boolean | Toggle visibility. When set to `true`, backend auto-sets `publishedAt` to current timestamp. When set to `false`, `publishedAt` resets to `null`. |
| `auth` | string | Plaintext bearer (alternative to cookie). |

**Response example:**
```json
{ "status": 200, "updated": true }
```

---

### Delete post (lecturer)

**Endpoint:** `DELETE /api/groups/:id/post/:postId`

**Authorization:** lecturer + strong token + browser binding. Must own the group.

**Response example:**
```json
{ "status": 200, "deleted": true }
```

---

## Group enrollment (student)

Students enroll only through a validated invite code or a QR join token. Unrestricted **`POST /api/groups/:groupId/enroll`** was removed.

- Invite code: **`GET /api/groups/:groupId/invite?code=`** (validates the code and enrolls in one step).
- QR token: **`POST /api/join/:token`**.

---

## Group enrollment codes (lecturer)

CRUD for **`education.enrollment_codes`** — group-scoped invite codes (1–10 characters) with optional expiration and usage limits. Auto-generated codes are 6-character uppercase hex unless the lecturer supplies a custom `code`.

**Authorization:** **soft** auth (`maq_auth` cookie, `Authorization: Bearer` header, or body `auth`) plus **lecturer** role; caller must own the group.

| Endpoint | Method | Description |
| -------- | ------ | ----------- |
| `/api/groups/:groupId/enrollment-codes` | `GET` | List codes for the group (newest first). |
| `/api/groups/:groupId/enrollment-codes/:codeId` | `GET` | Single code by id. |
| `/api/groups/:groupId/enrollment-codes` | `POST` | Create code (`201`). Body: optional `code`, `expiresAt` (ISO-8601 or `null`), `maxUses`, `auth`. |
| `/api/groups/:groupId/enrollment-codes/:codeId` | `PATCH` | Update `expiresAt`, `maxUses`, `isActive`. Body includes optional `auth`. |
| `/api/groups/:groupId/enrollment-codes/:codeId` | `DELETE` | Delete code (`204`). Auth via `maq_auth` cookie or `Authorization: Bearer` header. |

**Code object fields:** `id`, `groupId`, `code`, `expiresAt`, `maxUses`, `useCount`, `isActive`, `createdAt`, `updatedAt`.

**Legacy compatibility (prefer enrollment-codes CRUD in new clients):**

| Endpoint | Method | Behaviour |
| -------- | ------ | --------- |
| `GET /api/groups/:groupId/access-code` | `GET` | Returns the latest active code for the group (`code`, `groupId`; empty `code` on error). |
| `POST /api/groups/generate-code` | `POST` | Creates a new code via **`POST …/enrollment-codes`** internally. Body: `groupId`, optional `auth`. |

---

## Group invite validation (student)

Validates an enrollment code and enrolls the student. Lookup is scoped to **`groupId`** in the path.

**Endpoint:** `GET /api/groups/:groupId/invite`

**Query parameters:**

| Parameter | Type | Rules | Description |
| --------- | ---- | ----- | ----------- |
| `code` | string | 1–10 characters | Enrollment code for this group. |
| `auth` | string (optional) | Plaintext bearer | Auth token (can also be passed via `maq_auth` cookie). |

**Response:** `200 OK` — `enrollmentId > 0` success; negative values: `-1` unauthorized, `-2` group not found, `-4` invalid/expired/exhausted/inactive code.

On success, increments `useCount` when the code has `maxUses` set (unless the student was already enrolled).

---

## QR join tokens

Fast enrollment into one group via an opaque token. This path does **not** use `education.enrollment_codes` or `GET /api/groups/:groupId/invite`. The SPA builds the link as `<origin>/join/<token>` from `window.location.origin` (example: `https://app.example.test/join/<token>`). Tokens are stored in **`education.group_join_tokens`**. `expiresAt: null` means the token **never expires** (it can still be revoked and still obeys `maxUses`). Logs record the token **id** only, never the token string. Teacher actions are not written to the backlog.

`groupId` in teacher URLs is the public id (internal id + 100000). Preview `group.id` and confirm `groupId` are public ids too.

**Teacher authorization:** signed-in group owner, organization administrator, or superadmin (`GroupAuthorizationService`). Another lecturer receives **403**.

**Student authorization:** any signed-in session. No session → **401** and no group fields. Anonymous callers learn nothing about the group.

| Endpoint | Method | Description |
| -------- | ------ | ----------- |
| `/api/groups/:groupId/join-tokens` | `POST` | Create a token (`201`). |
| `/api/groups/:groupId/join-tokens` | `GET` | List tokens for the group, newest first. |
| `/api/groups/:groupId/join-tokens/:tokenId` | `DELETE` | Revoke (`204`). Idempotent. **404** `{ "code": "not_found" }` when the id is not in that group. |
| `/api/join/:token` | `GET` | Preview for a signed-in user. |
| `/api/join/:token` | `POST` | Confirm enrollment. |

**Create body**

| Field | Rules |
| ----- | ----- |
| `ttlMinutes` | Omitted → **1440** (24 h). Integer **5…525600** → that many minutes (presets send 1440 and 4320). Explicit `null` → never expires. `0`, negatives, `> 525600`, non-integers, and strings → **400**. |
| `maxUses` | Omitted or `null` → unlimited. Positive integer otherwise. `0` and non-integers → **400**. |
| `label` | Optional string, at most 100 characters. |

**Create `201` body:** `id`, `token`, `expiresAt` (ISO-8601 or `null`), `neverExpires`, `maxUses`, `useCount`, `label`, `createdAt` (ISO-8601).

**409** when the group already has **20 active** tokens. Active means not revoked, not exhausted (`maxUses` is null or `useCount < maxUses`), and not expired (`expiresAt` is null or still in the future). Never-expiring tokens count toward the cap. Expired and revoked tokens do not.

**List item:** the create fields plus `status`: `active` | `expired` | `revoked` | `exhausted`. Priority: revoked, then expired (only when `expiresAt` is non-null and due; null is never `expired`), then exhausted, else `active`.

**Rate limits** (per client IP, 60-second window): create **20**, preview **30**, confirm **10**.

**Preview and confirm machine codes**

The `:token` path must match `^[A-Za-z0-9_-]{20,128}$`. Anything else is **404** `{ "code": "not_found" }` and is not queried.

| HTTP | `code` | When |
| ---- | ------ | ---- |
| 200 | `ready` | Preview of a usable token. Body also has `group` (`id`, `name`, `lecturerName`) and `expiresAt` (ISO-8601 or `null`). |
| 200 | `already_member` | Student is already enrolled. Same `group` and `expiresAt`. Confirm does **not** consume a use. |
| 200 | `enrolled` | Confirm succeeded. Body: `groupId` (public), `enrollmentId`. |
| 403 | `not_student` | Session is not a student in an organization. |
| 403 | `wrong_organization` | Student organization differs from the group teacher's. |
| 404 | `not_found` | Unknown token, malformed token, or the group is gone. |
| 410 | `expired` | `expiresAt` is set and due. |
| 410 | `revoked` | `revokedAt` is set (including a never-expiring token). |
| 410 | `exhausted` | `useCount` has reached `maxUses`. |

Confirm claims a use with one `UPDATE` (`revoked_at` null, `expires_at` null or in the future, `max_uses` null or `use_count` still below the cap, and no enrollment row for that student) and only then calls `GroupsEnrollmentService.enrollStudentById`. A negative enrollment id releases the use. Two parallel confirms by the same student produce one enrollment and at most one consumed use.

---

## Group student profile (student)

Retrieves student statistics (lives, currency, icons) scoped to a specific group enrollment.

**Endpoint:** `GET /api/groups/:groupId/student-profile`

**Headers:**

| Header | Description |
| ------ | ----------- |
| `X-Browser-ID` | Required UUID binding for session verification. |

**URL parameters:**

| Parameter | Type | Description |
| --------- | ---- | ----------- |
| `groupId` | integer | Public group ID (includes `GROUP_RESPONSE_GROUP_ID_OFFSET`). |

**Authorization:** **strong** token + browser binding. Caller must be enrolled in the specified group.

**Response:** `200 OK` with JSON body:

| Field | Type | Description |
| ----- | ---- | ----------- |
| `studentAccountId` | integer | Caller's student account ID. |
| `groupId` | integer | Public group ID requested. |
| `bio` | string \| null | Student's optional bio text for this group (`gamification.enrollments.bio`, max 500 chars). |
| `lives` | integer | Remaining lives in this group (`gamification.enrollments`). |
| `currency` | string | Currency balance in this group (`gamification.enrollments`). |
| `currencyIcon` | string | Group's currency icon (`education.groups`). |
| `livesIcon` | string | Group's life icon (`education.groups`). |
| `shopOpen` | boolean | Indicates whether the group's shop is currently open. |
| `earnedBadges` | array | Earned badges for the profile; each item includes `id`, `name`, `icon`, `rarity`, `tierId`, `tier` (`{ id, name, color, displayOrder } \| null`), `storyDescription`, `educationalDescription`, `rewardAmount`, and `isSecret` (boolean; details are shown because the student earned them). |

**Example**

```http
GET /api/groups/100137/student-profile HTTP/1.1
Host: 127.0.0.1:8080
X-Browser-ID: <BrowserUUID>
Cookie: maq_auth=<token>
```

```json
{
  "studentAccountId": 42,
  "groupId": 100137,
  "bio": "Pasjonat algorytmów i gier RPG.",
  "lives": 3,
  "currency": "100",
  "currencyIcon": "coin",
  "livesIcon": "heart",
  "shopOpen": true,
  "earnedBadges": [
    {
      "id": 2,
      "name": "Ukryty mistrz",
      "icon": "🦉",
      "rarity": "epic",
      "tierId": 4,
      "tier": { "id": 4, "name": "Epicka", "color": "#e486db", "displayOrder": 3 },
      "storyDescription": "Tajemnica odkryta.",
      "educationalDescription": "Za wykonanie zadania bonusowego.",
      "rewardAmount": 50,
      "isSecret": true
    }
  ],
  "completedActivities": [
    {
      "id": 10,
      "name": "Wejściówka 1",
      "stageId": 3,
      "stageName": "Moduł 1",
      "storyDescription": null,
      "educationalDescription": "Quiz",
      "currency": 5,
      "completedAt": "2026-09-06T09:00:00.000Z"
    }
  ]
}
```

`completedActivities[].stageId` / `stageName` come from `education.activities.stage_id` → `education.stages`. `stageName` is null only if the stage row is missing.

### Create, edit, or clear own student profile bio

**Endpoints:**
- `PUT /api/groups/:groupId/student-profile/bio` — creates or replaces the authenticated student's bio in this group.
- `PATCH /api/groups/:groupId/student-profile/bio` — updates (or clears via `null` / empty string) the authenticated student's bio in this group.

**Authorization:** Authenticated student enrolled in `:groupId` (`maq_session` / `maq_auth` cookie, `Authorization: Bearer`, or body `auth`). The target enrollment is always resolved from the caller's session — callers cannot edit another student's bio.

**Request body (JSON):**

| Field | Type | Rules | Description |
| ----- | ---- | ----- | ----------- |
| `bio` | string \| null | required (`undefined` rejected), trimmed, max 500 chars, no ASCII control chars (except `\n` and `\t`) | Bio text displayed on the student's group profile. Empty/whitespace-only strings and `null` clear the bio. |
| `auth` | string (optional) | — | Optional legacy soft auth token. |

**Response:** `200 OK` — `{ "bio": "Pasjonat algorytmów i gier RPG." }` (or `{ "bio": null }` when cleared).

**Errors:** `400 Bad Request` (invalid/missing `bio`, >500 chars, control chars), `401 Unauthorized` (missing/invalid session), `403 Forbidden` (not a student or not enrolled in `:groupId`), `404 Not Found` (group does not exist).

### Delete own student profile bio

**Endpoint:** `DELETE /api/groups/:groupId/student-profile/bio`

**Authorization:** Authenticated student enrolled in `:groupId` (same ownership checks as `PUT`/`PATCH`).

**Response:** `200 OK` — `{ "bio": null }` (idempotent when bio is already empty).

**Errors:** `401 Unauthorized`, `403 Forbidden`, `404 Not Found`.

---

## Backlog

Retrieve activity and event logs for a specific group.

### Get Student Backlog (Student)

**Endpoint:** `GET /api/groups/:groupId/backlog/me`

Retrieves the recent backlog history for the currently logged-in student in a given group.

**Query Parameters:**
| Parameter | Type | Description |
| --------- | ---- | ----------- |
| `auth` | string (optional) | Access token (can also be passed via `maq_auth` cookie). |
| `take` | integer (optional) | Number of items to retrieve (pagination limit, default 50). |
| `skip` | integer (optional) | Number of items to skip (pagination offset, default 0). |

**Headers:**
| Header | Description |
| ------ | ----------- |
| `X-Browser-ID` | Browser binding ID for the strong session. |

**Response:** `200 OK` with JSON array of backlog items.

Each item has the following fields:

| Field | Type | Description |
| ----- | ---- | ----------- |
| `id` | integer | Backlog entry primary key. |
| `type` | string | Event type (see table below). |
| `date` | string (ISO-8601) | Timestamp of the event. |
| `value` | string or null | Serialized JSON payload — fields depend on `type` (see below). |
| `accountId` | integer | Student account ID who triggered the event. |

**Backlog event types and their `value` payload fields:**

| `type` | Visible to | Payload fields |
| ------ | ---------- | -------------- |
| `SHOP_PURCHASE` | Lecturer | `message`, `itemId`, `itemName`, `price`, `isExtraLife`, `storyDescription`, `educationalDescription`, `studentNickname`, `studentName`, `studentSurname` |
| `ITEM_USED` | Lecturer | `message`, `itemId`, `itemName`, `basePrice`, `price`, `storyDescription`, `educationalDescription`, `studentNickname`, `studentName`, `studentSurname` |
| `SHOP_ITEM_ADDED` | Student | `message`, `itemId`, `itemName`, `basePrice`, `price`, `storyDescription`, `educationalDescription` |
| `LIVES_CHANGED` | Student | `message`, `delta`, `lives`, `studentNickname`, `studentName`, `studentSurname` |
| `CURRENCY_ADDED` | Student | `message`, `amount`, `studentNickname`, `studentName`, `studentSurname` |
| `RANK_UP` | Student | `message`, `rankId`, `rankName`, `studentNickname`, `studentName`, `studentSurname` |
| `INITIAL_RANK_ASSIGNED` | Student | `message`, `rankId`, `rankName`, `isInitialRank` |
| `STUDENT_INITIAL_RANK_ASSIGNED` | Lecturer | `message`, `accountId`, `rankId`, `rankName`, `isInitialRank`, `studentNickname`, `studentName`, `studentSurname` |
| `BADGE_EARNED` | Student | `message`, `badgeId`, `badgeName`, `rewardAmount`, optional `isSecret` (`true` for secret badges), `studentNickname`, `studentName`, `studentSurname` |
| `STUDENT_BADGE_GRANTED` | Lecturer | `message`, `badgeId`, `badgeName`, `rewardAmount` (omitted when 0), `studentNickname`, `studentName`, `studentSurname` |
| `STUDENT_BADGE_REVOKED` | Lecturer | `message`, `badgeId`, `badgeName`, `studentNickname`, `studentName`, `studentSurname` |
| `ACTIVITY_COMPLETED` | Student | `message`, `activityId`, `activityName`, `currency`, `studentNickname`, `studentName`, `studentSurname` |
| `STUDENT_JOINED` | Lecturer | `message`, `studentNickname`, `studentName`, `studentSurname` |
| `STAGE_ADDED` | Student | `message`, `stageName` |
| `BADGE_ADDED` | Student | `message`, `badgeId`, `badgeName` (omitted when `isSecret: true`, which sets `isSecret: true` instead) |
| `RANK_ADDED` | Student | `message`, `rankId`, `rankName` |
| `LIVES_SYSTEM_CHANGED` | Student | `message` |
| `SHOP_STATUS_CHANGED` | Student | `message` |
| `POST_ADDED` | Student | `message`, `postId`, `postTitle` |
| `STAGE_COMPLETED` | Student | `message`, `stageName` |
| `OTHER` | Both | `message` |

> **Note:** `storyDescription` and `educationalDescription` can be `null` when the item has no description set.

**Example response:**

```json
[
  {
    "id": 12,
    "type": "SHOP_PURCHASE",
    "date": "2026-06-08T10:00:00.000Z",
    "value": "{\"message\":\"Kupiono przedmiot ze sklepu: Mikstura zdrowia za kwotę 50.\",\"itemId\":7,\"itemName\":\"Mikstura zdrowia\",\"price\":50,\"isExtraLife\":false,\"storyDescription\":\"Magiczny eliksir przywracający siły.\",\"educationalDescription\":\"Nagradza aktywnego uczestnika.\",\"studentNickname\":\"Ania\",\"studentName\":\"Anna\",\"studentSurname\":\"Nowak\"}",
    "accountId": 42,
    "isRead": false,
    "studentNickname": "Ania",
    "studentName": "Anna",
    "studentSurname": "Nowak"
  }
]
```

### Get Group Backlog (Lecturer / Admin)

**Endpoint:** `GET /api/groups/:groupId/backlog`

Retrieves the recent backlog history of all members in a given group.
Requires `SUPER` role or ownership of the group (`teacherAccountId`).

**Query Parameters:**
| Parameter | Type | Description |
| --------- | ---- | ----------- |
| `auth` | string (optional) | Access token (can also be passed via `maq_auth` cookie). |
| `take` | integer (optional) | Number of items to retrieve (pagination limit, default 50). |
| `skip` | integer (optional) | Number of items to skip (pagination offset, default 0). |

**Headers:**
| Header | Description |
| ------ | ----------- |
| `X-Browser-ID` | Browser binding ID for the strong session. |

**Response:** `200 OK` with JSON array of backlog items (same structure as student backlog above, enriched for lecturers/admins with optional `studentNickname`, `studentName`, and `studentSurname` both as top-level fields and merged into JSON `value` payloads for both new and historical entries).

---

## Stages (lecturer)

Manage stages within groups. Each stage belongs to a group and contains activities.

**Endpoint:** `POST /api/stages`

**Headers:**

| Header | Description |
| ------ | ----------- |
| `X-Browser-ID` | Required for `post` (strong auth); optional for `modify`/`remove`/`retrieve` (soft auth). |

**Request body (JSON):**

| Field | Type | Description |
| ----- | ---- | ----------- |
| `auth` | string (optional) | Plaintext bearer token (can also be passed via `maq_auth` cookie). |
| `method` | string | One of: `post`, `modify`, `remove`, `retrieve`. |
| `stageId` | integer (optional) | Stage primary key (`education.stages.id`). Required for `modify`/`remove`. |
| `groupId` | integer (optional) | Public group ID (includes `GROUP_RESPONSE_GROUP_ID_OFFSET = 100000`). Required for `post`. |
| `name` | string (optional) | Stage name. Required for `post`. |
| `visibilityStatus` | integer (optional) | Controls visibility (0 = hidden, 1 = visible). Defaults to 0. |

**Authorization:**
- `post`: **strong** auth (token + browser binding) + lecturer role.
- `modify`/`remove`: **soft** auth (token only) + lecturer role.
- `retrieve`: **soft** auth (any authenticated user).

**Response:** `200 OK` with JSON body:

| Field | Type | Description |
| ----- | ---- | ----------- |
| `statusCode` | integer | `200` on success; `403` if not authorized; `400` if request JSON or field values are invalid. |
| `method` | string | Echoes the requested method (or `post` when `method` is missing/invalid). |
| `stage` | integer | For `post`/`modify`: stage DB id (positive); for `remove`: the removed id; for `retrieve`: count of stages returned. Error codes (negative): `-1` = creation failed, `-2` = not authorized, `-3` = not found, `-4` = invalid request. `remove` deletes the stage even when it has no activities; if activities (or activity completion rows) still exist, they are removed in the same transaction so PostgreSQL foreign keys do not block the delete. |
| `stages` | array (optional) | For `retrieve`: array of `{ id, groupId, name, visibilityStatus }` — `id` is DB id; `groupId` is public (with offset). |

All responses use this flat JSON shape only (no Nest `message` / `error` fields).

**Examples**

Invalid request (bad `stageId` type):
```http
POST /api/stages HTTP/1.1
Content-Type: application/json

{"method":"modify","stageId":-1}
```

```json
{ "statusCode": 400, "method": "modify", "stage": -4 }
```

Create a stage:
```http
POST /api/stages HTTP/1.1
Content-Type: application/json
X-Browser-ID: <BrowserUUID>

{"auth":"<token>","method":"post","groupId":100001,"name":"Week 1"}
```

```json
{ "statusCode": 200, "method": "post", "stage": 1 }
```

Retrieve stages for a group:
```http
POST /api/stages HTTP/1.1
Content-Type: application/json

{"auth":"<token>","method":"retrieve","groupId":100001}
```

```json
{
  "statusCode": 200,
  "method": "retrieve",
  "stage": 2,
  "stages": [
    { "id": 1, "groupId": 100001, "name": "Week 1" },
    { "id": 2, "groupId": 100001, "name": "Week 2" }
  ]
}
```

Remove a stage (also deletes its activities and `analytics.activity_backlog` rows for those activities):
```http
POST /api/stages HTTP/1.1
Content-Type: application/json

{"auth":"<token>","method":"remove","stageId":1}
```

```json
{ "statusCode": 200, "method": "remove", "stage": 1 }
```

---

## Activities (lecturer)

Manage activities within stages. Each activity belongs to a stage and has currency rewards.

**Endpoint:** `POST /api/activities`

**Headers:**

| Header | Description |
| ------ | ----------- |
| `X-Browser-ID` | Required for `post` (strong auth); optional for `modify`/`remove`/`retrieve` (soft auth). |

**Request body (JSON):**

| Field | Type | Description |
| ----- | ---- | ----------- |
| `auth` | string (optional) | Plaintext bearer token (can also be passed via `maq_auth` cookie). |
| `method` | string | One of: `post`, `modify`, `remove`, `retrieve`. |
| `activityId` | integer (optional) | Activity primary key (`education.activities.id`). Required for `modify`/`remove`. |
| `stageId` | integer (optional) | Stage primary key (`education.stages.id`). Required for `post`. |
| `name` | string (optional) | Activity name. Required for `post`. |
| `currency` | integer (optional) | Currency reward (≥ 0). Required for `post`. |
| `educationalDescription` | string (optional) | Educational description text. |
| `storyDescription` | string (optional) | Story/narrative description text. |

**Authorization:**
- `post`: **strong** auth (token + browser binding) + lecturer role.
- `modify`/`remove`: **soft** auth (token only) + lecturer role.
- `retrieve`: **soft** auth (any authenticated user).

**Response:** `200 OK` with JSON body:

| Field | Type | Description |
| ----- | ---- | ----------- |
| `statusCode` | integer | `200` on success; `403` if not authorized; `400` if request JSON or field values are invalid. |
| `method` | string | Echoes the requested method (or `post` when `method` is missing/invalid). |
| `activity` | integer | For `post`/`modify`: activity DB id (positive); for `remove`: the removed id; for `retrieve`: count of activities returned. Error codes (negative): `-1` = creation failed, `-2` = not authorized, `-3` = not found, `-4` = stage not found, `-5` = invalid request. |
| `activities` | array (optional) | For `retrieve`: array of `{ id, stageId, name, currency, completionCount, educationalDescription, storyDescription, isVisible, completedAt, isCompleted }`. `completionCount` is the number of distinct accounts with a backlog row. `completedAt` is the signed-in user's latest dated completion (`analytics.activity_backlog.date`) as ISO-8601, or `null` when that user has no dated row. An empty or invalid date is ignored. `isCompleted` is `true` only when `completedAt` is present. |

All responses use this flat JSON shape only (no Nest `message` / `error` fields).

**Examples**

Invalid request (bad `stageId` type):
```http
POST /api/activities HTTP/1.1
Content-Type: application/json

{"method":"post","stageId":"abc"}
```

```json
{ "statusCode": 400, "method": "post", "activity": -5 }
```

Create an activity:
```http
POST /api/activities HTTP/1.1
Content-Type: application/json
X-Browser-ID: <BrowserUUID>

{"auth":"<token>","method":"post","stageId":1,"name":"Quiz 1","currency":100,"educationalDescription":"Test your knowledge","storyDescription":"The hero faces a challenge"}
```

```json
{ "statusCode": 200, "method": "post", "activity": 1 }
```

Retrieve activities for a stage:
```http
POST /api/activities HTTP/1.1
Content-Type: application/json

{"auth":"<token>","method":"retrieve","stageId":1}
```

```json
{
  "statusCode": 200,
  "method": "retrieve",
  "activity": 2,
  "activities": [
    { "id": 1, "stageId": 1, "name": "Quiz 1", "currency": 100, "completionCount": 3, "educationalDescription": "Test your knowledge", "storyDescription": "The hero faces a challenge", "isVisible": true, "completedAt": "2026-11-05T14:30:00.000Z", "isCompleted": true },
    { "id": 2, "stageId": 1, "name": "Assignment 1", "currency": 50, "completionCount": 0, "educationalDescription": "Practice problems", "storyDescription": "Training montage", "isVisible": true, "completedAt": null, "isCompleted": false }
  ]
}
```

---

## Badges (lecturer)

Creates a badge definition in `gamification.badges` for a course group.

> **Breaking change (migration `ShopDiscountsImprovements0000000000017`):** badge shop discounts use `globalDiscountType` and `globalDiscountValue` instead of legacy `discount` / `storeDiscount` fields (same mapping rules as ranks).

**Endpoint:** `POST /api/groups/:groupId/badges`

**Auth:** **Soft** token resolution — `maq_auth` cookie **or** body `auth`; **`X-Browser-ID` is not required**. Caller must have the **lecturer** role.

**Path parameter:**

| Field | Type | Description |
| ----- | ---- | ----------- |
| `groupId` | integer | Public group id (includes **`GROUP_RESPONSE_GROUP_ID_OFFSET`**). |

**Request body (JSON):**

| Field | Type | Rules | Description |
| ----- | ---- | ----- | ----------- |
| `auth` | string (optional) | — | Opaque bearer when not using cookie. |
| `name` | string | required | Badge name. |
| `icon` | string | required | Icon (emoji or id). |
| `educationalDescription` | string (optional) | — | Didactic/educational text. |
| `storyDescription` | string (optional) | — | Narrative text. |
| `rewardAmount` | integer (optional) | ≥ 0 | Reward points (default `0`). |
| `tierId` | integer (optional) | ≥ 1 | Target per-group badge tier id (`gamification.badge_tiers.id`). Must belong to `:groupId`. When omitted, resolved from `rarity` (falling back to the group's first tier). |
| `rarity` | string (optional) | `common` \| `uncommon` \| `rare` \| `epic` | Legacy rarity key kept for backward compatibility (default `common`). Synchronized automatically when `tierId` references a default-seeded tier. |
| `globalDiscountType` | string (optional) | `percent` \| `fixed` | Default shop discount type for this badge. |
| `globalDiscountValue` | integer (optional) | ≥ 0; ≤ 100 when type is `percent` | Default shop discount amount. |
| `isSecret` | boolean (optional) | — | Secret badge flag (default `false`). Students see that the badge exists along with its `rarity`, `tierId`, and `tier` (`{ id, name, color, displayOrder }`), while `name`, `icon`, `educationalDescription`, `storyDescription`, `rewardAmount`, `globalDiscountType`, and `globalDiscountValue` stay `null` (`isRevealed: false`) until they earn it. Student `BADGE_ADDED` notifications omit `badgeName` when `true`. |
| `isPublished` | boolean (optional) | — | Visibility toggle (default `false`). When `false`, students cannot see the badge and no `BADGE_ADDED` notification is sent until published. Setting `true` auto-sets `publishedAt` and notifies enrolled students. |

**Response:** `201 Created` — persisted badge entity (camelCase fields, including `tierId`, `tier`, `isPublished`, `publishedAt`, and `isSecret`).

**Errors:** `400 Bad Request` when `tierId` is invalid or does not belong to `:groupId`; `403 Forbidden` when token is missing/invalid or caller is not a lecturer; `404 Not Found` when the group does not exist.

**Example**

```http
POST /api/groups/100001/badges HTTP/1.1
Host: 127.0.0.1:8080
Content-Type: application/json
Cookie: maq_auth=…

{
  "name": "Odznaka Pierwszych Kroków",
  "icon": "🏅",
  "educationalDescription": "Przyznawana za ukończenie pierwszego etapu kursu.",
  "storyDescription": "Bohater stawia pierwsze kroki w Akademii Magii...",
  "rewardAmount": 50,
  "isSecret": false,
  "isPublished": true
}
```

**Endpoint:** `GET /api/groups/:groupId/badges`

Lists badges for a course group (includes `tierId`, `tier`, `isSecret`, and `isRevealed` on every item).
- **Group owner / admin / superadmin:** sees all badges (published and unpublished) with full details and `isRevealed: true`.
- **Enrolled students:** see published badges only (`isPublished: true`). For a secret badge (`isSecret: true`) that the caller has **not** earned in this group, `isRevealed` is `false`, `rarity`, `tierId`, and `tier` stay visible (to indicate the badge tier name and colour), and `name`, `icon`, `educationalDescription`, `storyDescription`, `rewardAmount`, `globalDiscountType`, and `globalDiscountValue` are returned as `null`. Once the caller earns the badge, `isRevealed` becomes `true` and full details are returned.
- **Errors:** `401 Unauthorized` when session is missing/invalid; `403 Forbidden` when caller is neither group owner nor enrolled in the group; `404 Not Found` when the group does not exist.

**Endpoint:** `PATCH /api/groups/:groupId/badges/:badgeId`

Updates a badge definition (`name`, `icon`, `educationalDescription`, `storyDescription`, `rewardAmount`, `tierId`, `rarity`, `isPublished`, `isSecret`, `globalDiscountType`, `globalDiscountValue`). Lecturer/owner only. Transitioning `isPublished` from `false` to `true` auto-sets `publishedAt` and emits `BADGE_ADDED` to enrolled students (omitting `badgeName` when `isSecret: true`).

**Endpoint:** `DELETE /api/groups/:groupId/badges/:badgeId`

Removes the badge, revokes it from all students (currency only — `totalEarned` unchanged), and returns `{ "deleted": true, "revokedFromStudents": N }`.

**Endpoint:** `GET /api/groups/:groupId/students/:accountId/badges`

Returns `{ "badges": [...] }` ordered by `id ASC`. Each item contains `id`, `name`, `icon`, `rarity`, `tierId`, `tier`, `educationalDescription`, `storyDescription`, `rewardAmount`, `isSecret`, `isRevealed`, and `isEarned`.
- **Group owner / admin / superadmin:** sees all badges (published and unpublished) with full details (`isRevealed: true`).
- **Enrolled students:** see published badges only (`isPublished: true`). Secret badge masking is evaluated against the **viewer**: details are returned only if **the viewer** earned that badge (when inspecting a teammate who earned a secret badge the viewer lacks, `isEarned` is `true`, `isSecret` is `true`, `isRevealed` is `false`, `rarity`, `tierId`, and `tier` stay visible, and `name`, `icon`, `educationalDescription`, `storyDescription`, `rewardAmount` are `null`).
- **Errors:** `401 Unauthorized` when session is missing/invalid; `403 Forbidden` when caller is neither group owner nor enrolled in the group; `404 Not Found` when the target student is not enrolled.

**Endpoint:** `POST /api/groups/:groupId/students/:accountId/badges/:badgeId/toggle`

Grant: `currency` and `totalEarned` increase by `rewardAmount`, and a `BADGE_EARNED` notification is logged for that student (revealing the badge name and setting `isSecret: true` for secret badges). Revoke: `currency` decreases (min 0); **`totalEarned` unchanged**. Response: `{ "isEarned": boolean }`.

---

## Badge Tiers (per-group rarities)

Manages customizable badge tiers (`gamification.badge_tiers`) scoped to a course group. Every group is automatically seeded with four default tiers (`Zwykła` `#00eeff`, `Niezwykła` `#ddff00`, `Rzadka` `#ff9142`, `Epicka` `#e486db`) that lecturers can freely rename, recolor, reorder, or delete (while keeping at least one tier per group).

### List badge tiers

**Endpoint:** `GET /api/groups/:groupId/badge-tiers`

**Auth:** Authenticated group owner / administrator / superadmin **or** student enrolled in the group (`maq_session` / `maq_auth` cookie).

**Response:** `200 OK` — array ordered by `displayOrder ASC, id ASC`. Each item contains `id`, `groupId`, `name`, `color` (`#rrggbb`), `displayOrder`, `defaultKey` (`common` \| `uncommon` \| `rare` \| `epic` \| `null`), and `badgeCount` (total badges for owners; published badges only for enrolled students).

**Errors:** `401 Unauthorized`, `403 Forbidden`, `404 Not Found`.

### Create badge tier

**Endpoint:** `POST /api/groups/:groupId/badge-tiers`

**Auth:** Group owner / administrator / superadmin.

**Request body (JSON):**

| Field | Type | Rules | Description |
| ----- | ---- | ----- | ----------- |
| `name` | string | required, trimmed, 1–100 chars | Unique tier name within the group (case-insensitive). |
| `color` | string | required, `#RRGGBB` | 6-digit hexadecimal color (normalized to lowercase). |
| `displayOrder` | integer (optional) | `0`–`10000` | Display position; defaults to `max(displayOrder) + 1`. |
| `auth` | string (optional) | — | Optional legacy soft auth token. |

**Response:** `201 Created` — persisted badge tier entity.

**Errors:** `400 Bad Request` (invalid input or max 50 tiers per group reached), `401 Unauthorized`, `403 Forbidden`, `404 Not Found`, `409 Conflict` (duplicate tier name in group).

### Reorder badge tiers

**Endpoint:** `PATCH /api/groups/:groupId/badge-tiers/reorder`

**Auth:** Group owner / administrator / superadmin.

**Request body (JSON):** `{ "items": [{ "id": 4, "displayOrder": 0 }, { "id": 1, "displayOrder": 1 }] }` (1–50 unique tier ids belonging to `:groupId`).

**Response:** `200 OK` — updated group badge tiers ordered by `displayOrder ASC, id ASC`.

**Errors:** `400 Bad Request` (empty payload or duplicate ids), `401 Unauthorized`, `403 Forbidden`, `404 Not Found`.

### Update badge tier

**Endpoint:** `PATCH /api/groups/:groupId/badge-tiers/:tierId`

**Auth:** Group owner / administrator / superadmin.

**Request body (JSON):** Optional `name`, `color` (`#RRGGBB`), `displayOrder` (`0`–`10000`), and `auth`. Explicit `null` values are rejected. Works identically for both default-seeded and custom tiers.

**Response:** `200 OK` — updated badge tier entity.

**Errors:** `400 Bad Request`, `401 Unauthorized`, `403 Forbidden`, `404 Not Found`, `409 Conflict` (duplicate name).

### Delete badge tier

**Endpoint:** `DELETE /api/groups/:groupId/badge-tiers/:tierId`

**Auth:** Group owner / administrator / superadmin.

**Optional reassignment:** Pass `replacementTierId` either as query param (`?replacementTierId=2`) or in the JSON body (`{ "replacementTierId": 2 }`). When badges reference the deleted tier, they are atomically reassigned to `replacementTierId` in a single transaction before deletion; if badges reference the tier and no `replacementTierId` is provided, the endpoint returns `409 Conflict`. Deleting the last remaining tier in a group is always rejected with `409 Conflict`.

**Response:** `200 OK` — `{ "deleted": true, "id": 2, "reassignedBadgesCount": 3 }`.

**Errors:** `400 Bad Request` (invalid `replacementTierId` or `replacementTierId === tierId`), `401 Unauthorized`, `403 Forbidden`, `404 Not Found`, `409 Conflict` (last tier or tier in use without `replacementTierId`).

---

## Student Management (lecturer)

Manages participants enrolled in a course group. Requires **lecturer** role.

### Get Group Students
**Endpoint:** `GET /api/groups/:groupId/students`

Retrieves a list of all enrolled students with their profile data, currency, total earned, auto-rank status, and remaining lives.

**Response example:**
```json
[
  {
    "enrollmentId": 1,
    "accountId": 20,
    "name": "Jan",
    "surname": "Kowalski",
    "nickname": "Czarodziej",
    "email": "jan@example.com",
    "avatarId": 1,
    "avatarUrl": null,
    "bio": "Pasjonat algorytmów i gier RPG.",
    "rankId": 5,
    "currency": 100,
    "totalEarned": 500,
    "autoRankEnabled": true,
    "lives": 3
  }
]
```

### Increment Student Lives
**Endpoint:** `POST /api/groups/:groupId/students/:accountId/lives/increment`

Increases the remaining lives of the specified student by 1 and records a backlog event (`LIVES_CHANGED`).

**Response example:**
```json
{ "lives": 4 }
```

### Decrement Student Lives
**Endpoint:** `POST /api/groups/:groupId/students/:accountId/lives/decrement`

Decreases the remaining lives of the specified student by 1 (minimum 0) and records a backlog event (`LIVES_CHANGED`).

**Response example:**
```json
{ "lives": 2 }
```

---

## Shop item categories (lecturer)

Group-scoped categories for shop catalog items (`gamification.item_categories`). Items reference a category via `gamification.items.category_id` (nullable). Item images use `gamification.items.image_ref` — a drive UUID from `POST /api/drive`, served at `GET /api/drive/:driveRef` (same as group `imageRef` / `bannerId`).

**Endpoint:** `GET /api/groups/:groupId/item-categories`

**Auth:** **Soft** token resolution — `maq_auth` cookie **or** `Authorization: Bearer` header; **`X-Browser-ID` is not required**. Caller must be the **group owner (lecturer)** or an **enrolled student** in that group.

**Response:** `200 OK` — array of categories ordered by `displayOrder`, then `name` (camelCase fields).

**Endpoint:** `POST /api/groups/:groupId/item-categories`

**Auth:** Soft token + **lecturer** role; caller must **own** the group (`education.groups.teacher_account_id`).

**Request body (JSON):**

| Field | Type | Rules | Description |
| ----- | ---- | ----- | ----------- |
| `auth` | string (optional) | — | Opaque bearer when not using cookie. |
| `name` | string | required | Category name (unique per group). |
| `description` | string (optional) | — | Optional description. |
| `color` | string (optional) | max 32 chars | Hex or CSS color shown in shop UI (e.g. `#42f37d`). |
| `displayOrder` | integer (optional) | — | Sort order in shop UI. |

**Response:** `201 Created` — persisted category entity.

**Errors:** `403 Forbidden` (not owner / not enrolled); `404 Not Found` (group); `409 Conflict` (duplicate name in group).

**Endpoint:** `PATCH /api/groups/:groupId/item-categories/:categoryId`

**Auth:** Soft token + **lecturer** who **owns** the group.

**Request body:** optional `auth`, `name`, `description`, `color`, `displayOrder`.

**Response:** `200 OK` — updated category.

**Endpoint:** `DELETE /api/groups/:groupId/item-categories/:categoryId`

**Auth:** Soft token + **lecturer** who **owns** the group.

Deletes the category. Items in the category get `category_id = NULL`. Response: `{ "deleted": true }`.

---

## Ranks (lecturer)

Creates a rank definition in `gamification.ranks` for a course group.

> **Breaking change (migration `ShopDiscountsImprovements0000000000017`):** request/response fields `discount` and `storeDiscount` were replaced by `globalDiscountType` (`percent` \| `fixed`) and `globalDiscountValue`. Legacy request fields are still accepted and mapped server-side: `discount: 10` → `globalDiscountType: "percent"`, `globalDiscountValue: 10`; `storeDiscount: 5` → `globalDiscountType: "fixed"`, `globalDiscountValue: 5`.

**Endpoint:** `POST /api/groups/:groupId/ranks`

**Auth:** **Soft** token resolution — `maq_auth` cookie **or** body `auth`; **`X-Browser-ID` is not required**. Caller must have the **lecturer** role.

**Path parameter:**

| Field | Type | Description |
| ----- | ---- | ----------- |
| `groupId` | integer | Public group id (includes **`GROUP_RESPONSE_GROUP_ID_OFFSET`**). |

**Request body (JSON):**

| Field | Type | Rules | Description |
| ----- | ---- | ----- | ----------- |
| `auth` | string (optional) | — | Opaque bearer when not using cookie. |
| `name` | string | required | Rank name. |
| `icon` | string | required | Icon (emoji or id). |
| `requiredPoints` | integer | required, ≥ 0 | Points threshold. |
| `storyDescription` | string (optional) | — | Narrative text. |
| `educationalDescription` | string (optional) | — | Didactic/educational text. |
| `globalDiscountType` | string (optional) | `percent` \| `fixed` | Default shop discount type for this rank. |
| `globalDiscountValue` | integer (optional) | ≥ 0; ≤ 100 when type is `percent` | Default shop discount amount (percent points or fixed currency). |
| `uniqueStoreItems` | string[] (optional) | — | Item ids (as strings) unlocked only when the student reaches this rank. |
| `discount` | number (optional, deprecated) | 0-100 | Accepted for backward compatibility; mapped to `globalDiscountType=percent`. |
| `storeDiscount` | integer (optional, deprecated) | ≥ 0 | Accepted for backward compatibility; mapped to `globalDiscountType=fixed`. |

**Response:** `201 Created` — persisted rank entity (camelCase fields).

**Errors:** `403 Forbidden` when token is missing/invalid or caller is not a lecturer; `404 Not Found` when the group does not exist.

**Example**

```http
POST /api/groups/100001/ranks HTTP/1.1
Host: 127.0.0.1:8080
Content-Type: application/json
Cookie: maq_auth=…

{
  "name": "Adept",
  "icon": "⭐",
  "requiredPoints": 100,
  "storyDescription": "Adept to ktoś, kto opanował podstawy magii arkanowej.",
  "educationalDescription": "Opanowanie podstawowych zagadnień z pierwszego modułu kursu.",
  "globalDiscountType": "fixed",
  "globalDiscountValue": 5,
  "uniqueStoreItems": ["42", "43"]
}
```

**Endpoint:** `DELETE /api/groups/:groupId/ranks/:rankId`

Deletes the rank. Students who had this rank get `rank_id = NULL` (“Brak”) before removal. Response: `{ "deleted": true }`.

---

## Reports

Five group reports, each on its existing URL. No new paths. `format` is `csv`, `json`, `xml`, or `pdf`. `lang` is `pl` (default) or `en`. File names, XML, PDF layout, and filter rules: [docs/reports.md](./reports.md).

**Auth:** soft token (`maq_auth` cookie or `Authorization: Bearer`; `X-Browser-ID` is not required). Every report allows the group's lecturer, an organization administrator, or super. A missing group is `404`.

| Report | Path | Default | Extra query |
| --- | --- | --- | --- |
| Completions | `GET /api/groups/:groupId/reports/group` | `csv` | — |
| Stage | `GET /api/groups/:groupId/reports/stage/:stageId` | `csv` | — |
| Participant | `GET /api/groups/:groupId/reports/student/:accountId` | `csv` | — |
| Gamification | `GET /api/groups/:groupId/reports/gamification` | `json` | PDF only: `rankId`, `stageId`, `onlyIncomplete`, `q` |
| Shop | `GET /api/groups/:groupId/reports/shop` | `json` | `detail=0` (default) or `detail=1` |

`download=1` makes JSON a pretty-printed (2 spaces) attachment. CSV, XML, and PDF are always attachments. `download=0` or any other `download` value is `400`, as is an unknown `format`, `lang`, or `detail`.

**File name:** `<raport|report>-<type>-<group-slug>-<YYYY-MM-DD>.<ext>`. The date is `generatedAt` in `Europe/Warsaw`. Examples: `raport-grupa-efef-2026-12-14.pdf`, `report-shop-efef-2026-12-14.xml`, `raport-etap-wprowadzenie-efef-2026-12-14.csv`.

**Headers on every report response:** `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, and the content type below. Attachments also send `Content-Disposition: attachment; filename="<ascii>"; filename*=UTF-8''<RFC 8187>`. CORS exposes `Content-Disposition`.

| Format | Content-Type |
| --- | --- |
| csv | `text/csv; charset=utf-8` (gamification: `application/zip`) |
| json | `application/json; charset=utf-8` |
| xml | `application/xml; charset=utf-8` |
| pdf | `application/pdf` |

CSV stays `;`, UTF-8 BOM, CRLF, and a formula guard. Completions, stage, participant, shop, and the gamification CSV ZIP localize file names and column headers by `lang`. Identity columns are `Imię;Nazwisko;Pseudonim` / `First name;Last name;Nickname`.

**Errors:** `400` invalid `format` / `lang` / `detail` / `download`, or (gamification PDF only) an unknown rank id, unknown stage id, or `onlyIncomplete` other than `0` or `1`. `403` not allowed. `404` group, stage, or participant missing. `413` a PDF of more than 2000 students. CSV, JSON, and XML ignore the PDF filter query parameters.

### Completions, stage, and participant

Same JSON model (`schemaVersion` is `1` only on these three). `group.id` is the public group id. A participant report has one student and a `summary` object (rank, balance, earned, activity counts, badges, item counts) shared by JSON, XML, CSV, and PDF. Completions and stage reports omit `summary`. Group and stage CSV matrices start with `Imię;Nazwisko;Pseudonim` / `First name;Last name;Nickname`, then `<stage> > <activity>`. The participant CSV prepends a labeled summary, then `Imię;Nazwisko;Pseudonim;Etap;Aktywność;Zaliczone` / `First name;Last name;Nickname;Stage;Activity;Completed`. JSON and XML keys are unchanged.

```json
{
  "schemaVersion": 1,
  "generatedAt": "2026-12-14T10:00:00.000Z",
  "group": { "id": 100007, "name": "Quest Group" },
  "scope": { "type": "completions" },
  "activities": [{ "id": 10, "stageId": 2, "stageName": "Quest", "name": "Walk" }],
  "students": [{
    "accountId": 11,
    "name": "Jan",
    "surname": "Kowalski",
    "nickname": "",
    "completed": 1,
    "total": 1,
    "activities": [{ "activityId": 10, "status": "completed" }]
  }]
}
```

Stage scope: `{ "type": "stage", "stage": { "id": 2, "name": "Quest" } }`. Participant scope: `{ "type": "participant", "participant": { "accountId": 11, "name": "Jan", "surname": "Kowalski", "nickname": "" } }`. Participant `summary`:

```json
{
  "rank": { "id": 3, "name": "Adventurer" },
  "balance": 20,
  "earned": 40,
  "activities": { "completed": 1, "total": 1, "percent": 100 },
  "badges": [{ "id": 9, "name": "Secret Star", "isSecret": true }],
  "items": { "owned": 2, "purchased": 1, "used": 0 }
}
```

`rank` is `null` when the student has no rank. Activity counts match the completion list in the same report.

### Group gamification report
**Endpoint:** `GET /api/groups/:groupId/reports/gamification`

**Query:** `format=json` (default), `csv`, `xml`, or `pdf`. PDF filters (`rankId`, `stageId`, `onlyIncomplete=1`, `q`) match the report page and are ignored by the other formats. `rankId=none` means participants with no rank. An unknown rank or stage id is `400`.

JSON `group.id` is the **public** group id. Each student's `accountId` is the **internal** account id (not the public group id). `activities[]` is the column dictionary, including hidden activities (`isVisible: false`). Each student has `activities.items[]` keyed by `activityId` with `status` `completed` or `not_completed`, `completedAt`, and `reward`. There is no score column. `livesLost` is the sum of negative `LIVES_CHANGED` deltas. Secret badges are returned **unmasked** for the teacher. A student without a `student_stats` row is included with zero currency/earned and the group's starting lives. `items.owned` is current inventory. `items.purchased` and `items.usedHistory` come from `SHOP_PURCHASE` and `ITEM_USED` backlog events. An extra-life purchase is listed under purchased and has owned quantity 0. Malformed backlog JSON is skipped or treated as empty fields, never 500.

```json
{
  "generatedAt": "2026-12-10T18:00:00.000Z",
  "group": { "id": 100007, "name": "Quest Group", "currency": "XP", "currencyEmoji": "star", "livesEnabled": true, "livesLabel": "Hearts" },
  "activities": [{ "id": 1, "stageId": 1, "stageName": "Quest", "name": "Walk", "reward": 5, "isVisible": true }],
  "students": [{
    "accountId": 11,
    "name": "Jan",
    "surname": "Kowalski",
    "nickname": "J",
    "email": "jan@example.test",
    "rank": { "id": 3, "name": "Adventurer", "requiredPoints": 10 },
    "autoRank": true,
    "currency": 20,
    "totalEarned": 40,
    "lives": 2,
    "livesLost": 1,
    "activities": { "completed": 1, "total": 1, "items": [{ "activityId": 1, "status": "completed", "completedAt": "2026-12-01T10:00:00.000Z", "reward": 5 }] },
    "badges": [{ "id": 9, "name": "Secret Star", "rarity": "rare", "isSecret": true }],
    "items": {
      "owned": [{ "itemId": 4, "name": "Potion", "quantity": 2 }],
      "purchased": [{ "itemId": 4, "name": "Potion", "price": 12, "at": "2026-12-02T10:00:00.000Z" }],
      "usedHistory": [{ "itemId": 4, "name": "Potion", "at": "2026-12-03T10:00:00.000Z" }],
      "purchasedCount": 1,
      "usedCount": 1
    }
  }]
}
```

`format=csv` is one ZIP (`raport-grupa-…zip` / `report-group-…zip`) with four CSVs: participants (wide table merged with the previous summary columns), completions matrix, shop items, and statistics (`Sekcja;Wskaźnik;Wartość`). Inline JSON is unchanged. `download=1` JSON and XML add `shop` (with the purchase log) and `statistics` (group statistics without `cacheTtlSeconds`). Participant percent is `activities.completed / activities.total`. Shop JSON/XML purchase-log keys stay `at`, `accountId`, `student`, `itemId`, `itemName`, `price`.

### Group shop report
**Endpoint:** `GET /api/groups/:groupId/reports/shop`

**Query:** `format=json` (default), `csv`, `xml`, or `pdf`, and `detail=0|1` (default `0`). `detail=1` adds `purchases[]` (`at`, `accountId`, `student`, `itemId`, `itemName`, `price`) to JSON, XML, and PDF. For CSV, `detail=1` downloads that log instead of the item table (`Kiedy;Imię;Nazwisko;Pseudonim;Przedmiot;Cena` / `At;First name;Last name;Nickname;Item;Price`). The item CSV has no internal item id and no revenue column.

Each item has `itemId`, `name`, `categories`, `isExtraLife`, `isPublished`, `listed`, `basePrice`, `minPrice`, `stockQuantity` (`null` means unlimited), `perStudentLimit`, `purchasedCount`, `usedCount`, `ownedNow`, `revenue`, `buyers`, `lastPurchaseAt`. A backlog item whose catalog row was deleted is kept with `listed: false`. `totals` has `purchases`, `uses`, `revenue`, `distinctBuyers`, `itemsListed`, `itemsNeverBought`. `group.id` is the public group id. Purchase-log `accountId` is the internal student account id.

```json
{
  "generatedAt": "2026-12-10T18:00:00.000Z",
  "group": { "id": 100007, "name": "Quest Group", "shopOpen": true },
  "items": [{
    "itemId": 4,
    "name": "Potion",
    "categories": ["Boosts"],
    "isExtraLife": false,
    "isPublished": true,
    "listed": true,
    "basePrice": 10,
    "minPrice": 2,
    "stockQuantity": 5,
    "perStudentLimit": 1,
    "purchasedCount": 1,
    "usedCount": 1,
    "ownedNow": 2,
    "revenue": 12,
    "buyers": 1,
    "lastPurchaseAt": "2026-12-02T10:00:00.000Z"
  }],
  "totals": { "purchases": 1, "uses": 1, "revenue": 12, "distinctBuyers": 1, "itemsListed": 1, "itemsNeverBought": 0 },
  "purchases": [{ "at": "2026-12-02T10:00:00.000Z", "accountId": 11, "student": "Kowalski Jan", "itemId": 4, "itemName": "Potion", "price": 12 }]
}
```

Item-table CSV (`detail=0`): `ItemId;Name;Categories;IsExtraLife;IsPublished;Listed;BasePrice;MinPrice;StockQuantity;PerStudentLimit;PurchasedCount;UsedCount;OwnedNow;Revenue;Buyers;LastPurchaseAt`. Purchase-log CSV (`detail=1`): `At;AccountId;Student;ItemId;ItemName;Price`. Both use `;`, UTF-8 BOM, and formula-injection guards.

---

## Drive (file storage)

### Serve stored object (public)

**Endpoint:** `GET /api/drive/:driveRef`

**Path parameter:**

| Field | Type | Description |
| ----- | ---- | ----------- |
| `driveRef` | string (UUID v4) | Object identifier returned by `POST /api/drive`. |

**Query parameters (optional):**

| Parameter | Type | Default | Description |
| --------- | ---- | ------- | ----------- |
| `organizationId` | integer | `DRIVE_DEFAULT_ORGANIZATION_ID` | Organization storage segment. |

**Authorization:** None required — banner images are publicly accessible (UUID acts as an opaque token).

**Response:** `200 OK`

| Header | Value |
| ------ | ----- |
| `Content-Type` | Detected from file magic bytes: `image/png`, `image/jpeg`, `image/gif`, `image/webp`, or `application/octet-stream`. |
| `Content-Length` | File size in bytes. |
| `Cache-Control` | `public, max-age=86400` |

Body: raw image bytes.

Browsers may keep a deleted object for up to a day because of that cache header. Entry images are public in the same way as banners: the UUID is the secret, and image requests do not send a session cookie. See [storage.md](./storage.md).

**Errors:**

| Situation | HTTP | Description |
| --------- | ---: | ----------- |
| Invalid UUID format | `400` | `driveRef` does not match RFC 4122 UUID pattern. |
| File not found on disk | `404` | No object stored for this UUID and organization. |

**Example**

```http
GET /api/drive/550e8400-e29b-41d4-a716-446655440000 HTTP/1.1
Host: 127.0.0.1:8080
```

Response: `200 OK` with `Content-Type: image/png` and raw PNG bytes.

### Upload / remove object (lecturer)

**Endpoint:** `POST /api/drive`

**Headers:**

| Header | Description |
| ------ | ----------- |
| `X-Browser-ID` | Same browser binding as for `/api/groups/new`. |

**Request:** `Content-Type: multipart/form-data`

| Field | Type | Rules |
| ----- | ---- | ----- |
| `json` | string | Stringified JSON (see below). |
| `banner` | file | Required when `drive.method` is `post`. The field name stays `banner` for entry images as well as group banners. |

**`json` string content**

| Field | Type | Description |
| ----- | ---- | ----------- |
| `auth` | string | Auth token (same validation as groups). |
| `drive.method` | string | `post` (upload) or `remove` (delete). |
| `drive.driveRef` | string | Empty for `post`; object id / UUID for `remove`. |
| `drive.size` | number | Client-reported size. The response `size` is the stored byte length. |
| `drive.organizationId` | number (optional) | Ignored. `post` and `remove` use the session organization only. |
| `drive.purpose` | string (optional) | `entry` optimizes the upload (see below). Omit or send `banner` to store the bytes unchanged. |
| `drive.groupId` | number (optional) | Public group id. Used only with `purpose: "entry"`. The stored row keeps the internal group id and the upload counts toward that group's 50 MiB quota as well as the organization quota. |

A lecturer session with no organization is the same JSON `403` as a missing lecturer session. The upload is not written.

On **`post`**, the server writes the file to:

`<DRIVE_STORAGE_ROOT>/drive/<session organization id>/<uuid>`

using a new random UUID as the filename (and returns that value as `driveRef`).

**`purpose: "entry"`** accepts only PNG, JPEG, GIF, and WebP (magic bytes, not the filename). The stored file is always a WebP: EXIF orientation is applied, metadata is removed, and the image is resized to fit inside 1600×1600 without enlargement. Animated GIF/WebP stays animated WebP, up to 200 frames. The stored size is what counts against the organization quota. When `drive.groupId` is set, the caller must manage that group, `services.drive.group_id` is saved, and the same stored size also counts against the group quota (`GROUP_ATTACHMENT_GROUP_QUOTA_BYTES`). See [storage.md](./storage.md).

**`purpose` omitted or `"banner"`** stores the uploaded bytes unchanged. The quota check still applies. Preset gallery banners and color banners do not call this endpoint.

Every upload checks the organization quota **before** the file is written. If `usedBytes + stored size` is greater than the quota, nothing is written.

**Response:** `200 OK` with JSON body on success (including the JSON `403` below). Quota and image errors are real HTTP errors.

| Field | Type | Description |
| ----- | ---- | ----------- |
| `statusCode` | integer | `200` on success; `403` in JSON when the session is not a lecturer session, or the session has no organization. |
| `method` | string | Echoes `post` or `remove`. |
| `driveRef` | string | Stored object id (UUID for `post`). |
| `size` | integer | Stored byte length after `post` (optimized size for `entry`); `0` for `remove`. |
| `mimeType` | string | Present on `post`. Detected type for a banner; `image/webp` for an entry image. |
| `originalSize` | integer | Present on `post`. Uploaded byte length, before optimization. |
| `width` | integer or null | Present on `post`. Pixel width of the stored image when it can be read. |
| `height` | integer or null | Present on `post`. Pixel height of one frame when it can be read. |

**Errors (real HTTP status, not a JSON `statusCode` inside `200`):**

| HTTP | `code` | When |
| ---: | ------ | ---- |
| `413` | | The file is larger than the limit for that `purpose`: entry images use `GROUP_ATTACHMENT_MAX_FILE_BYTES` (default 10 MiB); banners use `DRIVE_MAX_FILE_BYTES` (default 4 MiB). Multer rejects anything above the larger of those two limits. |
| `413` | `storage_quota_exceeded` | `usedBytes + requestedBytes` would exceed the organization quota. Body also includes `quotaBytes`, `usedBytes`, `availableBytes`, `requestedBytes`. Nothing is stored. |
| `413` | `group_storage_quota_exceeded` | `purpose` is `entry` with `groupId`, and the group's attachments plus entry images plus this file would exceed the group quota. Body also includes `quotaBytes`, `usedBytes`, `availableBytes`, `requestedBytes`. Nothing is stored. |
| `415` | `unsupported_image_type` | `purpose` is `entry` and the bytes are not PNG, JPEG, GIF, or WebP. |
| `422` | `image_dimensions_too_large` | `purpose` is `entry` and the image exceeds 40,000,000 pixels. |
| `422` | `image_too_many_frames` | `purpose` is `entry` and an animation has more than 200 frames. |
| `400` | | `json` is not the shape above, `purpose` is not `entry` or `banner`, or `banner` is missing for `post`. |

### Storage usage (lecturer or administrator)

**Endpoint:** `GET /api/storage/usage`

Not under `/api/drive`, because `GET /api/drive/:driveRef` would treat `usage` as an object id.

Optional query `groupId` is the public group id. When it is present, the response is the unified group quota (attachments + entry images of that group) instead of the organization quota.

**Authorization:** lecturer or administrator session for the caller's own organization. A student, or a session with no organization, receives `403`. With `groupId`, the caller must also manage that group (`assertCanManageGroup`).

**Response:** `200 OK`

| Field | Type | Description |
| ----- | ---- | ----------- |
| `quotaBytes` | integer | Organization quota, or the group quota (`GROUP_ATTACHMENT_GROUP_QUOTA_BYTES`, default 50 MiB) when `groupId` is set. |
| `usedBytes` | integer | Bytes currently counted. Organization usage is described in [storage.md](./storage.md). Group usage is attachment bytes plus `services.drive.size` for that group. |
| `availableBytes` | integer | `max(0, quotaBytes - usedBytes)`. |
| `usagePercent` | number | `0`–`100`, one decimal. |
| `maxFileSizeBytes` | integer | Banner upload limit (`DRIVE_MAX_FILE_BYTES`, default 4 MiB), or the shared file limit when `groupId` is set. |
| `entryImageMaxFileBytes` | integer | Entry-image upload limit. Same value as group attachments (`GROUP_ATTACHMENT_MAX_FILE_BYTES`, default 10 MiB). |
| `entryImageMaxDimension` | integer | Longest side of a stored entry image (`1600`). |

The scan behind this response is read-only. It does not copy or rewrite files.

### Delete a stored file (organization administrator)

**Endpoint:** `DELETE /api/admin/organizations/:organizationId/storage/files/:ref`

**Authorization:** same as `GET /api/admin/organizations/:organizationId/storage` — super administrator, or administrator of that organization. Lecturers receive `403`.

| Parameter | Description |
| --------- | ----------- |
| `organizationId` | Organization whose quota the file counts toward. |
| `ref` | UUID v4 returned by `POST /api/drive`. |
| `force` | Query `true` deletes a file that is still a group banner (`education.groups.image_ref`). |

**Response:** `200 OK`

| Field | Type | Description |
| ----- | ---- | ----------- |
| `ref` | string | The UUID from the path. |
| `releasedBytes` | integer | Bytes no longer counted. `0` when the file and `services.drive` row were already gone. |
| `usage` | object | `quotaBytes`, `usedBytes`, `availableBytes`, `usagePercent`, `fileCount` after the delete. |

Missing file and missing row are success (`releasedBytes: 0`), not an error. A ref that belongs to another organization is `404` and is not deleted. A ref used as a group banner is `409` with body `{ "code": "file_in_use", "groups": [{ "id", "name" }] }` unless `force=true`. References inside post markdown never block deletion; the entry shows the missing-image placeholder.

`GET /api/admin/organizations/:organizationId/storage` file objects also include:

| Field | Type | Description |
| ----- | ---- | ----------- |
| `usedInEntries` | integer (optional) | Posts of this organization's groups whose content contains `drive:<ref>`. Present for the first 500 files. |
| `usedAsBanner` | boolean | `true` when a group in this organization uses the file as `image_ref`. |

---

## Group attachments (Markdown files)

Lecturers attach files to a group so post Markdown can link them. Unlike `drive:<uuid>` images, these files are **not** public: only members of that group (and the group's managers) can download them. The API stores the Markdown source only; it does not render it.

Upload and list take the public group id (internal id + `100000`) as multipart/`query` `groupId`. Download and delete take only the attachment UUID; the backend loads `groupId` from `services.group_attachments`. The DTO `groupId` stays the public id. Markdown `url` is `/attachments/<uuid>`. Admin group-storage routes keep the internal database id returned by `GET /api/admin/organizations/:organizationId/groups/storage`.

Allowed extensions: `png`, `jpg`, `jpeg`, `gif`, `webp`, `pdf`, `txt`, `csv`, `md`, `zip`, `docx`, `xlsx`, `pptx`, `odt`, `ods`, `odp`. The extension must match the file bytes. SVG, HTML/XML, and executables are rejected even when renamed. The stored MIME type comes from that detection, never from the client's `Content-Type`.

Default limits: **10 MiB** per file (`GROUP_ATTACHMENT_MAX_FILE_BYTES`) and **50 MiB** per group (`GROUP_ATTACHMENT_GROUP_QUOTA_BYTES`). The group quota counts attachment bytes plus entry images stored in `services.drive` for that group. Those bytes also count toward the organization quota.

Session: `maq_session` cookie (or `Authorization: Bearer`). Access follows `GroupAccessPolicy` (`activeRole` + session organization). Posts currently answer a missing session with HTTP `200` and an error code; these endpoints answer **`403`**. An unknown group is **`403`** (`Group not found`), the same status `GroupAccessPolicy` already uses.

### Attachment DTO

| Field | Type | Description |
| ----- | ---- | ----------- |
| `id` | uuid | Attachment id. |
| `groupId` | integer | Public group id that owns the file (internal id + `100000`). |
| `originalFilename` | string | Sanitized display name (path, quotes, and control characters removed; max 255). |
| `mimeType` | string | Detected MIME type. |
| `sizeBytes` | integer | Stored byte length. |
| `createdAt` | string | ISO-8601 timestamp. |
| `uploaderUserId` | integer or null | `auth.users.id` of the uploader. |
| `url` | string | `/attachments/<id>`. |
| `markdown` | string | Ready-to-paste snippet. Raster images (`png`/`jpg`/`jpeg`/`gif`/`webp`): `![<name without extension>](<url>)`. Everything else: `[<originalFilename>](<url>)`. `[`, `]`, `(`, and `)` in the label are escaped. |

### Upload

**Endpoint:** `POST /api/attachments`

**Authorization:** lecturer who owns the group, organization administrator of the group's organization, or super (`assertCanManageGroup`).

**Body:** `multipart/form-data`, fields `file` and public `groupId`. `groupId` may also be sent as `?groupId=`.

**Response:** `201 Created` with the attachment DTO.

**Errors:**

| HTTP | `code` | When |
| ---: | ------ | ---- |
| `400` | | Multipart field `file` is missing. |
| `400` | `unsupported_file_type` | Extension or bytes are not allowed. Nothing is stored. |
| `403` | | No session, or the caller cannot manage the group. |
| `413` | `file_too_large` | File exceeds the per-file limit (`GROUP_ATTACHMENT_MAX_FILE_BYTES`, default 10 MiB; also used for post entry images), including Multer `LIMIT_FILE_SIZE`. |
| `413` | `group_storage_quota_exceeded` | Group attachment bytes + group entry-image bytes + this file would exceed the group quota. Body also includes `quotaBytes`, `usedBytes`, `availableBytes`, `requestedBytes`. |
| `413` | `storage_quota_exceeded` | Organization quota would be exceeded. Same body as drive uploads. |

### List

**Endpoint:** `GET /api/attachments?groupId=<publicGroupId>`

**Authorization:** same managers as upload.

**Response:** `200 OK`

```json
{ "items": [], "usedBytes": 1048576, "quotaBytes": 52428800, "fileCount": 3, "maxFileBytes": 10485760 }
```

`items` are attachment DTOs, newest first.

### Download

**Endpoint:** `GET /api/attachments/:attachmentId`

**Authorization:** any reader of the attachment's group (`assertCanReadGroup`: managers and enrolled students). The session is required before the row lookup.

`:attachmentId` must be a UUID (`400` otherwise). A missing row or a missing file on disk is `404`.

**Response headers:**

| Header | Value |
| ------ | ----- |
| `Content-Type` | Stored MIME type. |
| `X-Content-Type-Options` | `nosniff` |
| `Cache-Control` | `private, no-store` |
| `Content-Security-Policy` | `default-src 'none'; sandbox` |
| `Content-Disposition` | `inline` for PNG, JPEG, GIF, WebP, and PDF; `attachment` otherwise. UTF-8 names use RFC 8187 `filename*`. |

### Delete

**Endpoint:** `DELETE /api/attachments/:attachmentId`

**Authorization:** same managers as upload.

**Response:** `200 OK` `{ "releasedBytes": 482113, "usedBytes": 0 }`

The database row is removed first, then the file. A missing file on disk is not an error. Markdown that still links the URL is left unchanged.

### Admin group storage

Access: super, or an organization administrator whose session organization equals `:organizationId`, decided by `activeRole`. An administrator acting as `student` has no admin rights. An admin of organization A never sees organization B.

| Method | Path | Result |
| ------ | ---- | ------ |
| `GET` | `/api/admin/organizations/:organizationId/groups/storage` | `{ organization: { quotaBytes, usedBytes }, groups: [{ groupId, name, lecturerName, attachmentBytes, attachmentCount, groupQuotaBytes }] }` |
| `GET` | `/api/admin/organizations/:organizationId/groups/:groupId/storage` | Group totals plus `files`: `{ id, originalFilename, mimeType, sizeBytes, createdAt, uploaderUserId, uploaderName }` |
| `DELETE` | `/api/admin/organizations/:organizationId/groups/:groupId/storage/files/:attachmentId` | `{ releasedBytes, usedBytes }`. Already gone → `200` with `releasedBytes: 0`. |
| `DELETE` | `/api/admin/organizations/:organizationId/groups/:groupId/storage` | Bulk clean: `{ deletedCount, releasedBytes }` |

A group that is not in `:organizationId` is `404`. These endpoints delete attachment rows and files only. Drive files and banners are left unchanged.

---

## SAML 2.0 (per-organization IdP)

These routes implement a **Service Provider (SP)** using `@node-saml/passport-saml`. **IdP settings** (SSO URL, logout URL, signing certificate) are loaded from **`auth.organizations`** + **`auth.idp_certificates`** after the user picks an institution.

### Environment (SP only)

| Variable | Purpose |
| -------- | ------- |
| `SAML_SP_ENTITY_ID` | SP entity ID (metadata URL). |
| `SAML_ACS_URL` | Assertion Consumer Service URL (**POST**). |
| `SAML_SP_CERT_PATH` / `SAML_SP_PRIVATE_KEY_PATH` | SP certificate and private key (PEM). |
| `SAML_JWT_SECRET` | Session JWT secret. |
| `SAML_LOGIN_SUCCESS_URL` | Redirect after successful ACS. |

Local dev IdP: see [docs/saml-local-idp.md](./saml-local-idp.md). UAM production metadata: [sso.amu.edu.pl](https://sso.amu.edu.pl/simplesaml/saml2/idp/metadata.php).

### Endpoints

**GET `/api/auth/saml/status`** — SP configured flag + `localIdpEntryPoint`.

**GET `/api/auth/saml/organizations`** — `{ "organizations": [{ "id", "name" }] }` for SAML-ready active orgs.

**GET `/api/auth/saml/metadata`** — SP metadata XML (`200`, `application/xml`).

**GET `/api/auth/saml/login?organizationId=<id>&browserId=<uuid>`** — requires organization picker choice; optional **`browserId`** (RFC 4122 UUID) is embedded in **RelayState** so ACS can mint **`maq_auth`** bound to the same browser install as the SPA. Sets pending-org cookie (`SameSite=None; Secure` on HTTPS so it survives the cross-site IdP POST to ACS); **`302`** to org's IdP SSO URL.

**POST `/api/auth/saml/acs`** — ACS; provisions `auth.users` + `auth.accounts` for pending org. Resolves organization from **RelayState** (primary) or pending-org cookie (fallback). When RelayState carries a valid **`browserId`**, mints **`maq_auth`** (HTTP-only cookie) for that browser without requiring a separate **`POST /api/login`**. Redirects to **`SAML_LOGIN_SUCCESS_URL`** (prefer `{SPA origin}/login` for the registration wizard).

**GET `/api/auth/saml/me`** — session smoke check from cookie.

**GET `/api/auth/saml/logout`** — SAML SLO when org logout URL is configured.

### Local development (SPA + proxy)

Point **`SAML_ACS_URL`** at the **same origin** the browser uses for `/api` (e.g. `http://127.0.0.1:3000/api/auth/saml/acs` when Vite or nginx proxies `/api` to Nest on **8080**). Use **`127.0.0.1`** consistently (not a mix of `localhost` and `127.0.0.1`) so cookies and CORS align. The SPA pins **`X-Browser-ID`** before redirecting to SAML login; ACS must receive the same id via RelayState.

### CORS

The API enables **`Access-Control-Allow-Credentials`** so browsers may send cookies when `Origin` is allowlisted and the client uses credentials (see `CORS_ORIGIN`). Allowed methods are `GET`, `POST`, `PUT`, `PATCH`, `DELETE`, and `OPTIONS`.

---

## Group templates (lecturer)

Save a group's full configuration (settings, badges, ranks, shop items with pricing rules, posts, stages & activities) as a reusable template. Student data (enrollments, stats, backlog, earned items, enrollment codes) is **never** included.

Post bodies in template `data` are the same CommonMark + GFM markdown source as group posts, capped at **5000** characters on import. The template `description` field stays capped at **2000** characters and is unrelated to post content. A `drive:<uuid>` image reference inside an exported template post points at a file of the source organization. After import into another organization that file is not copied, and the client shows a placeholder.

### Save group as template

**Endpoint:** `POST /api/groups/:groupId/save-as-template`

**Authorization:** **soft** auth (`maq_auth` cookie, `Authorization: Bearer` header, or body `auth`). Caller must have the **lecturer** role and must own the group (`education.groups.teacher_account_id`).

**URL parameters:**

| Parameter | Type | Description |
| --------- | ---- | ----------- |
| `groupId` | integer | Public group ID (includes `GROUP_RESPONSE_GROUP_ID_OFFSET`). |

**Request body (JSON):**

| Field | Type | Rules | Description |
| ----- | ---- | ----- | ----------- |
| `auth` | string (optional) | | Plaintext bearer when not using the `maq_auth` cookie. |
| `name` | string | Non-empty, min 1 char | Display name for the template. |
| `description` | string (optional) | | Description of the template. |
| `isPublic` | boolean (optional) | Default `false` | When `true`, the template is visible to other lecturers in the gallery. |

**Response:** `201 Created` with the saved `GroupTemplateEntity` object:

| Field | Type | Description |
| ----- | ---- | ----------- |
| `id` | integer | Template primary key. |
| `name` | string | Template name. |
| `description` | string \| null | Template description. |
| `isPublic` | boolean | Visibility flag. |
| `creatorAccountId` | integer | Lecturer account id that created the template. |
| `baseGroupId` | integer \| null | Source group id. |
| `data` | object (JSONB) | Full snapshot — group settings, badge tiers, badges, ranks, item categories, items with shop listings (incl. rank prices & badge promotions), posts, stages with activities. |
| `createdAt` | string (ISO-8601) | Creation timestamp. |

**Errors:**

| Status | When |
| ------ | ---- |
| `400 Bad Request` | Missing or blank `name` (class-validator). |
| `403 Forbidden` | Not authenticated, not a lecturer, or not the group owner. |
| `404 Not Found` | Group does not exist. |

**Example**

```http
POST /api/groups/100001/save-as-template HTTP/1.1
Host: 127.0.0.1:8080
Content-Type: application/json
Cookie: maq_auth=<token>

{"name": "Kurs Algorytmów – szablon", "description": "Pełny kurs z 3 etapami", "isPublic": true}
```

```json
{
  "id": 1,
  "name": "Kurs Algorytmów – szablon",
  "description": "Pełny kurs z 3 etapami",
  "isPublic": true,
  "creatorAccountId": 5,
  "baseGroupId": 1,
  "data": { "group": { "..." }, "badges": [], "ranks": [], "..." },
  "createdAt": "2026-06-15T19:00:00.000Z"
}
```

### Create group from template

**Endpoint:** `POST /api/groups/from-template/:templateId`

**Authorization:** **soft** auth (`maq_auth` cookie, `Authorization: Bearer` header, or body `auth`). Caller must have the **lecturer** role. The caller becomes the owner of the newly created group.

Lecturers may only import templates if they have access to them:
- **Public templates** (`isPublic: true`): Any lecturer can import.
- **Private templates** (`isPublic: false`): Only the creator (`creatorAccountId`) can import.

**URL parameters:**

| Parameter | Type | Description |
| --------- | ---- | ----------- |
| `templateId` | integer | Primary key of the template. |

**Request body (JSON):**

| Field | Type | Rules | Description |
| ----- | ---- | ----- | ----------- |
| `auth` | string (optional) | | Plaintext bearer when not using the `maq_auth` cookie. |
| `name` | string | Non-empty, min 1 char | Display name for the newly created group. |
| `subjectName` | string (optional) | | Overrides the subject name from the template. If omitted, the template's value is used. |

**Response:** `201 Created` with the new public group ID:

| Field | Type | Description |
| ----- | ---- | ----------- |
| `statusCode` | integer | `201` |
| `group` | integer | Public ID of the newly created group (includes `GROUP_RESPONSE_GROUP_ID_OFFSET`). |

**Errors:**

| Status | When |
| ------ | ---- |
| `400 Bad Request` | Missing or blank `name` (class-validator). |
| `403 Forbidden` | Not authenticated, not a lecturer, or caller attempts to import a private template they did not create. |
| `404 Not Found` | Template does not exist. |

### List group templates (Gallery)

**Endpoint:** `GET /api/group-templates`

**Authorization:** **soft** auth (`maq_auth` cookie, `Authorization: Bearer` header, or query `auth`). Caller must have the **lecturer** role.

Retrieves a paginated list of templates without the heavy `data` payload.

**Query parameters:**

| Parameter | Type | Default | Description |
| --------- | ---- | ------- | ----------- |
| `auth` | string (optional) | | Plaintext bearer when not using the `maq_auth` cookie. |
| `scope` | string (optional) | `public` | `public` to list all public templates. `my` to list all templates created by the caller (both public and private). |
| `limit` | integer (optional)| `20` | Max results to return (1-100). |
| `offset` | integer (optional)| `0` | Number of results to skip. |

**Response:** `200 OK`

```json
{
  "items": [
    {
      "id": 1,
      "name": "Template name",
      "description": "Template description",
      "isPublic": true,
      "creatorAccountId": 5,
      "baseGroupId": 100010,
      "createdAt": "2026-06-15T20:00:00.000Z",
      "isFavorite": true
    }
  ],
  "total": 1,
  "limit": 20,
  "offset": 0
}
```

For `scope=public`, results are sorted with the caller's favorites first, then `createdAt DESC`. `isFavorite` is always `false` for `scope=my`.

### Set template favorite

**Endpoint:** `PUT /api/group-templates/:templateId/favorite`

**Authorization:** **soft** auth (`maq_auth` cookie, `Authorization: Bearer` header, or body `auth`). Caller must have the **lecturer** role.

**Request body (JSON):**

| Field | Type | Rules | Description |
| ----- | ---- | ----- | ----------- |
| `auth` | string (optional) | | Plaintext bearer when not using the `maq_auth` cookie. |
| `favorite` | boolean | required | `true` to mark as favorite, `false` to remove. |

**Response:** `204 No Content`

**Errors:**
- `403 Forbidden` if template is private (favorites only apply to public gallery templates).
- `404 Not Found` if template does not exist.

### Get template details

**Endpoint:** `GET /api/group-templates/:templateId`

**Authorization:** **soft** auth (`maq_auth` cookie, `Authorization: Bearer` header, or query `auth`). Caller must have the **lecturer** role. 

Provides full template information, including the `data` snapshot. Fails with `403 Forbidden` if the template is private and the caller is not the creator.

### Update template

**Endpoint:** `PATCH /api/group-templates/:templateId`

**Authorization:** **soft** auth (`maq_auth` cookie, `Authorization: Bearer` header, or body `auth`). Caller must be the **lecturer** who created the template.

**Request body (JSON):**

| Field | Type | Rules | Description |
| ----- | ---- | ----- | ----------- |
| `auth` | string (optional) | | Plaintext bearer when not using the `maq_auth` cookie. |
| `name` | string (optional) | Min 1 char | Update the template name. |
| `description` | string (optional) | | Update the template description. |
| `isPublic` | boolean (optional)| | Update visibility. |

**Errors:**
- `403 Forbidden` if caller is not the creator.
- `404 Not Found` if template does not exist.

### Delete template

**Endpoint:** `DELETE /api/group-templates/:templateId`

**Authorization:** **soft** auth (`maq_auth` cookie, `Authorization: Bearer` header, or body `auth`). Caller must be the **lecturer** who created the template.

Permanently deletes the template from the database. Does not affect any groups already created from this template, nor does it delete associated files like banners from the drive.

**Errors:**
- `403 Forbidden` if caller is not the creator.
- `404 Not Found` if template does not exist.

---

## Admin group templates gallery (organization administrator or super)

Manage public templates published in the template gallery (`education.group_templates` with `is_public = true`). Administrators can inspect gallery metadata (name, description, source group info, creator), edit only the template **name** and **description**, and delete templates from the gallery. The heavy template content (`data` JSONB snapshot) is **never** returned or editable through these endpoints.

**Authorization:** `maq_session` cookie (or `Authorization: Bearer` header).
- Missing or invalid session → `401 Unauthorized`.
- Caller without `administrator` (in session organization) or `super` role → `403 Forbidden`.
- An **organization administrator** can list, view, edit, and delete only gallery templates created by accounts in their session organization. Targeting another organization (via query filter or template id) → `403 Forbidden`.
- A **super administrator** can manage gallery templates across all organizations (optionally filtering by `organizationId`).

> **Note on route path:** The base route is centralized in `ADMIN_GROUP_TEMPLATES_ROUTE` (`src/constants/admin-group-templates-constants.ts`, currently `admin/group-templates`) so it can be aligned with future admin routing in one place.

### List gallery templates (admin)

**Endpoint:** `GET /api/admin/group-templates`

**Query parameters:**

| Parameter | Type | Default | Rules | Description |
| --------- | ---- | ------- | ----- | ----------- |
| `limit` | integer (optional) | `20` | `1`–`100` | Maximum number of templates returned in one page. |
| `offset` | integer (optional) | `0` | `>= 0` | Number of templates to skip. |
| `search` | string (optional) | — | max 200 chars | Case-insensitive match against template `name`, `description`, or source group name. |
| `organizationId` | integer (optional) | session org / all | `>= 1` | For `super`, filters to one organization (omit for all). For `administrator`, must match the session organization (`403` otherwise). |

**Response:** `200 OK`

```json
{
  "items": [
    {
      "id": 1,
      "name": "Kurs Algorytmów – szablon",
      "description": "Pełny kurs z 3 etapami",
      "isPublic": true,
      "organizationId": 2,
      "baseGroupId": 100001,
      "groupName": "Algorytmy 2026",
      "groupSubjectName": "Algorytmy i Struktury Danych",
      "creatorAccountId": 5,
      "creatorNickname": "ProfA",
      "creatorLegalName": "Jan Kowalski",
      "creatorDisplayName": "ProfA (Jan Kowalski)",
      "createdAt": "2026-11-20T10:00:00.000Z",
      "publishedAt": "2026-11-21T12:30:00.000Z"
    }
  ],
  "total": 1,
  "limit": 20,
  "offset": 0
}
```

`groupName` and `groupSubjectName` resolve from the live source group (`education.groups`) when present, falling back to the stored `data.group` snapshot if the source group was later removed.

### Get gallery template metadata (admin)

**Endpoint:** `GET /api/admin/group-templates/:id`

Returns the single template metadata object shown above (without `data`).

**Errors:**
- `401 Unauthorized` — missing or invalid session.
- `403 Forbidden` — caller lacks role or template belongs to another organization.
- `404 Not Found` — template does not exist or is not public (`is_public = false`).

### Update gallery template metadata (admin)

**Endpoint:** `PATCH /api/admin/group-templates/:id`

Updates only the template's `name` and/or `description`. Sending unsupported properties (such as `data`, `isPublic`, or `baseGroupId`) or omitting both `name` and `description` returns `400 Bad Request`.

**Request body (JSON):**

| Field | Type | Rules | Description |
| ----- | ---- | ----- | ----------- |
| `name` | string (optional) | Trimmed, 1–255 chars | Updated template display name. |
| `description` | string \| null (optional) | Trimmed, max 5000 chars | Updated template description (`null` or blank string clears it to `null`). |

**Response:** `200 OK` with the updated template metadata object (same shape as `GET /api/admin/group-templates/:id`).

**Errors:**
- `400 Bad Request` — validation failure, unknown fields, or neither `name` nor `description` provided.
- `401 Unauthorized` — missing or invalid session.
- `403 Forbidden` — caller lacks role or template belongs to another organization.
- `404 Not Found` — template does not exist or is not public.

### Delete gallery template (admin)

**Endpoint:** `DELETE /api/admin/group-templates/:id`

Permanently deletes the public template from `education.group_templates` (favorite rows in `education.group_template_favorites` cascade-delete). Groups previously created from the template and drive files remain unaffected.

**Response:** `204 No Content`

**Errors:**
- `401 Unauthorized` — missing or invalid session.
- `403 Forbidden` — caller lacks role or template belongs to another organization.
- `404 Not Found` — template does not exist or is not public.

### Get gallery auto-delete settings (admin)

**Endpoint:** `GET /api/admin/group-templates/retention`

Returns the automatic template deletion configuration for the caller's session organization (or the organization specified via `?organizationId=` for `super`).

**Query parameters:**

| Parameter | Type | Rules | Description |
| --------- | ---- | ----- | ----------- |
| `organizationId` | integer (optional) | `>= 1` | Target organization (`super` may pass any active organization; `administrator` must omit or match session organization). |

**Response:** `200 OK`

```json
{
  "organizationId": 2,
  "enabled": false,
  "retentionDays": 30
}
```

### Update gallery auto-delete settings (admin)

**Endpoint:** `PUT /api/admin/group-templates/retention`

Enables or disables automatic deletion of expired public gallery templates and configures the retention period in days (measured from `publishedAt`, falling back to `createdAt`). A background scheduler runs every minute and permanently deletes expired public gallery templates for active organizations where `enabled` is `true`.

**Request body (JSON):**

| Field | Type | Rules | Description |
| ----- | ---- | ----- | ----------- |
| `enabled` | boolean | required | `true` to enable automatic deletion, `false` to disable. |
| `retentionDays` | integer | required, `1`–`3650` | Number of days after publication before public gallery templates are removed. |
| `organizationId` | integer (optional) | `>= 1` | Target organization (for `super`; `administrator` may only target their session organization). |

**Response:** `200 OK` with the updated settings object (`{ "organizationId", "enabled", "retentionDays" }`).

---

## Bulk lives update (lecturer)

Updates lives for one or more students in a single atomic transaction. Each student's result is
independently clamped to `[0, group.lives]` (the group's configured maximum).

**Endpoint:** `PATCH /api/groups/:groupId/students/lives/bulk-update`

**Authorization:** **soft** auth (`maq_auth` cookie, `Authorization: Bearer` header, or body `auth`).
Caller must have the **lecturer** role and must own the group (`education.groups.teacher_account_id`).
Missing auth → `401 Unauthorized`. Not group owner → `403 Forbidden`.

**Request body (JSON):**

| Field | Type | Rules | Description |
| ----- | ---- | ----- | ----------- |
| `auth` | string (optional) | — | Plaintext bearer token (alternative to `maq_auth` cookie). |
| `students` | array | non-empty, max 200 items | Array of `{ accountId, delta }` objects. Empty or oversized arrays fail validation (`400`). |
| `students[].accountId` | integer | — | Student's account ID (`auth.accounts.id`). If not enrolled in the group, the entry is skipped and listed in `skippedAccountIds`. |
| `students[].delta` | integer | any sign | Value to add to the student's current lives. Positive = add, negative = remove. Result is clamped to `[0, livesMax]`. |

**Response:** `200 OK`

```json
{
  "results": [
    { "accountId": 42, "lives": 5 },
    { "accountId": 55, "lives": 0 }
  ],
  "skippedAccountIds": []
}
```

The `results` array contains one entry per successfully processed student.
Each entry includes the student's `accountId` and their new `lives` value after applying the delta and clamping.
`skippedAccountIds` lists `accountId` values that were not enrolled in the group (those rows are not in `results`).

**Backlog:** A `LIVES_CHANGED` event is logged per student in `analytics.backlog` with `{ delta, lives, message }`.

**Example — add 3 lives to two students:**

```http
PATCH /api/groups/100005/students/lives/bulk-update HTTP/1.1
Host: 127.0.0.1:8080
Content-Type: application/json
Cookie: maq_auth=<token>

{
  "students": [
    { "accountId": 42, "delta": 3 },
    { "accountId": 55, "delta": -2 }
  ]
}
```

```json
{
  "results": [
    { "accountId": 42, "lives": 5 },
    { "accountId": 55, "lives": 1 }
  ],
  "skippedAccountIds": []
}
```

> **Legacy endpoints (deprecated, kept for backwards compatibility):**
> - `POST /api/groups/:groupId/students/:accountId/lives/increment` — adds exactly 1 life (ignores `livesMax`).
> - `POST /api/groups/:groupId/students/:accountId/lives/decrement` — removes exactly 1 life (clamped to 0).
>
> Prefer the bulk endpoint for all new integrations.

---

## System broadcasts (super role)

Manage global announcements displayed to active users across the platform. Stored in **`services.broadcasts`** and tracked per-user in **`services.user_broadcast_status`**. Requires **`super`** role on the caller's **`auth.accounts`** row.

| Endpoint | Method | Description |
| -------- | ------ | ----------- |
| `/api/admin/broadcasts` | `POST` | Create a new broadcast announcement. |
| `/api/admin/broadcasts` | `GET` | List all broadcasts (supports `?take=50&skip=0`). |
| `/api/admin/broadcasts/:id` | `GET` | Get a single broadcast announcement by ID. |
| `/api/admin/broadcasts/:id` | `PUT` / `PATCH` | Update an existing broadcast announcement. |
| `/api/admin/broadcasts/:id` | `DELETE` | Delete a broadcast announcement. |

### Create broadcast

**Endpoint:** `POST /api/admin/broadcasts`

**Request body (JSON):**

| Field | Type | Rules | Description |
| ----- | ---- | ----- | ----------- |
| `title` | string | 1–200 chars | Short headline of the announcement. |
| `content` | string | 1–4000 chars | Announcement body text or markdown. |
| `level` | string | `info`, `warning`, `critical` (default `info`) | Visual severity indicator. |
| `targetRole` | string | `all`, `student`, `lecturer`, `administrator` (default `all`) | Target user audience. |
| `expiresAt` | string | ISO-8601 date string (optional, nullable) | When the broadcast stops being visible. Null = never expires. |

**Response:** `201 Created` with created broadcast object.

### Update broadcast

**Endpoint:** `PUT /api/admin/broadcasts/:id` (or `PATCH /api/admin/broadcasts/:id`)

**Request body (JSON, all fields optional):**

| Field | Type | Rules | Description |
| ----- | ---- | ----- | ----------- |
| `title` | string | 1–200 chars (optional) | Updated headline of the announcement. |
| `content` | string | 1–4000 chars (optional) | Updated announcement body text or markdown. |
| `level` | string | `info`, `warning`, `critical` (optional) | Updated visual severity indicator. |
| `targetRole` | string | `all`, `student`, `lecturer`, `administrator` (optional) | Updated target user audience. |
| `expiresAt` | string | ISO-8601 date string (optional, nullable) | Updated expiration timestamp. Send `null` or empty string to remove expiration. |

**Response:** `200 OK` with updated broadcast object.

---

## User broadcasts (authenticated)

Fetch active announcements directed to the currently authenticated user and acknowledge receipts.

| Endpoint | Method | Description |
| -------- | ------ | ----------- |
| `/api/broadcasts/me` | `GET` | Fetch unread active broadcasts matching the user's role. |
| `/api/broadcasts/:id/read` | `POST` | Mark a broadcast announcement as read/dismissed. |

### Mark broadcast as read

**Endpoint:** `POST /api/broadcasts/:id/read`

**Response:** `200 OK`

```json
{ "success": true }
```

---

## Maintenance mode (super role)

Control global technical break / maintenance screen. Managed as a singleton row in **`services.maintenance_mode`** (`id = 1`). Requires **`super`** role.

| Endpoint | Method | Description |
| -------- | ------ | ----------- |
| `/api/admin/maintenance` | `GET` | Get current maintenance configuration. |
| `/api/admin/maintenance` | `PUT` | Update maintenance status, message, and expected end timestamp. |

### Update maintenance mode

**Endpoint:** `PUT /api/admin/maintenance`

**Request body (JSON):**

| Field | Type | Rules | Description |
| ----- | ---- | ----- | ----------- |
| `isEnabled` | boolean | `@IsDefined()`, `@IsBoolean()` | Whether maintenance mode is active. |
| `message` | string | 0–1000 chars (optional) | Informational message displayed to users. |
| `estimatedEndAt` | string | ISO-8601 date string (optional, nullable) | Anticipated end timestamp. |

**Response:** `200 OK` with updated status.

When maintenance mode is enabled (`isEnabled: true`):
- All general API requests return **`HTTP 503 Service Unavailable`** with JSON `{ "statusCode": 503, "message": "...", "estimatedEndAt": "..." }`.
- System probe endpoints (`/api/system/*`, `/api/counter/health`), authentication/login/logout endpoints (`/api/auth/*`, `/api/login/*`, `/api/logout`), onboarding avatar catalog (`/api/profile/avatars`), documentation (`/api/docs`), and requests authenticated with **`super`** role are exempted so all users can sign in/out (and view the maintenance screen) while platform data remains locked down.
- Role switching (`POST /api/login/context`, `POST /api/login/active-role`) is blocked during active maintenance with **`HTTP 409 Conflict`** (`{ "statusCode": 409, "error": "MAINTENANCE_ROLE_SWITCH_BLOCKED", "message": "Cannot change role while technical maintenance mode is active." }`) so a multirole `super` user cannot switch roles and lock themselves out from disabling maintenance mode.

---

## System status & maintenance probe (public)

Public probe endpoints used by client applications to verify server status and check for technical breaks without requiring authentication.

| Endpoint | Method | Description |
| -------- | ------ | ----------- |
| `/api/system/status` | `GET` | Public status probe returning operational status and maintenance info. |
| `/api/system/maintenance` | `GET` | Public endpoint returning maintenance mode status. |

**Response:** `200 OK`

```json
{
  "status": "ok",
  "maintenance": {
    "isEnabled": false,
    "message": null,
    "estimatedEndAt": null
  }
}
```

---

## Patch notes management (super role)

Upload, inspect upload history, and delete platform patch note PDF documents. Metadata is stored in **`services.patch_notes`** and PDF binaries on disk under `PATCH_NOTES_STORAGE_DIR` (defaults to `<DRIVE_STORAGE_ROOT>/patch-notes`). Requires **`super`** role.

| Endpoint | Method | Description |
| -------- | ------ | ----------- |
| `/api/admin/patch-notes` | `POST` | Upload a new patch note PDF document (`multipart/form-data`). |
| `/api/admin/patch-notes` | `GET` | List uploaded patch notes ordered from newest to oldest (`?take=50&skip=0`). |
| `/api/admin/patch-notes/:id` | `DELETE` | Delete a selected patch note record and its PDF file. |

### Upload patch note PDF

**Endpoint:** `POST /api/admin/patch-notes` (`multipart/form-data`)

| Field | Type | Rules | Description |
| ----- | ---- | ----- | ----------- |
| `file` | binary (`.pdf`) | Required, max `PATCH_NOTES_MAX_FILE_BYTES` (default 20 MiB), valid `%PDF-` header | Patch note PDF file. |
| `title` | string | 1–200 chars (optional) | Display title (defaults to filename without `.pdf`). |
| `version` | string | 1–64 chars (optional) | Optional release version tag (e.g. `v1.2.0`). |

**Response:** `201 Created`

```json
{
  "id": 1,
  "title": "Patch Notes 1.2.0",
  "version": "v1.2.0",
  "originalFilename": "patch-notes-1.2.0.pdf",
  "fileSizeBytes": 145280,
  "uploadedByUserId": 1,
  "createdAt": "2026-11-03T10:00:00.000Z",
  "fileUrl": "/api/patch-notes/1/file"
}
```

---

## System documents management (super role)

Inspect, upload/replace, and delete platform PDF documents (`termsOfUse`, `privacyPolicy`, `documentation`). Metadata is stored in **`services.system_documents`** and PDF files are stored under `DOCUMENTS_STORAGE_DIR` (defaults to `<DRIVE_STORAGE_ROOT>/documents`). Requires **`super`** role.

| Endpoint | Method | Description |
| -------- | ------ | ----------- |
| `/api/admin/documents` | `GET` | List all application documents with upload status and timestamps. |
| `/api/admin/documents/:key` | `GET` | Get metadata and upload timestamp of a specific document (`termsOfUse`, `privacyPolicy`, `documentation`). |
| `/api/admin/documents/:key/file` | `GET` | Inspect/download the PDF binary of a specific document (`?download=1` for attachment). |
| `/api/admin/documents/:key` | `PUT` / `POST` | Upload or replace the PDF file for a specific document (`multipart/form-data`). |
| `/api/admin/documents/:key` | `DELETE` | Delete the uploaded PDF file for a specific document. |

### Upload or replace document PDF

**Endpoint:** `PUT /api/admin/documents/:key` (or `POST /api/admin/documents/:key`, `multipart/form-data`)

| Field | Type | Rules | Description |
| ----- | ---- | ----- | ----------- |
| `file` | binary (`.pdf`) | Required, max `DOCUMENTS_MAX_FILE_BYTES` (default 20 MiB), valid `%PDF-` header | Replacement PDF file. |
| `title` | string | 1–200 chars (optional) | Optional custom display title. |

**Response:** `200 OK`

```json
{
  "key": "termsOfUse",
  "title": "Terms of Use",
  "canonicalFilename": "warunki-uzytkowania.pdf",
  "isUploaded": true,
  "originalFilename": "warunki-uzytkowania.pdf",
  "fileSizeBytes": 142509,
  "uploadedAt": "2026-11-03T12:00:00.000Z",
  "uploadedByUserId": 1,
  "fileUrl": "/api/documents/termsOfUse/file"
}
```

---

## Patch notes (public / user access)

Public endpoints allowing users on application pages to browse patch notes history and view or download PDF documents.

| Endpoint | Method | Description |
| -------- | ------ | ----------- |
| `/api/patch-notes` | `GET` | List available patch notes ordered newest first (`?take=50&skip=0`). |
| `/api/patch-notes/latest` | `GET` | Get metadata of the most recently uploaded patch note. |
| `/api/patch-notes/latest/file` | `GET` | Serve the latest patch note PDF (`?download=1` for attachment). |
| `/api/patch-notes/:id/file` | `GET` | Serve a specific patch note PDF by ID (`?download=1` for attachment). |

---

## System documents (public / user access)

Public endpoints allowing users to check and open application legal/informational PDF documents.

| Endpoint | Method | Description |
| -------- | ------ | ----------- |
| `/api/documents` | `GET` | List all application documents and their upload status. |
| `/api/documents/:key` | `GET` | Get metadata of a specific document (`termsOfUse`, `privacyPolicy`, `documentation`). |
| `/api/documents/:key/file` | `GET` | Serve the PDF binary of a specific document (`?download=1` for attachment). |

---

## FAQ knowledge base management (super role)

Create, inspect, update, reorder, and delete FAQ knowledge base entries. Stored in **`services.faqs`**. Requires **`super`** role.

| Endpoint | Method | Description |
| -------- | ------ | ----------- |
| `/api/admin/faq` | `GET` | List all FAQ entries (`?category=...&search=...`). |
| `/api/admin/faq/:id` | `GET` | Get details of a single FAQ entry. |
| `/api/admin/faq` | `POST` | Create a new FAQ entry (`question`, `answer`, optional `category`, `orderIndex`, `isPublished`). |
| `/api/admin/faq` | `PUT` | Replace all FAQ entries when saving the edited FAQ page (`{ "items": [...] }`). |
| `/api/admin/faq/:id` | `PUT` | Update an existing FAQ entry. |
| `/api/admin/faq/reorder` | `PATCH` | Batch update ordering indices for FAQ entries (`{ "items": [{ "id": 1, "orderIndex": 0 }] }`). |
| `/api/admin/faq/:id` | `DELETE` | Delete an FAQ entry. |

### Create FAQ entry

**Endpoint:** `POST /api/admin/faq` (`application/json`)

| Field | Type | Rules | Description |
| ----- | ---- | ----- | ----------- |
| `question` | string | 1–300 chars, required | The FAQ question. |
| `answer` | string | 1–10000 chars, required | The answer text or markdown. |
| `category` | string | 1–100 chars (optional, default `Ogólne`) | Category name/identifier. |
| `orderIndex` | integer | >= 0 (optional, default 0) | Display order within category. |
| `isPublished` | boolean | optional, default true | Whether visible on public FAQ page. |

**Response:** `201 Created`

```json
{
  "id": 1,
  "question": "Jak zresetować hasło?",
  "answer": "Przejdź do profilu i kliknij zmień hasło.",
  "category": "Konto",
  "orderIndex": 0,
  "isPublished": true,
  "createdByUserId": 1,
  "updatedByUserId": 1,
  "createdAt": "2026-11-10T20:00:00.000Z",
  "updatedAt": "2026-11-10T20:00:00.000Z"
}
```

---

## FAQ (public / user access)

Public endpoints allowing users to browse published FAQ entries and accordion categories.

| Endpoint | Method | Description |
| -------- | ------ | ----------- |
| `/api/faq` | `GET` | List published FAQ entries (`?category=...`, or `?grouped=1` for category-grouped accordion payload). |
| `/api/faq/:id` | `GET` | Get a specific published FAQ entry by ID. |




