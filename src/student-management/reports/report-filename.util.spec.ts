import { REPORT_FILENAME_MAX_LENGTH, REPORT_SLUG_MAX_LENGTH } from '../../constants/group-report-constants';
import { buildReportFilename, formatReportDate, slugifyReportSegment } from './report-filename.util';
import { ReportLang } from './report-format';
import {
  REPORT_TYPE_COMPLETIONS,
  REPORT_TYPE_GAMIFICATION,
  REPORT_TYPE_PARTICIPANT,
  REPORT_TYPE_SHOP,
  REPORT_TYPE_STAGE,
  type ReportType,
} from './report-types';

const GENERATED_AT = '2026-12-14T10:00:00.000Z';
const FORBIDDEN_FILENAME = /[\\/:*?"<>|\u0000-\u001f]/;

describe('report file name slugs', () => {
  it.each([
    ['Łódź', 'lodz'],
    ['Żaneta Łękawska-Śródka', 'zaneta-lekawska-srodka'],
    ['Zażółć gęślą jaźń', 'zazolc-gesla-jazn'],
    ['Łódź — Grupa 3/B', 'lodz-grupa-3-b'],
    ['æœøđß', 'aeoeodss'],
    ['Hello 😀 world', 'hello-world'],
    ['!!!', ''],
    ['../etc', 'etc'],
    ['say "hi"', 'say-hi'],
    ['hello...', 'hello'],
    ['  --Already-- ', 'already'],
  ])('slugs %j to %j', (input, expected) => {
    expect(slugifyReportSegment(input)).toBe(expected);
  });

  it('cuts a very long slug on a hyphen and never past the maximum', () => {
    const long = `${'abcd-'.repeat(12)}tail`;
    const slug = slugifyReportSegment(long);
    expect(slug.length).toBeLessThanOrEqual(REPORT_SLUG_MAX_LENGTH);
    expect(slug.endsWith('-')).toBe(false);
    expect(long.startsWith(slug)).toBe(true);
    expect(slugifyReportSegment('a'.repeat(80))).toBe('a'.repeat(REPORT_SLUG_MAX_LENGTH));
  });
});

describe('buildReportFilename', () => {
  const typeWord = {
    [ReportLang.Pl]: {
      [REPORT_TYPE_GAMIFICATION]: 'grupa',
      [REPORT_TYPE_SHOP]: 'sklep',
      [REPORT_TYPE_COMPLETIONS]: 'zaliczenia',
      [REPORT_TYPE_STAGE]: 'etap-wprowadzenie',
      [REPORT_TYPE_PARTICIPANT]: 'uczestnik-zaneta',
    },
    [ReportLang.En]: {
      [REPORT_TYPE_GAMIFICATION]: 'group',
      [REPORT_TYPE_SHOP]: 'shop',
      [REPORT_TYPE_COMPLETIONS]: 'completions',
      [REPORT_TYPE_STAGE]: 'stage-wprowadzenie',
      [REPORT_TYPE_PARTICIPANT]: 'participant-zaneta',
    },
  } as const;

  const types: ReportType[] = [
    REPORT_TYPE_GAMIFICATION,
    REPORT_TYPE_SHOP,
    REPORT_TYPE_COMPLETIONS,
    REPORT_TYPE_STAGE,
    REPORT_TYPE_PARTICIPANT,
  ];
  const langs = [ReportLang.Pl, ReportLang.En] as const;
  const extensions = ['csv', 'json', 'xml', 'pdf'] as const;

  it.each(langs.flatMap((lang) => types.flatMap((type) => extensions.map((extension) => [lang, type, extension] as const))))(
    'names %s %s .%s',
    (lang, type, extension) => {
      const word = lang === ReportLang.Pl ? 'raport' : 'report';
      const name = buildReportFilename({
        lang,
        type,
        groupName: 'EfeF',
        groupId: 100007,
        generatedAt: GENERATED_AT,
        extension,
        extra: {
          stageName: 'Wprowadzenie',
          stageId: 3,
          nickname: 'Żaneta',
          surname: 'Kowalski',
          participantId: 9,
        },
      });
      expect(name).toBe(`${word}-${typeWord[lang][type]}-efef-2026-12-14.${extension}`);
      expect(name.length).toBeLessThanOrEqual(REPORT_FILENAME_MAX_LENGTH);
      expect(name).not.toMatch(FORBIDDEN_FILENAME);
      expect(name.startsWith('.')).toBe(false);
    },
  );

  it('uses the prompt examples', () => {
    expect(buildReportFilename({
      lang: ReportLang.Pl,
      type: REPORT_TYPE_GAMIFICATION,
      groupName: 'efef',
      groupId: 100007,
      generatedAt: GENERATED_AT,
      extension: 'pdf',
    })).toBe('raport-grupa-efef-2026-12-14.pdf');
    expect(buildReportFilename({
      lang: ReportLang.En,
      type: REPORT_TYPE_SHOP,
      groupName: 'efef',
      groupId: 100007,
      generatedAt: GENERATED_AT,
      extension: 'xml',
    })).toBe('report-shop-efef-2026-12-14.xml');
    expect(buildReportFilename({
      lang: ReportLang.Pl,
      type: REPORT_TYPE_STAGE,
      groupName: 'efef',
      groupId: 100007,
      generatedAt: GENERATED_AT,
      extension: 'csv',
      extra: { stageName: 'Wprowadzenie', stageId: 4 },
    })).toBe('raport-etap-wprowadzenie-efef-2026-12-14.csv');
  });

  it('defaults a missing language to Polish and falls back when the slug is empty', () => {
    expect(buildReportFilename({
      type: REPORT_TYPE_GAMIFICATION,
      groupName: '!!!',
      groupId: 100007,
      generatedAt: GENERATED_AT,
      extension: 'csv',
    })).toBe('raport-grupa-group-100007-2026-12-14.csv');
    expect(buildReportFilename({
      lang: ReportLang.En,
      type: REPORT_TYPE_STAGE,
      groupName: 'efef',
      groupId: 100007,
      generatedAt: GENERATED_AT,
      extension: 'pdf',
      extra: { stageName: '@@@', stageId: 8 },
    })).toBe('report-stage-8-efef-2026-12-14.pdf');
    expect(buildReportFilename({
      lang: ReportLang.Pl,
      type: REPORT_TYPE_PARTICIPANT,
      groupName: 'efef',
      groupId: 100007,
      generatedAt: GENERATED_AT,
      extension: 'csv',
      extra: { nickname: '😀', surname: 'Łękawska', participantId: 9 },
    })).toBe('raport-uczestnik-lekawska-efef-2026-12-14.csv');
    expect(buildReportFilename({
      lang: ReportLang.En,
      type: REPORT_TYPE_PARTICIPANT,
      groupName: 'efef',
      groupId: 100007,
      generatedAt: GENERATED_AT,
      extension: 'json',
      extra: { nickname: '!!!', surname: '???', participantId: 15 },
    })).toBe('report-participant-15-efef-2026-12-14.json');
  });

  it('dates the file from generatedAt in Warsaw, including midnight and summer time', () => {
    expect(formatReportDate('2026-12-13T23:30:00Z')).toBe('2026-12-14');
    expect(formatReportDate('2026-12-13T22:30:00Z')).toBe('2026-12-13');
    expect(formatReportDate('2026-07-14T22:30:00Z')).toBe('2026-07-15');
    expect(formatReportDate('2026-07-14T21:30:00Z')).toBe('2026-07-14');
    const name = buildReportFilename({
      lang: ReportLang.Pl,
      type: REPORT_TYPE_GAMIFICATION,
      groupName: 'efef',
      groupId: 100007,
      generatedAt: '2026-12-13T23:30:00Z',
      extension: 'pdf',
    });
    expect(name).toBe('raport-grupa-efef-2026-12-14.pdf');
  });

  it('keeps the file name within 120 characters and strips forbidden characters', () => {
    const name = buildReportFilename({
      lang: ReportLang.En,
      type: REPORT_TYPE_COMPLETIONS,
      groupName: '../etc:passwd',
      groupId: 100007,
      generatedAt: GENERATED_AT,
      extension: `${'x'.repeat(200)}.pdf`,
    });
    expect(name.length).toBeLessThanOrEqual(REPORT_FILENAME_MAX_LENGTH);
    expect(name).not.toMatch(FORBIDDEN_FILENAME);
    expect(name.includes('..')).toBe(false);
  });
});
