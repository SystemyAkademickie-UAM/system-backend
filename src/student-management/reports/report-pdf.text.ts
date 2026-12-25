import {
  REPORT_PDF_CELL_MAX_CHARS,
  REPORT_TIME_ZONE,
} from '../../constants/group-report-constants';
import { ReportLang } from './report-format';

const PICTOGRAPHIC = /\p{Extended_Pictographic}/gu;
const CONTROLS = /[\u0000-\u001F\u007F]/g;
const FORMAT_CHARS = /\p{Cf}/gu;
const REPLACEMENT = /\uFFFD/g;
const ELLIPSIS = '…';
const WRAP_EVERY = 40;
const WRAP = '\u200B';
const OFFSET_WITH_MINUTES = /^UTC([+-])(\d{1,2}):(\d{2})$/;
const OFFSET_HOUR_ONLY = /^UTC([+-])(\d{1,2})$/;
const MINUTES_ZERO = '00';

/**
 * Text safe to draw: no controls, no emoji, no replacement glyphs, capped length.
 * A zero-width space every 40 characters lets a long token wrap inside a table cell.
 */
export function pdfText(value: unknown): string {
  if (value === null || value === undefined) {
    return '';
  }
  const cleaned = String(value)
    .replace(CONTROLS, '')
    .replace(PICTOGRAPHIC, '')
    .replace(FORMAT_CHARS, '')
    .replace(REPLACEMENT, '')
    .trim();
  const limited = cleaned.length <= REPORT_PDF_CELL_MAX_CHARS
    ? cleaned
    : `${cleaned.slice(0, REPORT_PDF_CELL_MAX_CHARS)}${ELLIPSIS}`;
  return limited.replace(new RegExp(`(.{${WRAP_EVERY}})`, 'gu'), `$1${WRAP}`);
}

/** `14.12.2026, 11:00 (UTC+1)`. */
export function formatReportTimestamp(generatedAt: string, lang: ReportLang): string {
  const date = new Date(generatedAt);
  const parts = new Intl.DateTimeFormat(lang === ReportLang.En ? 'en-GB' : 'pl-PL', {
    timeZone: REPORT_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const pick = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? '';
  return `${pick('day')}.${pick('month')}.${pick('year')}, ${pick('hour')}:${pick('minute')} (${utcOffsetLabel(date)})`;
}

export function formatReportDay(generatedAt: string): string {
  return formatReportTimestamp(generatedAt, ReportLang.Pl).slice(0, 10);
}

function utcOffsetLabel(date: Date): string {
  const raw = new Intl.DateTimeFormat('en-US', {
    timeZone: REPORT_TIME_ZONE,
    timeZoneName: 'shortOffset',
  }).formatToParts(date).find((part) => part.type === 'timeZoneName')?.value ?? 'UTC';
  const normalized = raw.replace(/^GMT/, 'UTC');
  const withMinutes = OFFSET_WITH_MINUTES.exec(normalized);
  if (withMinutes !== null) {
    const sign = withMinutes[1];
    const hours = String(Number(withMinutes[2]));
    if (withMinutes[3] === MINUTES_ZERO) {
      return `UTC${sign}${hours}`;
    }
    return `UTC${sign}${hours}:${withMinutes[3]}`;
  }
  const hourOnly = OFFSET_HOUR_ONLY.exec(normalized);
  if (hourOnly !== null) {
    return `UTC${hourOnly[1]}${String(Number(hourOnly[2]))}`;
  }
  if (normalized === 'UTC' || normalized === 'GMT') {
    return 'UTC+0';
  }
  return normalized;
}
