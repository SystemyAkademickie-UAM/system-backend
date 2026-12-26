/** Default max attachment upload when `GROUP_ATTACHMENT_MAX_FILE_BYTES` is unset (10 MiB). */
export const GROUP_ATTACHMENT_MAX_FILE_BYTES_DEFAULT = 10 * 1024 * 1024;

/** Default per-group attachment quota when `GROUP_ATTACHMENT_GROUP_QUOTA_BYTES` is unset (50 MiB). */
export const GROUP_ATTACHMENT_GROUP_QUOTA_BYTES_DEFAULT = 50 * 1024 * 1024;

const parsedMaxFileBytes = Number.parseInt(process.env.GROUP_ATTACHMENT_MAX_FILE_BYTES ?? '', 10);

/** Maximum uploaded attachment size in bytes. */
export const GROUP_ATTACHMENT_MAX_FILE_BYTES = Number.isFinite(parsedMaxFileBytes) && parsedMaxFileBytes > 0
  ? parsedMaxFileBytes
  : GROUP_ATTACHMENT_MAX_FILE_BYTES_DEFAULT;

const parsedGroupQuotaBytes = Number.parseInt(process.env.GROUP_ATTACHMENT_GROUP_QUOTA_BYTES ?? '', 10);

/** Maximum attachment bytes stored for one group. */
export const GROUP_ATTACHMENT_GROUP_QUOTA_BYTES = Number.isFinite(parsedGroupQuotaBytes) && parsedGroupQuotaBytes > 0
  ? parsedGroupQuotaBytes
  : GROUP_ATTACHMENT_GROUP_QUOTA_BYTES_DEFAULT;

/** Folder under `DRIVE_STORAGE_ROOT` that holds group attachments. */
export const GROUP_ATTACHMENT_STORAGE_DIR_NAME = 'attachments';

/** Stored original filename length. */
export const GROUP_ATTACHMENT_FILENAME_MAX_LENGTH = 255;

/** Stored MIME type length. */
export const GROUP_ATTACHMENT_MIME_TYPE_MAX_LENGTH = 127;

/** Stored extension length. */
export const GROUP_ATTACHMENT_EXTENSION_MAX_LENGTH = 10;

/** Fallback name when sanitizing leaves nothing usable. */
export const GROUP_ATTACHMENT_FILENAME_FALLBACK = 'file';

/** Bytes inspected for magic-byte and markup checks. */
export const GROUP_ATTACHMENT_SNIFF_BYTES = 512;

/** Multipart field name for the uploaded file. */
export const GROUP_ATTACHMENT_UPLOAD_FIELD = 'file';

/** Markdown and DTO path prefix for a stored attachment. */
export const GROUP_ATTACHMENT_MARKDOWN_PATH_PREFIX = '/attachments/';

/** One file per upload request. */
export const GROUP_ATTACHMENT_UPLOAD_FILE_COUNT = 1;

export const GROUP_ATTACHMENT_ALLOWED_EXTENSIONS = [
  'png',
  'jpg',
  'jpeg',
  'gif',
  'webp',
  'pdf',
  'txt',
  'csv',
  'md',
  'zip',
  'docx',
  'xlsx',
  'pptx',
  'odt',
  'ods',
  'odp',
] as const;

export type GroupAttachmentAllowedExtension = (typeof GROUP_ATTACHMENT_ALLOWED_EXTENSIONS)[number];

export const GROUP_ATTACHMENT_BLOCKED_EXTENSIONS = [
  'svg',
  'html',
  'htm',
  'xml',
  'js',
  'mjs',
  'cjs',
  'exe',
  'dll',
  'bat',
  'cmd',
  'com',
  'msi',
  'sh',
  'bash',
  'php',
  'py',
  'rb',
  'pl',
  'cgi',
  'jar',
  'apk',
  'wasm',
] as const;

export const GROUP_ATTACHMENT_MIME_BY_EXTENSION: Readonly<Record<GroupAttachmentAllowedExtension, string>> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  pdf: 'application/pdf',
  txt: 'text/plain; charset=utf-8',
  csv: 'text/csv; charset=utf-8',
  md: 'text/markdown; charset=utf-8',
  zip: 'application/zip',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  odt: 'application/vnd.oasis.opendocument.text',
  ods: 'application/vnd.oasis.opendocument.spreadsheet',
  odp: 'application/vnd.oasis.opendocument.presentation',
};

export const GROUP_ATTACHMENT_INLINE_MIME_TYPES = [
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
  'application/pdf',
] as const;

export const GROUP_ATTACHMENT_RASTER_IMAGE_MIME_TYPES = [
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
] as const;

export const GROUP_ATTACHMENT_FILE_TOO_LARGE_CODE = 'file_too_large';
export const GROUP_ATTACHMENT_UNSUPPORTED_TYPE_CODE = 'unsupported_file_type';
export const GROUP_ATTACHMENT_GROUP_QUOTA_EXCEEDED_CODE = 'group_storage_quota_exceeded';

export const GROUP_ATTACHMENT_FILE_TOO_LARGE_MESSAGE = 'File too large';
export const GROUP_ATTACHMENT_UNSUPPORTED_TYPE_MESSAGE = 'Unsupported file type';
export const GROUP_ATTACHMENT_GROUP_QUOTA_EXCEEDED_MESSAGE = 'Group storage quota exceeded';
export const GROUP_ATTACHMENT_MISSING_FILE_MESSAGE = 'File is required';

export const GROUP_ATTACHMENT_DOWNLOAD_CACHE_CONTROL = 'private, no-store';
export const GROUP_ATTACHMENT_DOWNLOAD_CSP = "default-src 'none'; sandbox";
export const GROUP_ATTACHMENT_NOSNIFF = 'nosniff';

export const GROUP_ATTACHMENT_CONTENT_DISPOSITION_INLINE = 'inline';
export const GROUP_ATTACHMENT_CONTENT_DISPOSITION_ATTACHMENT = 'attachment';

export const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
export const JPEG_MAGIC = Buffer.from([0xff, 0xd8, 0xff]);
export const GIF87_MAGIC = Buffer.from('GIF87a');
export const GIF89_MAGIC = Buffer.from('GIF89a');
export const RIFF_MAGIC = Buffer.from('RIFF');
export const WEBP_MAGIC = Buffer.from('WEBP');
export const WEBP_MAGIC_OFFSET = 8;
export const PDF_MAGIC = Buffer.from('%PDF-');
export const ZIP_LOCAL_MAGIC = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
export const ZIP_EMPTY_MAGIC = Buffer.from([0x50, 0x4b, 0x05, 0x06]);
export const EXE_MZ_MAGIC = Buffer.from([0x4d, 0x5a]);
export const ELF_MAGIC = Buffer.from([0x7f, 0x45, 0x4c, 0x46]);
export const UTF8_BOM = Buffer.from([0xef, 0xbb, 0xbf]);
export const NUL_BYTE = 0x00;
export const MARKUP_PREFIX = '<';
