import {
  REPORT_FILENAME_MAX_LENGTH,
  REPORT_SLUG_MAX_LENGTH,
  REPORT_TIME_ZONE,
} from '../../constants/group-report-constants';
import { ReportLang } from './report-format';
import {
  REPORT_TYPE_COMPLETIONS,
  REPORT_TYPE_GAMIFICATION,
  REPORT_TYPE_PARTICIPANT,
  REPORT_TYPE_SHOP,
  REPORT_TYPE_STAGE,
  type ReportType,
} from './report-types';

/** Stage or participant text used inside the type segment of the file name. */
export interface ReportFilenameExtra {
  readonly stageName?: string;
  readonly stageId?: number;
  readonly nickname?: string;
  readonly surname?: string;
  readonly participantId?: number;
}

/** Inputs for `<raport|report>-<type>-<group-slug>-<YYYY-MM-DD>.<ext>`. */
export interface BuildReportFilenameInput {
  readonly lang?: ReportLang;
  readonly type: ReportType;
  readonly groupName: string;
  readonly groupId: number;
  readonly generatedAt: string | Date;
  readonly extension: string;
  readonly extra?: ReportFilenameExtra;
}

const REPORT_WORD = {
  [ReportLang.Pl]: 'raport',
  [ReportLang.En]: 'report',
} as const;

const TYPE_WORD = {
  [ReportLang.Pl]: {
    [REPORT_TYPE_GAMIFICATION]: 'grupa',
    [REPORT_TYPE_SHOP]: 'sklep',
    [REPORT_TYPE_COMPLETIONS]: 'zaliczenia',
    [REPORT_TYPE_STAGE]: 'etap',
    [REPORT_TYPE_PARTICIPANT]: 'uczestnik',
  },
  [ReportLang.En]: {
    [REPORT_TYPE_GAMIFICATION]: 'group',
    [REPORT_TYPE_SHOP]: 'shop',
    [REPORT_TYPE_COMPLETIONS]: 'completions',
    [REPORT_TYPE_STAGE]: 'stage',
    [REPORT_TYPE_PARTICIPANT]: 'participant',
  },
} as const;

/** Letters that NFKD does not turn into ASCII. Mapped before lower-casing. */
const SLUG_LETTER_MAP: Record<string, string> = {
  ł: 'l',
  Ł: 'l',
  ø: 'o',
  Ø: 'o',
  đ: 'd',
  Đ: 'd',
  ß: 'ss',
  æ: 'ae',
  Æ: 'ae',
  œ: 'oe',
  Œ: 'oe',
};

const SLUG_LETTER_PATTERN = /[łŁøØđĐßæÆœŒ]/g;
const COMBINING_MARKS = /\p{M}/gu;
const NON_SLUG_RUN = /[^a-z0-9]+/g;
const EDGE_HYPHENS = /^-+|-+$/g;
const FILENAME_FORBIDDEN = /[\\/:*?"<>|\u0000-\u001f]/g;
const LEADING_DOTS = /^\.+/;
const GROUP_SLUG_FALLBACK_PREFIX = 'group';

/**
 * Builds the download name for any report type and format.
 * The date is `generatedAt` in Europe/Warsaw. Missing `lang` means Polish.
 */
export function buildReportFilename(input: BuildReportFilenameInput): string {
  const lang = input.lang ?? ReportLang.Pl;
  const word = REPORT_WORD[lang];
  const typeSegment = buildTypeSegment(lang, input.type, input.extra);
  const groupSlug = slugify(input.groupName) || `${GROUP_SLUG_FALLBACK_PREFIX}-${input.groupId}`;
  const date = formatReportDate(input.generatedAt);
  const extension = input.extension.replace(FILENAME_FORBIDDEN, '').replace(LEADING_DOTS, '');
  return fitReportFilename(`${word}-${typeSegment}-${groupSlug}-${date}.${extension}`);
}

/** `YYYY-MM-DD` in {@link REPORT_TIME_ZONE}. */
export function formatReportDate(generatedAt: string | Date): string {
  const date = generatedAt instanceof Date ? generatedAt : new Date(generatedAt);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: REPORT_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const year = parts.find((part) => part.type === 'year')?.value;
  const month = parts.find((part) => part.type === 'month')?.value;
  const day = parts.find((part) => part.type === 'day')?.value;
  if (year === undefined || month === undefined || day === undefined) {
    throw new Error(`Cannot format report date for ${String(generatedAt)}`);
  }
  return `${year}-${month}-${day}`;
}

/** Public for the slug table. File names use it for every human-supplied segment. */
export function slugifyReportSegment(value: string): string {
  return slugify(value);
}

function buildTypeSegment(lang: ReportLang, type: ReportType, extra: ReportFilenameExtra | undefined): string {
  const typeWord = TYPE_WORD[lang][type];
  if (type === REPORT_TYPE_STAGE) {
    const stageSlug = slugify(extra?.stageName ?? '');
    const stagePart = stageSlug.length > 0 ? stageSlug : String(extra?.stageId ?? '');
    return `${typeWord}-${stagePart}`;
  }
  if (type === REPORT_TYPE_PARTICIPANT) {
    const personSlug = participantSlug(extra);
    const personPart = personSlug.length > 0 ? personSlug : String(extra?.participantId ?? '');
    return `${typeWord}-${personPart}`;
  }
  return typeWord;
}

function participantSlug(extra: ReportFilenameExtra | undefined): string {
  const fromNickname = slugify(extra?.nickname ?? '');
  if (fromNickname.length > 0) {
    return fromNickname;
  }
  return slugify(extra?.surname ?? '');
}

function slugify(value: string): string {
  const decomposed = value.normalize('NFKD').replace(COMBINING_MARKS, '');
  const mapped = decomposed.replace(SLUG_LETTER_PATTERN, (letter) => SLUG_LETTER_MAP[letter] ?? letter);
  const lowered = mapped.toLowerCase();
  const hyphenated = lowered.replace(NON_SLUG_RUN, '-').replace(EDGE_HYPHENS, '');
  return limitSlug(hyphenated);
}

function limitSlug(slug: string): string {
  if (slug.length <= REPORT_SLUG_MAX_LENGTH) {
    return slug;
  }
  const window = slug.slice(0, REPORT_SLUG_MAX_LENGTH);
  const hyphenAt = window.lastIndexOf('-');
  const cut = hyphenAt > 0 ? window.slice(0, hyphenAt) : window;
  return cut.replace(/-+$/g, '');
}

function fitReportFilename(name: string): string {
  const cleaned = name.replace(FILENAME_FORBIDDEN, '').replace(LEADING_DOTS, '');
  if (cleaned.length <= REPORT_FILENAME_MAX_LENGTH) {
    return cleaned;
  }
  const dot = cleaned.lastIndexOf('.');
  if (dot <= 0) {
    return cleaned.slice(0, REPORT_FILENAME_MAX_LENGTH);
  }
  const extension = cleaned.slice(dot);
  const room = REPORT_FILENAME_MAX_LENGTH - extension.length;
  if (room <= 0) {
    return cleaned.slice(0, REPORT_FILENAME_MAX_LENGTH);
  }
  return `${cleaned.slice(0, room).replace(/-+$/g, '')}${extension}`;
}
