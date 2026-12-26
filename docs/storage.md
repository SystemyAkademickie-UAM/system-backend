# Organization file storage

Lecturer uploads (group banners and entry images) live on disk and in `services.drive`. There is no separate object store. This document is the contract for quota, optimization, and deletion. HTTP shapes are in [api.md](./api.md).

## Layout

Files are stored at:

`<DRIVE_STORAGE_ROOT>/drive/<organizationId>/<uuid>`

`DRIVE_STORAGE_ROOT` defaults to `storage` under the process working directory. Each file name is a UUID. `services.drive` stores `ref`, `size`, `mime_type`, `organization_id`, `group_id`, and `created_at` for uploads that were recorded. `size` and `mime_type` describe the bytes on disk. `group_id` is set when an entry image is uploaded from a group editor; it is null for banners and for older rows.

`GET /api/drive/:driveRef` is public. The UUID is the secret. Entry images are as public as banners; the SPA requests them without a session cookie. The response sends `Cache-Control: public, max-age=86400`, so a deleted image can stay visible in a browser for up to a day.

## What counts toward the quota

The quota is `auth.organizations.storage_quota_bytes`. When that value is missing or zero, the server uses `resolveOrganizationStorageQuotaBytes()` (`ORGANIZATION_STORAGE_QUOTA_BYTES`, else `ORGANIZATION_STORAGE_QUOTA_MB`, else 100 MiB).

Used bytes are the same set the admin storage page already counted:

1. UUID-named files in `drive/<organizationId>/`.
2. Group banners (`education.groups.image_ref`) owned by lecturers of that organization, including a file that still lives in another organization folder.
3. `services.drive` rows for that organization that have no file on disk.
4. `SUM(services.group_attachments.size_bytes)` for that organization.

A file found on disk is not also added from its database row. Gallery presets and `color:` banners are not files and do not count. When an organization has no attachments, drive totals stay the same as before.

The admin storage page still copies a banner found outside the organization folder into `drive/<organizationId>/` (`syncLegacyCopies`). Upload quota checks and `GET /api/storage/usage` are read-only: they count that file and do not copy it.

The file list for one organization is cached for 10 seconds in this process. Quota is read from the organization row on each call. Every successful upload, lecturer remove, and administrator delete drops that organization's cache. Deleting a file and its row frees the bytes on the next read; there is no separate counter.

## What is optimized

| Upload | `drive.purpose` | Bytes stored |
| ------ | --------------- | ------------ |
| Entry image from the editor | `entry` | Always re-encoded to WebP (quality 80, effort 4). EXIF orientation is applied. EXIF, GPS, and ICC are not kept. The image is resized to fit inside 1600×1600 and is not enlarged. Animated GIF and animated WebP stay animated, up to 200 frames. |
| Group banner file | omitted or `banner` | The uploaded bytes, unchanged. |
| Gallery path or color banner | (no request) | Nothing is stored. |

Only PNG, JPEG, GIF, and WebP magic bytes are accepted for `entry`. SVG and any other type are rejected. A decoded image over 40,000,000 pixels is rejected. An animation over 200 frames is rejected. The filename is not trusted.

Entry-image uploads share the group-attachment size limit (`GROUP_ATTACHMENT_MAX_FILE_BYTES`, default 10 MiB). Banner uploads stay on `DRIVE_MAX_FILE_BYTES` (default 4 MiB). `POST /api/drive` accepts multipart files up to the larger of those two limits, then rejects a banner that is over the banner limit.

`services.drive.size`, `mime_type`, and the quota all use the stored bytes. For an entry image that is the optimized WebP, not the upload. Re-encoding always runs, even when the WebP is slightly larger, because metadata must be removed.

At most two entry optimizations run at once in this process. sharp itself uses one libvips thread (`sharp.concurrency(1)`).

Uploads for one organization are serialized around the quota check and the write. That lock lives in the Node process. It is correct for a single backend instance. A second instance could both pass the check and together exceed the quota.

If saving the `services.drive` row fails after an entry image was written, the new file is deleted and the request fails. A banner upload still keeps the file when the row cannot be saved, which is the previous behavior.

`post` and `remove` take the organization from the lecturer session. A client `drive.organizationId` does not choose the folder.

## Old files

Existing files and existing `services.drive` rows are not rewritten, moved, re-encoded, or deleted by startup, migration, or upload. There is no migration in this change. Serving (`GET /api/drive/:uuid`, including the previous fallbacks) and quota accounting still accept the old uncompressed PNG, JPEG, GIF, and WebP bytes.

New banner uploads are still stored byte for byte. The two changes that also apply to banners are the quota check and the session organization (the client can no longer pick another organization's folder).

## Orphans and administrator delete

Removing an image from post markdown, or deleting the post, does not delete the file. The file stays until an administrator deletes it.

`DELETE /api/admin/organizations/:organizationId/storage/files/:ref` removes the file in that organization's folder, or the legacy path when that is the only copy, and deletes this organization's `services.drive` row. It records `file_removed` in the organization log with the administrator as the actor.

A group banner (`image_ref`) returns `409` `file_in_use` unless the caller sends `force=true`. The group row is left pointing at the UUID; the client shows a missing banner. Post markdown that contains `drive:<uuid>` does not block deletion. The admin file list reports `usedInEntries` (posts of this organization's groups, first 500 files) and `usedAsBanner`.

A ref whose `services.drive` row belongs to another organization is `404`. The other organization's file is not deleted. A second delete of an already removed file returns `200` with `releasedBytes: 0`.

## Group attachments

Markdown file attachments live separately from drive images.

`<DRIVE_STORAGE_ROOT>/attachments/<organizationId>/<groupId>/<stored_key>`

The stored name is always a generated UUID. The user filename is metadata in `services.group_attachments`. Paths are built only from database values and must stay inside the attachments root.

Allowed extensions: `png jpg jpeg gif webp pdf txt csv md zip docx xlsx pptx odt ods odp`. Bytes must match the extension (magic bytes, ZIP container, or UTF-8 without NUL). SVG, HTML/XML markup, and executables are rejected even if renamed.

Defaults: 10 MiB per file, 50 MiB per group. Both limits can be overridden with `GROUP_ATTACHMENT_MAX_FILE_BYTES` and `GROUP_ATTACHMENT_GROUP_QUOTA_BYTES`. The group quota is the sum of `services.group_attachments.size_bytes` and `services.drive.size` for that `group_id`. Attachment and drive bytes also count toward the organization quota.

Download requires a session that can read the group. Managers (owning lecturer, org admin of that organization, super) can upload, list, and delete. Enrolled students can download. `GET /api/drive/:uuid` stays public and is unrelated.

Deleting a group `ON DELETE CASCADE` removes `services.group_attachments` rows and does **not** delete the files on disk. There is no cleanup job for those leftover files, or for attachments no longer referenced by any post. Administrators can delete one file or bulk-clean a group through `/api/admin/organizations/:organizationId/groups/.../storage`.
