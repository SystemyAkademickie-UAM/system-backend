# Automated database backups

The API writes **database-only** backups. Drive uploads, managed documents, patch notes, and log files stay on their own disks and are **not** inside the dump. HTTP details for export, import, and the schedule endpoints are in [api.md](./api.md) (section “Admin database backup”).

## What is stored

Each automated file is:

1. `pg_dump --format=custom --no-owner --no-privileges` of the database named by `DATABASE_NAME` (`PGDATABASE`).
2. gzip (level 9).
3. AES-256-GCM with the server key from `BACKUP_ENCRYPTION_KEY` (minimum 32 characters; required when `NODE_ENV=production`).

The on-disk layout is the V1 server-key file: 16-byte IV, ciphertext, 16-byte auth tag. The name is `backup-auto-<timestamp>.enc`. The timestamp is UTC ISO-8601 with `:` and `.` replaced by `-` (example: `backup-auto-2026-12-13T01-00-00-000Z.enc`).

A failed dump deletes its `*.enc.tmp` sibling. If the process is killed mid-write, that temporary file can remain. Retention purge only matches finished `backup-auto-*.enc` names, so delete leftover `*.enc.tmp` files by hand when the disk is tight.

Manual export (`GET` or `POST /api/admin/backup/export`) streams a file to the superadmin and does **not** keep a copy in the backup directory. It only records `lastManualBackupAt` in `backup-metadata.json`.

## Where files go

| Setting | Location |
| --- | --- |
| Docker Compose (`BACKUP_STORAGE_DIR=/app/var/backups`) | `/app/var/backups` inside the API container, named volume `backups` mounted at that path (`docker-compose.yml`) |
| `BACKUP_STORAGE_DIR` unset | `./storage/backups`, resolved from the process working directory |

`backup-metadata.json` in that directory stores the last auto/manual/restore timestamps and the schedule. It is not a dump and is not purged by retention.

## Schedule

A cron tick **every minute** asks whether a backup is due. Defaults, used when no schedule has been saved:

| Field | Default |
| --- | --- |
| enabled | `true` |
| interval | `daily` |
| timeOfDay | `02:00` in the **server’s local timezone** (not UTC) |
| retentionDays | `14` |

`timeOfDay` matches `Date#getHours` / `getMinutes`. The tick only fires during that exact minute. If the process is down for that minute, that occurrence is skipped until the next time the interval matches.

For `daily`, and for `custom` with `customIntervalDays` 1, a second run on the same local calendar day is skipped. Other intervals wait until at least the interval length has passed since `lastAutoBackupAt` (with a small grace so a restart near the due time still counts).

Intervals: `daily` (1 day), `every_3_days` (3), `weekly` (7), `every_2_weeks` (14), `custom` (`customIntervalDays`, 1–365).

### Who can change it

A **superadmin** session calls:

- `GET /api/admin/backup/schedule`
- `PUT /api/admin/backup/schedule` with `{ "enabled", "interval", "timeOfDay", "customIntervalDays"?, "retentionDays"? }`

`retentionDays` on that payload is 1–365. When the saved schedule has no positive `retentionDays`, the API falls back to env `BACKUP_RETENTION_DAYS`, then to 14.

`BACKUP_STORAGE_DIR` is env-only. Enabling, the clock time, and the interval are stored in `backup-metadata.json`, not in env.

`BACKUP_MIN_FREE_BYTES` (optional, unset by default) is a scheduled-run safety check. When it is a non-negative integer and the backup volume has fewer free bytes (`statfs` available blocks × block size), the scheduler logs a warning and **does not** start that dump. Invalid or blank values are ignored, so behaviour stays as before. Manual `POST /api/admin/backup/auto-backup` and export are not blocked by this variable. A `statfs` error does not skip the backup.

## Retention purge

Purge runs:

- on API startup (even when the schedule is disabled);
- after a successful scheduled backup;
- after a superadmin triggers `POST /api/admin/backup/auto-backup`.

A file counts as expired when its filename timestamp (else mtime) is older than `retentionDays × 24h` before now. Only names matching `backup-auto-YYYY-MM-DDTHH-mm-ss-SSSZ.enc` are deleted. Metadata and anything else in the directory are left alone.

## Disk use

Rough size of the backup directory:

```text
estimatedBytes ≈ dumpSizeBytes × (retentionDays / intervalDays)
```

`dumpSizeBytes` is the size of one finished `.enc` file (status field `totalStorageSizeBytes` / `autoBackups` on `GET /api/admin/backup/status`). `intervalDays` is the table above. Daily backups kept for 14 days are about **14 × one dump**. Add about one extra dump of headroom for the in-progress `.tmp` file.

Example: a 200 MiB dump, daily, 14 days ≈ 2.8 GiB, plus the live database and Docker images on the same disk.

### When the disk fills up

1. `df -h` on the backup mount, `docker system df`, and `du -sh` of the backup directory (`BACKUP_STORAGE_DIR`, or `/app/var/backups` in Compose).
2. Compare that `du` with the formula. If dumps dominate, a superadmin lowers `retentionDays` (the next purge deletes files past the new cutoff).
3. Set `BACKUP_MIN_FREE_BYTES` so a full volume skips the next scheduled dump instead of filling the disk the rest of the way.
4. Delete leftover `backup-auto-*.enc.tmp` files if a dump was killed.
5. Drive files, documents, images, and logs are outside this directory. Freeing backup space does not shrink those.

## Restore

Import (`POST /api/admin/backup/import`) decrypts with the server key, or with the password for a V2 (`MAQBKPV2`) file, gunzips, and runs `pg_restore` into the same database. That **replaces database objects the dump contains**. It does not put drive or document files back. Take a fresh backup before restoring. `pg_restore` exit code 1 (warnings only) is treated as success.
