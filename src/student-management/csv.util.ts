/** UTF-8 BOM prefix so Excel opens the file as Unicode. */
export const CSV_BOM = '\uFEFF';

/** Field separator used by Polish Excel. */
export const CSV_SEPARATOR = ';';

/**
 * Escapes one CSV cell: prefixes formula triggers and quotes separators.
 */
export function escapeCsvField(value: string): string {
  let escaped = value;
  if (/^[=+\-@\t\r]/.test(escaped)) {
    escaped = `'${escaped}`;
  }
  if (
    escaped.includes(CSV_SEPARATOR) ||
    escaped.includes('"') ||
    escaped.includes('\n') ||
    escaped.includes('\r')
  ) {
    return `"${escaped.replace(/"/g, '""')}"`;
  }
  return escaped;
}

/** Builds a semicolon CSV with a UTF-8 BOM and CRLF line endings. */
export function serializeCsv(header: string[], rows: string[][]): string {
  const escapedHeader = header.map((cell) => escapeCsvField(cell));
  const escapedRows = rows.map((row) => row.map((cell) => escapeCsvField(cell)));
  const lines = [
    escapedHeader.join(CSV_SEPARATOR),
    ...escapedRows.map((row) => row.join(CSV_SEPARATOR)),
  ];
  return `${CSV_BOM}${lines.join('\r\n')}\r\n`;
}
