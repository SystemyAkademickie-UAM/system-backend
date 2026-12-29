# system-backend

NestJS 11 (TypeScript) HTTP API for Systemy Akademickie UAM. Default URL: `http://127.0.0.1:8080`.

## Quick start

```bash
npm install
cp .env.example .env   # optional
npm run start:dev
```

## Documentation

Start with **[docs/prerequisites.md](./docs/prerequisites.md)** (Node.js **24.14.1**, npm **11.11.0**), then use the guides below. All Markdown except this file lives under `docs/`.

| Document | Description |
| -------- | ----------- |
| [docs/prerequisites.md](./docs/prerequisites.md) | Toolchain versions (install before `npm install`) |
| [docs/installation.md](./docs/installation.md) | Requirements and install |
| [docs/running.md](./docs/running.md) | Dev server, production run, tests |
| [docs/docker.md](./docs/docker.md) | Docker image for this service |
| [docs/backups.md](./docs/backups.md) | Automated database backups, retention, and disk use |
| [docs/development.md](./docs/development.md) | Tooling, CI, environment variables |
| [docs/api.md](./docs/api.md) | Requests and responses |
| [docs/openapi.md](./docs/openapi.md) | Swagger UI at `/api/docs`, coverage, auth in Try-it-out |

The SPA is a **separate** Git repository (**system-frontend**). Clone it alongside this repo for a full stack; its `docs/` cover UI install, `VITE_API_BASE_URL`, and Docker. Prerequisites versions match this repo by design.

## API (summary)

