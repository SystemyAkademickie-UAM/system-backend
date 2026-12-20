export const STAGE_TEMPLATE_FIRST_HEADER = 'nazwy aktywności';
export const STAGE_TEMPLATE_SEPARATOR = ';';
export const UTF8_BOM = '\uFEFF';

export interface StageTemplateStudent {
  accountId: number;
  name: string;
  surname: string;
  nickname: string;
}

/**
 * Formats student column header as `Imię Nazwisko (ksywka)` (with graceful fallbacks).
 */
export function formatStudentColumnHeader(student: StageTemplateStudent): string {
  const fullName = [student.name, student.surname].map((s) => s.trim()).filter(Boolean).join(' ');
  const nick = student.nickname.trim();
  if (fullName && nick) {
    return `${fullName} (${nick})`;
  }
  if (fullName) {
    return fullName;
  }
  if (nick) {
    return nick;
  }
  return `Uczestnik #${student.accountId}`;
}

/**
 * Builds unique headers for students in a group, appending ` #accountId` only on exact collisions.
 */
export function buildUniqueStudentHeaders(students: StageTemplateStudent[]): Map<number, string> {
  const rawById = new Map<number, string>();
  const counts = new Map<string, number>();

  for (const student of students) {
    const label = formatStudentColumnHeader(student);
    rawById.set(student.accountId, label);
    const key = normalizeKey(label);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  const result = new Map<number, string>();
  for (const student of students) {
    const label = rawById.get(student.accountId)!;
    const key = normalizeKey(label);
    result.set(
      student.accountId,
      (counts.get(key) ?? 0) > 1 ? `${label} #${student.accountId}` : label,
    );
  }
  return result;
}

export function normalizeKey(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function escapeCsvCell(value: string): string {
  const str = String(value ?? '');
  if (str.includes(STAGE_TEMPLATE_SEPARATOR) || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Parses semicolon-separated CSV text (handling UTF-8 BOM, CRLF/LF, and RFC-4180 quotes).
 */
export function parseSemicolonCsv(rawText: string): string[][] {
  const text = rawText.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === STAGE_TEMPLATE_SEPARATOR) {
      row.push(field);
      field = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows.filter((r) => r.some((cell) => cell.trim().length > 0));
}

export function isCompletionMark(cellValue: string | undefined): boolean {
  return (cellValue ?? '').trim() === '1';
}

export function buildStageTemplateCsv(input: {
  students: StageTemplateStudent[];
  activities: Array<{ id: number; name: string }>;
  completedByActivityId: ReadonlyMap<number, ReadonlySet<number>>;
}): string {
  const headerByAccountId = buildUniqueStudentHeaders(input.students);
  const headerRow = [
    STAGE_TEMPLATE_FIRST_HEADER,
    ...input.students.map((s) => headerByAccountId.get(s.accountId) ?? formatStudentColumnHeader(s)),
  ];

  const lines: string[] = [headerRow.map(escapeCsvCell).join(STAGE_TEMPLATE_SEPARATOR)];

  for (const activity of input.activities) {
    const completedSet = input.completedByActivityId.get(activity.id);
    const cells = [
      activity.name,
      ...input.students.map((student) => (completedSet?.has(student.accountId) ? '1' : '')),
    ];
    lines.push(cells.map(escapeCsvCell).join(STAGE_TEMPLATE_SEPARATOR));
  }

  return `${UTF8_BOM}${lines.join('\r\n')}\r\n`;
}

export function resolveStudentFromHeader(
  header: string,
  students: StageTemplateStudent[],
  uniqueHeaders: ReadonlyMap<number, string>,
): StageTemplateStudent | null {
  const normalized = normalizeKey(header);
  if (!normalized) {
    return null;
  }

  // 1. Exact match against generated unique header (supports `#accountId` disambiguation)
  for (const student of students) {
    const uniqueLabel = uniqueHeaders.get(student.accountId);
    if (uniqueLabel && normalizeKey(uniqueLabel) === normalized) {
      return student;
    }
  }

  // 2. Match against `#accountId` suffix if present
  const hashIdMatch = header.match(/#(\d+)\s*$/);
  if (hashIdMatch) {
    const parsedId = Number.parseInt(hashIdMatch[1], 10);
    const byId = students.find((s) => s.accountId === parsedId);
    if (byId) {
      return byId;
    }
  }

  // 3. Match by raw formatted label
  const exactFormatted = students.filter((s) => normalizeKey(formatStudentColumnHeader(s)) === normalized);
  if (exactFormatted.length === 1) {
    return exactFormatted[0];
  }

  // 4. Match by nickname inside parentheses `...(nick)`
  const parenMatch = header.match(/\(([^)]+)\)\s*$/);
  if (parenMatch) {
    const nickKey = normalizeKey(parenMatch[1]);
    const byNick = students.filter((s) => s.nickname && normalizeKey(s.nickname) === nickKey);
    if (byNick.length === 1) {
      return byNick[0];
    }
  }

  // 5. Match by full name or nickname only (if unique)
  const byFullOrNick = students.filter((s) => {
    const full = normalizeKey(`${s.name} ${s.surname}`);
    const nick = normalizeKey(s.nickname);
    return (full && full === normalized) || (nick && nick === normalized);
  });
  if (byFullOrNick.length === 1) {
    return byFullOrNick[0];
  }

  return null;
}

export function sanitizeCsvFilenamePart(value: string): string {
  const cleaned = value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return cleaned || 'etap';
}
