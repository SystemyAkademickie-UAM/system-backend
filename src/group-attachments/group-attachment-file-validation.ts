import { basename, extname } from 'node:path';

import {
  ELF_MAGIC,
  EXE_MZ_MAGIC,
  GIF87_MAGIC,
  GIF89_MAGIC,
  GROUP_ATTACHMENT_ALLOWED_EXTENSIONS,
  GROUP_ATTACHMENT_BLOCKED_EXTENSIONS,
  GROUP_ATTACHMENT_FILENAME_FALLBACK,
  GROUP_ATTACHMENT_FILENAME_MAX_LENGTH,
  GROUP_ATTACHMENT_MIME_BY_EXTENSION,
  GROUP_ATTACHMENT_RASTER_IMAGE_MIME_TYPES,
  GROUP_ATTACHMENT_SNIFF_BYTES,
  GROUP_ATTACHMENT_UNSUPPORTED_TYPE_CODE,
  JPEG_MAGIC,
  MARKUP_PREFIX,
  NUL_BYTE,
  PDF_MAGIC,
  PNG_MAGIC,
  RIFF_MAGIC,
  UTF8_BOM,
  WEBP_MAGIC,
  WEBP_MAGIC_OFFSET,
  ZIP_EMPTY_MAGIC,
  ZIP_LOCAL_MAGIC,
  type GroupAttachmentAllowedExtension,
} from '../constants/group-attachment-constants';

export type GroupAttachmentDetection =
  | { ok: true; extension: GroupAttachmentAllowedExtension; mimeType: string }
  | { ok: false; code: typeof GROUP_ATTACHMENT_UNSUPPORTED_TYPE_CODE };

