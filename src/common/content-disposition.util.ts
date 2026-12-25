const RFC_8187_ATTR_CHAR = /[A-Za-z0-9!#$&+\-.^_`|~]/;
const PRINTABLE_ASCII = /[^\x20-\x7E]/g;
const QUOTE_OR_BACKSLASH = /["\\]/g;

export type ContentDispositionType = 'attachment' | 'inline';

/**
 * `Content-Disposition` for a download: an ASCII `filename` plus RFC 8187 `filename*`.
 * Percent-encoding also covers `'`, `(`, `)`, and `*`, which `encodeURIComponent` leaves raw.
 * Existing callers keep the default `attachment` disposition.
 */
export function buildContentDisposition(
  filename: string,
  disposition: ContentDispositionType = 'attachment',
): string {
  const ascii = filename.replace(PRINTABLE_ASCII, '_').replace(QUOTE_OR_BACKSLASH, (char) => `\\${char}`);
  return `${disposition}; filename="${ascii}"; filename*=UTF-8''${encodeRfc8187(filename)}`;
}

function encodeRfc8187(value: string): string {
  const bytes = Buffer.from(value, 'utf8');
  let encoded = '';
  for (const byte of bytes) {
    const char = String.fromCharCode(byte);
    if (RFC_8187_ATTR_CHAR.test(char)) {
      encoded += char;
      continue;
    }
    encoded += `%${byte.toString(16).toUpperCase().padStart(2, '0')}`;
  }
  return encoded;
}