- `GET /api/counter/health` — smoke check `{ "ok": true }`
- **OpenAPI UI** — `GET /api/docs` (dev by default; see [docs/openapi.md](./docs/openapi.md))
- `POST /api/counter/increment` — body `{ "currentCount": number }` → `{ "count": number }` (`201`)
- Session established by SAML ACS or magic link verification; stored in `auth.sessions`; delivered via `maq_session` cookie
- `GET /api/login/organizations?loginMethod=saml|email` — institution picker from `auth.organizations` (one row per tenant)
- `POST /api/login/magic-link/request` — body `{ "email" }`; organization resolved from provisioned account (SMTP required; 404 if not registered)
- `POST /api/login/magic-link/verify` — consume magic link token → `{ "session": "<plaintext>" }` + `maq_session` cookie
- `GET /api/login/me` — session check from `maq_session` cookie (profile, organization, role, `selectionRequired`, `memberships`)
- `POST /api/login/context` — body `{ "organizationId", "role" }`; confirms the pair, stores it as the last choice, returns the same shape as `GET /api/login/me`
- `GET /api/login/registration-status` — registration progress during `/login` wizard (includes `profileSubmitted`)
- `POST /api/login/profile` — save nickname + avatar during `/login` wizard (sets `profileSubmitted`)
- `POST /api/login/accept-eula` — accept EULA and complete registration
- `GET /api/profile` — authenticated user profile (soft auth)
- `POST /api/logout` — revokes session and clears `maq_session` cookie → `{ "success": true }`; see [docs/api.md](./docs/api.md)
- `GET /api/groups` — authenticated user group list → `{ "statusCode", "groups" }` (items include `isHidden`); see [docs/api.md](./docs/api.md)
- `PUT /api/groups/:groupId/hidden` — lecturer (owner) or enrolled student: idempotently hide or unhide a group on their personal list (`{ "hidden": boolean }` → `{ "groupId", "isHidden" }`)
- `POST /api/groups/new` — lecturer opaque bearer + JSON group payload → `{ "statusCode", "group" }`; see [docs/api.md](./docs/api.md)
- `GET /api/groups/:groupId/enrollment-codes` — lecturer CRUD for invite codes (`education.enrollment_codes`); see [docs/api.md](./docs/api.md)
- `GET /api/groups/:groupId/invite?code=` — student join by enrollment code → `{ "statusCode", "enrollmentId", "groupId?" }` (QR join tokens are the other enrollment path; unrestricted `POST /api/groups/:groupId/enroll` was removed)
- `POST /api/groups/:id/post` — lecturer: create post; `title` max 64, `content` is CommonMark + GFM markdown (max 5000); starts unpublished → `{ "status", "post" }`; see [docs/api.md](./docs/api.md)
- `GET /api/groups/:id/post` — lecturer sees all posts; students see only published → `{ "status", "posts" }`
- `PATCH /api/groups/:id/post/:postId` — lecturer: update post title (max 64) / markdown content (max 5000) / `isPublished`; setting `isPublished: true` auto-sets `publishedAt`
- `DELETE /api/groups/:id/post/:postId` — lecturer: delete post
- `GET /api/groups/:groupId/student-profile` — student group-scoped profile → `{ "studentAccountId", "groupId", "bio", "lives", "currency", ... }`; see [docs/api.md](./docs/api.md)
- `PUT /api/groups/:groupId/student-profile/bio` / `PATCH /api/groups/:groupId/student-profile/bio` / `DELETE /api/groups/:groupId/student-profile/bio` — enrolled student: create, edit, or delete own group profile bio (`bio`: string 1–500 chars or `null`)
- `POST /api/drive` — lecturer session; `multipart/form-data` fields `json` (string) and `banner` (file for `post`). `drive.purpose: "entry"` stores an optimized WebP (same max size as group attachments); omit it for an unchanged banner (4 MiB). Quota is enforced. See [docs/api.md](./docs/api.md) and [docs/storage.md](./docs/storage.md)
- `GET /api/storage/usage` — lecturer or administrator; quota and usage for the session organization, or for one group when `?groupId=` is the public group id
- `POST /api/attachments` — group manager; `multipart` fields `file` and public `groupId` (or `?groupId=`) → attachment DTO with markdown `/attachments/<uuid>`
- `GET /api/attachments?groupId=` — group manager; list attachments and unified group quota usage (attachments + entry images)
- `GET /api/attachments/:attachmentId` — group reader; download the file (members only, not public)
- `DELETE /api/attachments/:attachmentId` — group manager; delete one attachment
- `GET /api/admin/organizations/:organizationId/groups/storage` — org admin or super; per-group attachment storage
- `DELETE /api/admin/organizations/:organizationId/storage/files/:ref` — administrator; delete one stored file (`?force=true` when it is a group banner)
- `POST /api/stages` — stage CRUD (method: post/modify/remove/retrieve); see [docs/api.md](./docs/api.md)
- `POST /api/activities` — activity CRUD (method: post/modify/remove/retrieve); see [docs/api.md](./docs/api.md)
- `GET /api/groups/:groupId/activities/:activityId/completions` — lecturer: list student account IDs with activity completed
- `PATCH /api/groups/:groupId/activities/:activityId/completions` — lecturer: bulk set activity completions (transactional currency adjust)
- `GET /api/groups/:groupId/reports/group` — owner lecturer, administrator, or super: completions matrix (default CSV). `format=csv|json|xml|pdf`, `lang=pl|en`. See [docs/api.md](./docs/api.md) and [docs/reports.md](./docs/reports.md)
- `GET /api/groups/:groupId/reports/stage/:stageId` — same auth: one stage of that matrix (default CSV)
- `GET /api/groups/:groupId/reports/student/:accountId` — same auth: one participant (default CSV)
- `GET /api/groups/:groupId/reports/gamification` — same auth: whole-group report (default JSON). `format=csv` is a ZIP of four CSVs. `download=1` JSON and XML include `shop` and `statistics`. PDF also accepts `rankId`, `stageId`, `onlyIncomplete`, and `q`
- `GET /api/groups/:groupId/reports/shop?detail=0|1` — same auth: shop report (default JSON). `detail=1` adds the purchase log
- `GET /api/groups/:groupId/students/:accountId/progress` — lecturer: progress tree with `isCompleted` flags
- `POST /api/groups/:groupId/students/:accountId/activities/:activityId/toggle` — lecturer: toggle single activity completion
- `GET /api/groups/:groupId/badges` — list group badges (`tierId`, `tier`, `isSecret`, `isRevealed`; unearned secret badge details are masked to `null` for non-owners while keeping `rarity`, `tierId`, and `tier` visible)
- `POST /api/groups/:groupId/badges` / `PATCH /api/groups/:groupId/badges/:badgeId` — lecturer: create/update badge definition (supports `tierId`, legacy `rarity`, and `isSecret` secret-badge flag)
- `GET /api/groups/:groupId/badge-tiers` — list per-group badge tiers ordered by `displayOrder ASC, id ASC` (group owner or enrolled student; auto-seeds 4 defaults)
- `POST /api/groups/:groupId/badge-tiers` / `PATCH /api/groups/:groupId/badge-tiers/reorder` / `PATCH /api/groups/:groupId/badge-tiers/:tierId` / `DELETE /api/groups/:groupId/badge-tiers/:tierId` — lecturer: manage custom & default badge tiers (`name`, `#RRGGBB` `color`, `displayOrder`, optional `replacementTierId` on delete)
- `GET /api/groups/:groupId/students/:accountId/badges` — list group badges with `isEarned`, `isSecret`, `isRevealed` (secret badges masked per viewer)
- `POST /api/groups/:groupId/students/:accountId/badges/:badgeId/toggle` — lecturer: grant/revoke badge (revoke does not reduce `totalEarned`)
- `DELETE /api/groups/:groupId/badges/:badgeId` — lecturer: delete badge + revoke from students (`revokedFromStudents`)
- `GET /api/groups/:groupId/item-categories` — list shop item categories for a group
- `POST /api/groups/:groupId/item-categories` — lecturer: create category
- `PATCH /api/groups/:groupId/item-categories/:categoryId` — lecturer: update category
- `DELETE /api/groups/:groupId/item-categories/:categoryId` — lecturer: delete category (items become uncategorized)
- `GET /api/groups/:groupId/lives-config` — lives system configuration for the group (any authenticated user)
- `PATCH /api/groups/:groupId/lives-config` — lecturer: update lives system configuration (enabled, label, shop toggle)
- `GET /api/groups/:groupId/ranks` / `POST /api/groups/:groupId/ranks` / `PATCH /api/groups/:groupId/ranks/:rankId` — list, create, or update group ranks (supports optional `storyDescription` and `educationalDescription`)
- `DELETE /api/groups/:groupId/ranks/:rankId` — lecturer: delete rank; affected students get `rankId = null`
- `GET /api/auth/saml/status` — SAML configuration checklist
- `GET /api/auth/saml/metadata` — SP metadata XML (PIONIER.id / IdP)
- `GET /api/auth/saml/organizations` — institution picker list
- `GET /api/auth/saml/login?organizationId=` — start SAML SSO (`302` to selected IdP)
- `POST /api/auth/saml/acs` — SAML Assertion Consumer Service (establishes `maq_session`)
- `GET /api/auth/saml/logout` — institutional SSO sign-out
- `GET /api/auth/saml/me` — session JWT from cookie (smoke)
- `GET /api/admin/manageable-organizations` — org picker for account management UI (super or org administrator)
- `GET /api/admin/logs` — super only: list calendar dates that have production logs
- `POST /api/admin/logs/export` — super only: one day of logs as ECDH+AES-GCM ciphertext (not plaintext)
- `POST /api/client-logs` — authenticated browser error/warn line into the same daily file (rate-limited per IP)
- `GET /api/admin/organizations` — super only: `id`, `name`, `isActive`, `domain`, `loginMethod`, `accountLimit`
- `POST /api/admin/organizations` — super only: create requires `name`, `loginMethod` (`saml` or `email`), `accountLimit` (1–100000), `domain`, `representative` (`fullName`, `email`, optional `phone`), `address` (`town`, `street`), and for `saml` either `metadataUrl` or `entityId` + `ssoLoginUrl` + `certificatePem`. Those fields are written to `auth.organizations`. `PUT` can change `accountLimit`
- `POST /api/admin/organizations/bulk` — super only: body `{ "ids": [11, 12] }` (1–50). Each item is the full stored organization, not a name/domain sample
- `GET /api/admin/organizations/administrators` — super only: every administrator of an active organization (`accountId`, `userId`, `organizationId`, `organizationName`, `email`, `nickname`, `name`, `surname`)
- `GET /api/admin/organizations/:organizationId/administrators` — super only: administrators of one organization
- `GET /api/admin/organizations/:organizationId/administrators/candidates` — super only: people in that organization who are not administrators yet
- `POST /api/admin/organizations/:organizationId/administrators` — super only: body `{ "userId" }`; grants `administrator` to a person already in the organization. The caller cannot grant it to themselves
- `POST /api/admin/organizations/:organizationId/administrators/email` — super only, email organizations: body `{ "email", "name", "surname" }` creates or reuses the person and grants `administrator`, including when the organization already has other accounts. Magic-link login can find them. SAML organizations grant from an existing account instead
- `DELETE /api/admin/organizations/:organizationId/administrators/:accountId` — super only: revoke that administrator account. The caller cannot revoke their own role
- `GET /api/admin/organizations/:organizationId/accounts` — every account in that organization (super, or the organization administrator whose session is that organization)
- `GET /api/admin/organizations/:organizationId/accounts/page?afterAccountId=&limit=` — next page by account id (default and maximum 100)
- `GET /api/admin/organizations/:organizationId/accounts/:accountId` — one account in that organization
- `POST /api/admin/organizations/:organizationId/accounts` — add one account (`email`, `name`, `surname`, `role`, optional `nickname`). An existing person is reused and their stored name is left unchanged
- `PATCH /api/admin/organizations/:organizationId/accounts/:accountId` — change email, name, surname, nickname, or role
- `POST /api/admin/organizations/:organizationId/accounts/import` — body `{ "users": [ ...same fields... ] }`, up to 500 rows
- `GET /api/admin/organizations/:organizationId/accounts/export` — CSV of that organization's accounts
- `GET /api/admin/organization-log` — organization administrator log for the session organization (`category=all|organization|group`)
- `POST /api/admin/organizations/:organizationId/accounts/:accountId/magic-link` — email a magic login link when the organization login method is `email`
- `DELETE /api/admin/organizations/:organizationId/accounts/:accountId` — remove that organization's account (see [docs/api.md](./docs/api.md))
- `GET /api/admin/group-templates`, `GET /api/admin/group-templates/:id`, `PATCH /api/admin/group-templates/:id`, `DELETE /api/admin/group-templates/:id`, `GET /api/admin/group-templates/retention`, `PUT /api/admin/group-templates/retention` — organization administrator or super: browse gallery template metadata (with `createdAt`, `publishedAt`, creator info, and source group info, without `data`), edit `name`/`description`, delete templates, and configure automatic gallery template deletion per organization
- `POST /api/admin/broadcasts`, `GET /api/admin/broadcasts`, `GET /api/admin/broadcasts/:id`, `PUT /api/admin/broadcasts/:id`, `PATCH /api/admin/broadcasts/:id`, `DELETE /api/admin/broadcasts/:id` — super only: manage platform-wide announcements
- `GET /api/admin/maintenance`, `PUT /api/admin/maintenance` — super only: manage global technical break / maintenance mode
- `POST /api/admin/patch-notes`, `GET /api/admin/patch-notes`, `DELETE /api/admin/patch-notes/:id` — super only: upload, list, and delete patch note PDF documents
- `GET /api/patch-notes`, `GET /api/patch-notes/latest`, `GET /api/patch-notes/latest/file`, `GET /api/patch-notes/:id/file` — public/user access to patch note PDF history and files
- `GET /api/admin/documents`, `GET /api/admin/documents/:key`, `GET /api/admin/documents/:key/file`, `PUT /api/admin/documents/:key`, `POST /api/admin/documents/:key`, `DELETE /api/admin/documents/:key` — super only: inspect, upload/replace, and delete application PDF documents (`termsOfUse`, `privacyPolicy`, `documentation`)
- `GET /api/documents`, `GET /api/documents/:key`, `GET /api/documents/:key/file` — public/user access to application PDF documents
- `POST /api/admin/faq`, `GET /api/admin/faq`, `GET /api/admin/faq/:id`, `PUT /api/admin/faq`, `PUT /api/admin/faq/:id`, `PATCH /api/admin/faq/reorder`, `DELETE /api/admin/faq/:id` — super only: manage FAQ knowledge base entries (including whole-page edit/save)
- `GET /api/admin/backup/schedule`, `PUT /api/admin/backup/schedule` — super only: read and update the automatic backup schedule
- `GET /api/admin/backup/export` — super only: download a server-key backup
- `POST /api/admin/backup/export` — super only: download a backup encrypted with the password in the JSON body
- `POST /api/admin/backup/import` — super only: restore a `.enc` backup (`password` form field for a password file)
- `GET /api/admin/statistics/requirements` — super only: availability, response time, and lecturer adoption for a semester or date window
- `GET /api/admin/statistics/overview` — super only: totals, daily/weekly/monthly activity, sign-ins, gamification, storage, backup
- `GET /api/admin/statistics/activity` — super only: one point per day for active people, sign-ins, and registrations
- `GET /api/admin/statistics/performance` — super only: average response time, percentiles, and slowest route patterns
- `GET /api/admin/statistics/teachers` — super only: lecturers and whether their groups count in the window
- `GET /api/admin/statistics/organizations` — super only: organizations with accounts, groups, activity, and storage
- `GET /api/admin/statistics/system` — super only: process, database, backup, logs, and the statistics collector
- `GET /api/faq`, `GET /api/faq/:id` — public/user access to published FAQ entries (supports `?category=` and `?grouped=1`)
- `GET /api/broadcasts/me`, `POST /api/broadcasts/:id/read` — authenticated: retrieve active announcements and acknowledge receipts
- `GET /api/system/status`, `GET /api/system/maintenance` — public probe: operational status and maintenance mode check
- Local IdP: [docs/saml-local-idp.md](./docs/saml-local-idp.md) (`npm run provision:dev-university` or `npm run idp:up`, 7 test users)

Details in [docs/api.md](./docs/api.md).

## License

[LICENSE.md](./LICENSE.md) (all rights reserved).

## Docker

Uruchomienie z testową bazą danych:
```bash
docker compose up --build
```

Uruchomienie testów e2e:
```bash
docker compose -f docker-compose.test.yml up --build --abort-on-container-exit
```

## Branches and deployment / Gałęzie i wdrażanie

- `developer` → playground (`:developer`), `main` → production (`:stable`, manual deploy, client consent required).
- Details / Szczegóły: [CONTRIBUTING.en.md](CONTRIBUTING.en.md) · [CONTRIBUTING.pl.md](CONTRIBUTING.pl.md)
