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

/** `14.12.2026, 11:00 Europe/Warsaw`. */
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
  return `${pick('day')}.${pick('month')}.${pick('year')}, ${pick('hour')}:${pick('minute')} ${REPORT_TIME_ZONE}`;
}

export function formatReportDay(generatedAt: string): string {
  return formatReportTimestamp(generatedAt, ReportLang.Pl).slice(0, 10);
}
