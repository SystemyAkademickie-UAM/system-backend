import { join } from 'node:path';

import { GROUP_ATTACHMENT_MAX_FILE_BYTES } from './group-attachment-constants';

/** Bytes read from the start of a stored file to tell an image from another file. */
export const DRIVE_MIME_SNIFF_BYTES = 16;

/** JSON `statusCode` on successful drive `post` / `remove` responses (matches API examples). */
export const DRIVE_API_JSON_STATUS_OK = 200;

/** JSON `statusCode` when the session is missing or not a lecturer session. */
export const DRIVE_API_JSON_STATUS_FORBIDDEN = 403;

/** Default max banner upload when `DRIVE_MAX_FILE_BYTES` is unset (4 MiB). */
export const DRIVE_MAX_FILE_BYTES_DEFAULT = 4 * 1024 * 1024;

const parsedMaxBytes = Number.parseInt(process.env.DRIVE_MAX_FILE_BYTES ?? '', 10);

/** Maximum group-banner upload size in bytes. Entry images use `GROUP_ATTACHMENT_MAX_FILE_BYTES`. */
export const DRIVE_MAX_FILE_BYTES = Number.isFinite(parsedMaxBytes)
  ? parsedMaxBytes
  : DRIVE_MAX_FILE_BYTES_DEFAULT;

/**
 * Multer ceiling for `POST /drive`. `purpose` is inside the multipart JSON, so the
 * interceptor must accept the larger of the banner and entry-image limits.
 */
export const DRIVE_MULTER_MAX_FILE_BYTES = Math.max(DRIVE_MAX_FILE_BYTES, GROUP_ATTACHMENT_MAX_FILE_BYTES);

/** Nest/Multer message reused when a drive upload exceeds its purpose-specific limit. */
export const DRIVE_FILE_TOO_LARGE_MESSAGE = 'File too large';

const parsedDefaultOrg = Number.parseInt(process.env.DRIVE_DEFAULT_ORGANIZATION_ID ?? '', 10);

/** Fallback organization segment when a public read omits `organizationId`. */
export const DRIVE_DEFAULT_ORGANIZATION_ID = Number.isFinite(parsedDefaultOrg) ? parsedDefaultOrg : 1;

/** Entry-image upload. The file is optimized before it is stored. */
export const DRIVE_PURPOSE_ENTRY = 'entry';

/** Group banner upload. Bytes are stored unchanged. */
export const DRIVE_PURPOSE_BANNER = 'banner';

/** Magic-byte MIME types accepted for drive uploads (banner and entry). */
export const DRIVE_ALLOWED_IMAGE_MIME_TYPES = [
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
] as const;

/** Root directory for stored drive files; on Linux use an absolute path (e.g. `/var/maq/storage`). */
export function resolveDriveStorageRoot(): string {
  const raw = process.env.DRIVE_STORAGE_ROOT?.trim();
  return raw && raw.length > 0 ? raw : join(process.cwd(), 'storage');
}