const ALLOWED_EXTENSION_SET = new Set<string>(GROUP_ATTACHMENT_ALLOWED_EXTENSIONS);
const BLOCKED_EXTENSION_SET = new Set<string>(GROUP_ATTACHMENT_BLOCKED_EXTENSIONS);
const TEXT_EXTENSIONS = new Set<GroupAttachmentAllowedExtension>(['txt', 'csv', 'md']);
const ZIP_EXTENSIONS = new Set<GroupAttachmentAllowedExtension>([
  'zip',
  'docx',
  'xlsx',
  'pptx',
  'odt',
  'ods',
  'odp',
]);
const CONTROL_OR_QUOTE = /[\u0000-\u001F\u007F"']/g;
const MARKDOWN_LABEL_SPECIAL = /[[\]()]/g;
const UTF8_DECODER = new TextDecoder('utf-8', { fatal: true });
const LATIN1_MAX_CODE_POINT = 255;
const UTF8_REPLACEMENT = '\uFFFD';

/**
 * Accepts a file only when the extension is allowed and the bytes match that type.
 */
export function detectGroupAttachment(originalFilename: string, bytes: Buffer): GroupAttachmentDetection {
  const extension = readExtension(originalFilename);
  if (extension === null || BLOCKED_EXTENSION_SET.has(extension) || !ALLOWED_EXTENSION_SET.has(extension)) {
    return unsupported();
  }
  if (looksLikeExecutable(bytes) || looksLikeMarkup(bytes)) {
    return unsupported();
  }
  const allowed = extension as GroupAttachmentAllowedExtension;
  if (!contentMatchesExtension(allowed, bytes)) {
    return unsupported();
  }
  return {
    ok: true,
    extension: allowed,
    mimeType: GROUP_ATTACHMENT_MIME_BY_EXTENSION[allowed],
  };
}

/**
 * Recovers a UTF-8 filename that Multer decoded as latin1.
 * Names that already contain characters above U+00FF are left unchanged.
 */
export function decodeMultipartOriginalFilename(originalFilename: string): string {
  for (const character of originalFilename) {
    if ((character.codePointAt(0) ?? 0) > LATIN1_MAX_CODE_POINT) {
      return originalFilename;
    }
  }
  const latin1Bytes = Buffer.from(originalFilename, 'latin1');
  const decoded = latin1Bytes.toString('utf8');
  if (decoded.includes(UTF8_REPLACEMENT)) {
    return originalFilename;
  }
  if (decoded !== originalFilename && Buffer.from(decoded, 'utf8').equals(latin1Bytes)) {
    return decoded;
  }
  return originalFilename;
}

/**
 * Keeps a display name only: no path, quotes, or control characters, max 255 chars.
 */
export function sanitizeOriginalFilename(originalFilename: string): string {
  const withoutPath = basename(decodeMultipartOriginalFilename(originalFilename).replace(/\\/g, '/'));
  const cleaned = withoutPath.replace(CONTROL_OR_QUOTE, '').trim();
  if (cleaned.length === 0) {
    return GROUP_ATTACHMENT_FILENAME_FALLBACK;
  }
  if (cleaned.length <= GROUP_ATTACHMENT_FILENAME_MAX_LENGTH) {
    return cleaned;
  }
  return cleaned.slice(0, GROUP_ATTACHMENT_FILENAME_MAX_LENGTH);
}

/** Escapes `[`, `]`, `(`, and `)` so a filename can sit in a Markdown label. */
export function escapeMarkdownLabel(label: string): string {
  return label.replace(MARKDOWN_LABEL_SPECIAL, (char) => `\\${char}`);
}

/**
 * Ready-to-paste Markdown: image syntax for raster images, a file link otherwise.
 */
export function buildAttachmentMarkdown(input: {
  originalFilename: string;
  mimeType: string;
  url: string;
}): string {
  const isRaster = (GROUP_ATTACHMENT_RASTER_IMAGE_MIME_TYPES as readonly string[]).includes(input.mimeType);
  if (isRaster) {
    const withoutExtension = stripExtension(input.originalFilename);
    return `![${escapeMarkdownLabel(withoutExtension)}](${input.url})`;
  }
  return `[${escapeMarkdownLabel(input.originalFilename)}](${input.url})`;
}

export function isInlineAttachmentMime(mimeType: string): boolean {
  return mimeType === 'application/pdf'
    || (GROUP_ATTACHMENT_RASTER_IMAGE_MIME_TYPES as readonly string[]).includes(mimeType);
}

function readExtension(originalFilename: string): string | null {
  const extension = extname(basename(originalFilename.replace(/\\/g, '/'))).slice(1).toLowerCase();
  if (extension.length === 0) {
    return null;
  }
  return extension;
}

function contentMatchesExtension(extension: GroupAttachmentAllowedExtension, bytes: Buffer): boolean {
  if (extension === 'png') {
    return startsWith(bytes, PNG_MAGIC);
  }
  if (extension === 'jpg' || extension === 'jpeg') {
    return startsWith(bytes, JPEG_MAGIC);
  }
  if (extension === 'gif') {
    return startsWith(bytes, GIF87_MAGIC) || startsWith(bytes, GIF89_MAGIC);
  }
  if (extension === 'webp') {
    return startsWith(bytes, RIFF_MAGIC)
      && bytes.length >= WEBP_MAGIC_OFFSET + WEBP_MAGIC.length
      && bytes.subarray(WEBP_MAGIC_OFFSET, WEBP_MAGIC_OFFSET + WEBP_MAGIC.length).equals(WEBP_MAGIC);
  }
  if (extension === 'pdf') {
    return startsWith(bytes, PDF_MAGIC);
  }
  if (ZIP_EXTENSIONS.has(extension)) {
    return startsWith(bytes, ZIP_LOCAL_MAGIC) || startsWith(bytes, ZIP_EMPTY_MAGIC);
  }
  if (TEXT_EXTENSIONS.has(extension)) {
    return isUtf8WithoutNul(bytes);
  }
  return false;
}

function isUtf8WithoutNul(bytes: Buffer): boolean {
  if (bytes.includes(NUL_BYTE)) {
    return false;
  }
  try {
    UTF8_DECODER.decode(bytes);
    return true;
  } catch {
    return false;
  }
}

function looksLikeExecutable(bytes: Buffer): boolean {
  return startsWith(bytes, EXE_MZ_MAGIC) || startsWith(bytes, ELF_MAGIC);
}

function looksLikeMarkup(bytes: Buffer): boolean {
  const sniff = stripBom(bytes.subarray(0, GROUP_ATTACHMENT_SNIFF_BYTES));
  const text = sniff.toString('utf8').trimStart().toLowerCase();
  if (!text.startsWith(MARKUP_PREFIX)) {
    return false;
  }
  return text.startsWith('<svg')
    || text.startsWith('<!doctype html')
    || text.startsWith('<html')
    || text.startsWith('<?xml')
    || text.startsWith('<xml');
}

function stripBom(bytes: Buffer): Buffer {
  if (bytes.length >= UTF8_BOM.length && bytes.subarray(0, UTF8_BOM.length).equals(UTF8_BOM)) {
    return bytes.subarray(UTF8_BOM.length);
  }
  return bytes;
}

function startsWith(bytes: Buffer, magic: Buffer): boolean {
  return bytes.length >= magic.length && bytes.subarray(0, magic.length).equals(magic);
}

function stripExtension(filename: string): string {
  const extension = extname(filename);
  if (extension.length === 0) {
    return filename;
  }
  return filename.slice(0, filename.length - extension.length);
}

function unsupported(): GroupAttachmentDetection {
  return { ok: false, code: GROUP_ATTACHMENT_UNSUPPORTED_TYPE_CODE };
}
