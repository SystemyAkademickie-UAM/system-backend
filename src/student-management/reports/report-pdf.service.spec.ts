import { spawnSync } from 'child_process';
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';

import { BadRequestException, PayloadTooLargeException } from '@nestjs/common';

import { REPORT_PDF_MAX_STUDENTS } from '../../constants/group-report-constants';
import { buildReportDocument } from './report-pdf.content';
import type {
  GroupGamificationReport,
  GroupReportActivityColumn,
  GroupReportStudent,
  GroupShopReport,
} from '../group-gamification-report.types';
import { buildCompletionReport } from './completion-report.model';
import { resolveReportFontsDirectory } from './report-pdf.fonts';
import { ReportPdfService } from './report-pdf.service';
import { ReportLang } from './report-format';
import { REPORT_TYPE_COMPLETIONS, REPORT_TYPE_PARTICIPANT, REPORT_TYPE_SHOP } from './report-types';

const GENERATED_AT = '2026-12-14T10:00:00.000Z';
const WARSAW_MIDNIGHT = '2026-12-13T23:30:00.000Z';
const LONG_NAME = 'a'.repeat(250);

describe('ReportPdfService', () => {
  const service = new ReportPdfService();

  it('embeds the Apache-2.0 Roboto files from assets/fonts', () => {
    const fontsDir = resolveReportFontsDirectory();
    const regular = join(fontsDir, 'Roboto-Regular.ttf');
    const fromDist = join(
      process.cwd(),
      'dist',
      'student-management',
      'reports',
      '..',
      '..',
      '..',
      'assets',
      'fonts',
      'Roboto-Regular.ttf',
    );
    expect(existsSync(regular)).toBe(true);
    expect(existsSync(join(fontsDir, 'Roboto-Bold.ttf'))).toBe(true);
    expect(readFileSync(join(fontsDir, 'LICENSE'), 'utf8')).toContain('Apache License');
    expect(fromDist).toBe(join(process.cwd(), 'assets', 'fonts', 'Roboto-Regular.ttf'));
  });

  it('draws a landscape gamification PDF with Polish text, filters, and a split matrix', async () => {
    const buffer = await service.render({
      type: 'gamification',
      lang: ReportLang.Pl,
      model: richReport(),
      filters: { q: 'Żaneta', rankId: '3', onlyIncomplete: '1' },
      shop: shopReport(),
    });
    expect(buffer.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    expect(buffer.toString('latin1').includes('%%EOF')).toBe(true);
    expect(buffer.length).toBeGreaterThan(5000);
    const box = mediaBox(buffer);
    expect(box.width).toBeGreaterThan(box.height);
    const extracted = await extract(buffer);
    const flat = extracted.text.replace(/\u200B/g, '').replace(/\s+/g, ' ');
    expect(flat).toContain('Łękawska-Śródka');
    expect(flat).toContain('Żaneta');
    expect(flat).toContain('Zażółć gęślą jaźń');
    expect(flat).toContain('14.12.2026');
    expect(flat).toContain('Wygenerowano:');
    expect(flat).toContain('(UTC+');
    expect(flat).toContain('Filtry:');
    expect(flat).toContain('Imię');
    expect(flat).toContain('Nazwisko');
    expect(flat).toContain('Pseudonim');
    expect(flat).not.toContain('Europe/Warsaw');
    expect(flat).toContain('Żaneta');
    expect(flat).toContain('Adept');
    expect(flat).toContain('Marchewki');
    expect(flat).toContain('Strona 1');
    expect(flat).toMatch(/\bA1\b/);
    expect(flat).toContain('A15');
    expect(flat).not.toContain('Kowalski');
    expect(flat).not.toContain('⭐');
    expect(flat).not.toContain('❤️');
    expect(flat).not.toContain('\uFFFD');
    expect(flat).not.toContain('undefined');
    expect(flat.includes(LONG_NAME)).toBe(false);
    expect(flat).toContain('…');
    expect(flat).not.toContain('Statystyki grupy');
  });

  it('draws group statistics in Polish and English', async () => {
    const stats = {
      groupId: 100007,
      generatedAt: GENERATED_AT,
      currencyMeta: { name: 'Marchewki', emoji: null },
      members: { enrolledStudents: 2, activeLast7Days: 1, activeLast30Days: 2, postsPublished: 0 },
      currency: {
        totalEarned: 9,
        totalCurrentBalance: 3,
        totalSpent: 0,
        averageEarned: 4.5,
        averageBalance: 1.5,
        medianEarned: 4.5,
        maxCurrentBalance: 3,
        maxTotalEarned: 9,
      },
      badges: {
        totalAvailable: 1,
        totalEarned: 1,
        uniqueBadgesEarned: 1,
        studentsWithBadge: 1,
        averagePerStudent: 0.5,
        maxEarnedBySingleStudent: 1,
        byTier: [{
          tierId: 1,
          tierName: 'Zwykłe',
          defaultKey: 'common',
          color: null,
          availableCount: 1,
          earnedCount: 1,
        }],
        mostPopular: [],
      },
      shop: {
        publishedItems: 1,
        totalPurchased: 1,
        totalUsed: 0,
        currentlyHeldInInventories: 1,
        totalCurrencySpent: 12,
        mostPopularItems: [],
      },
      activities: {
        totalStages: 1,
        totalActivities: 15,
        totalCompletions: 1,
        averageCompletionRatePercent: 3.3,
        maxCompletedBySingleStudent: 1,
        stageBreakdown: [],
      },
      ranks: { totalRanks: 0, assignedStudents: 1, distribution: [] },
      lives: {
        enabled: true,
        label: 'Hearts',
        maxLives: 3,
        startingLives: 3,
        averageLives: 2,
        studentsWithFullLives: 0,
        studentsWithZeroLives: 0,
        extraLivesPurchased: 0,
      },
    };
    const polish = await service.render({
      type: 'gamification',
      lang: ReportLang.Pl,
      model: richReport(),
      shop: shopReport(),
      statistics: stats,
    });
    const polishText = (await extract(polish)).text.replace(/\s+/g, ' ');
    expect(polishText).toContain('Statystyki grupy');
    expect(polishText).toContain('Odznaki');
    expect(polishText).toContain('3.3%');
    const english = await service.render({
      type: 'gamification',
      lang: ReportLang.En,
      model: emptyReport(GENERATED_AT),
      statistics: stats,
    });
    const englishText = (await extract(english)).text.replace(/\s+/g, ' ');
    expect(englishText).toContain('Group statistics');
    expect(englishText).toContain('Badges');
    expect(englishText).toContain('3.3%');
  });

  it('repeats the participant header on the next page', async () => {
    const buffer = await service.render({
      type: 'gamification',
      lang: ReportLang.Pl,
      model: crowdedReport(),
    });
    const extracted = await extract(buffer);
    expect(extracted.total).toBeGreaterThan(1);
    const pageTwo = extracted.pages[1] ?? '';
    expect(pageTwo).toContain('Imię');
    expect(pageTwo).toContain('Nazwisko');
    expect(pageTwo).toContain('Pseudonim');
  });

  it('renders an empty group in English with the Warsaw date', async () => {
    const buffer = await service.render({
      type: 'gamification',
      lang: ReportLang.En,
      model: emptyReport(WARSAW_MIDNIGHT),
    });
    expect(buffer.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    const box = mediaBox(buffer);
    expect(box.width).toBeGreaterThan(box.height);
    const extracted = await extract(buffer);
    const flat = extracted.text.replace(/\s+/g, ' ');
    expect(flat).toContain('14.12.2026');
    expect(flat).toContain('Page 1');
    expect(flat).toContain('Generated:');
    expect(flat).toContain('(UTC+');
    expect(flat).not.toContain('Filters: none');
    expect(flat).not.toContain('all 0 participants');
    expect(flat).not.toContain('Showing');
    expect((flat.match(/Page 1 of /g) ?? []).length).toBe(1);
  });

  it('keeps KPI rows unbreakable and omits a duplicate group name on the group report', () => {
    const document = buildReportDocument({
      type: 'gamification',
      lang: ReportLang.Pl,
      model: emptyReport(GENERATED_AT),
    });
    const content = document.content as Array<Record<string, unknown>>;
    const summary = content.find((node) => node.unbreakable === true);
    expect(summary).toBeDefined();
    const titleTexts = content
      .filter((node) => typeof node.text === 'string')
      .map((node) => String(node.text));
    expect(titleTexts[0]).toContain('Raport grupy: Pusta');
    expect(titleTexts).not.toContain('Pusta');
    expect(titleTexts.some((text) => text.startsWith('Wygenerowano:'))).toBe(true);
    const header = document.header as () => Record<string, unknown>;
    expect(header().columns).toBeUndefined();
    const footer = document.footer as (page: number, count: number) => Record<string, unknown>;
    expect(String(footer(1, 1).text)).toContain('Strona 1');
  });

  it('keeps Statystyki grupy with all three KPI rows in one unbreakable stack', () => {
    const document = buildReportDocument({
      type: 'gamification',
      lang: ReportLang.Pl,
      model: emptyReport(GENERATED_AT),
      statistics: statisticsFixture({ livesEnabled: false }),
    });
    const content = document.content as PdfDocNode[];
    const statsBlock = content.find((node) => (
      node.unbreakable === true
      && Array.isArray(node.stack)
      && collectPdfText(node).includes('Statystyki grupy')
    ));
    expect(statsBlock).toBeDefined();
    const statsText = collectPdfText(statsBlock);
    expect(statsText).toContain('Zapisani');
    expect(statsText).toContain('Zdobyte');
    expect(statsText).toContain('Odznaki');
    expect(statsText).toContain('Średni % zaliczeń');
    const kpiRows = (statsBlock?.stack ?? []).filter(isKpiRowNode);
    expect(kpiRows).toHaveLength(3);
    for (const row of kpiRows) {
      expect(row.unbreakable).toBe(true);
      expect(Array.isArray(row.stack)).toBe(true);
      expect(row.columns).toBeUndefined();
    }
  });

  it('wraps every KPI row, including Życia, in an unbreakable stack', () => {
    const document = buildReportDocument({
      type: 'gamification',
      lang: ReportLang.Pl,
      model: emptyReport(GENERATED_AT),
      statistics: statisticsFixture({ livesEnabled: false }),
    });
    const kpiRows = collectKpiRows(document.content);
    expect(kpiRows.length).toBeGreaterThanOrEqual(4);
    for (const row of kpiRows) {
      expect(row.unbreakable).toBe(true);
      expect(Array.isArray(row.stack)).toBe(true);
      expect(row.columns).toBeUndefined();
    }
    const livesRow = kpiRows.find((row) => collectPdfText(row).includes('Życia włączone'));
    expect(livesRow).toBeDefined();
  });

  it('keeps all four Życia KPI cells when lives are disabled', () => {
    const document = buildReportDocument({
      type: 'gamification',
      lang: ReportLang.Pl,
      model: emptyReport(GENERATED_AT),
      statistics: statisticsFixture({ livesEnabled: false }),
    });
    const text = collectPdfText(document.content);
    expect(text).toContain('Życia włączone');
    expect(text).toContain('nie');
    expect(text).toContain('Średnie życia');
    expect(text).toContain('Zero żyć');
    expect(text).toContain('Kupione extrażycia');
  });

  it('keeps the Odznaki subheading with its tier table', () => {
    const document = buildReportDocument({
      type: 'gamification',
      lang: ReportLang.Pl,
      model: emptyReport(GENERATED_AT),
      statistics: statisticsFixture({ livesEnabled: false }),
    });
    const content = document.content as PdfDocNode[];
    const badgesBlock = content.find((node) => (
      node.unbreakable === true
      && Array.isArray(node.stack)
      && collectPdfText(node).includes('Odznaki')
      && collectPdfText(node).includes('Poziom')
    ));
    expect(badgesBlock).toBeDefined();
  });

  it('renders a portrait participant PDF and the other report types', async () => {
    const participant = await service.render({
      type: REPORT_TYPE_PARTICIPANT,
      lang: ReportLang.Pl,
      model: completionModel(REPORT_TYPE_PARTICIPANT),
    });
    const box = mediaBox(participant);
    expect(box.height).toBeGreaterThan(box.width);
    const participantText = (await extract(participant)).text.replace(/\s+/g, ' ');
    expect(participantText).toContain('Imię: Żaneta');
    expect(participantText).toContain('Nazwisko: Łękawska-Śródka');
    expect(participantText).toContain('Pseudonim: Ż');
    expect(participantText).toContain('Podsumowanie');
    expect(participantText).toContain('Ranga');
    expect(participantText).toContain('Saldo');
    expect(participantText).toContain('Zdobyte');
    expect(participantText).toContain('Aktywności');
    expect(participantText).toContain('1/1 (100%)');
    expect(participantText).not.toContain('0% (0/0)');

    const completions = await service.render({
      type: REPORT_TYPE_COMPLETIONS,
      lang: ReportLang.En,
      model: completionModel(REPORT_TYPE_COMPLETIONS),
    });
    expect((await extract(completions)).text).toContain('Completions report');

    const shop = await service.render({
      type: REPORT_TYPE_SHOP,
      lang: ReportLang.Pl,
      model: shopReport(true),
    });
    const shopText = (await extract(shop)).text.replace(/\s+/g, ' ');
    expect(shopText).toContain('Eliksir');
    expect(shopText).toContain('Żaneta');
    expect(shopText).toContain('Imię');
  });

  it('labels the participant summary even when there are no activities', async () => {
    const empty = buildCompletionReport({
      generatedAt: GENERATED_AT,
      publicGroupId: 100007,
      groupName: 'Zażółć gęślą jaźń',
      scope: { type: REPORT_TYPE_PARTICIPANT, participant: { accountId: 1, name: 'Żaneta', surname: 'Łękawska-Śródka', nickname: 'Ż' } },
      students: [{ accountId: 1, name: 'Żaneta', surname: 'Łękawska-Śródka', nickname: 'Ż' }],
      stageActivities: [],
      completions: new Set(),
    });
    const pdf = await service.render({
      type: REPORT_TYPE_PARTICIPANT,
      lang: ReportLang.Pl,
      model: {
        ...empty,
        summary: {
          rank: null,
          balance: 0,
          earned: 0,
          activities: { completed: 0, total: 0, percent: 0 },
          badges: [],
          items: { owned: 0, purchased: 0, used: 0 },
        },
      },
    });
    const text = (await extract(pdf)).text.replace(/\s+/g, ' ');
    expect(text).toContain('Podsumowanie');
    expect(text).toContain('Ranga');
    expect(text).toContain('brak');
    expect(text).toContain('Aktywności');
    expect(text).toContain('0/0 (0%)');
    expect(text).toContain('Przedmioty (posiadane/kupione/użyte)');
    expect(text).toContain('Brak aktywności.');
    expect(text).not.toContain('0% (0/0)');
  });

  it('refuses a PDF of more than 2000 students and an unknown rank', async () => {
    const tooMany = {
      ...emptyReport(GENERATED_AT),
      students: Array.from({ length: REPORT_PDF_MAX_STUDENTS + 1 }, () => ({})),
    };
    await expect(service.render({
      type: 'gamification',
      lang: ReportLang.Pl,
      model: tooMany,
    })).rejects.toBeInstanceOf(PayloadTooLargeException);

    await expect(service.render({
      type: 'gamification',
      lang: ReportLang.Pl,
      model: emptyReport(GENERATED_AT),
      filters: { rankId: '4' },
    })).rejects.toBeInstanceOf(BadRequestException);
  });
});

/**
 * pdf-parse loads pdf.js, whose worker uses a dynamic import.
 * Jest's VM rejects that import, so extraction runs in a plain Node process.
 */
function extract(buffer: Buffer): { text: string; pages: string[]; total: number } {
  const result = spawnSync(process.execPath, ['-e', PDF_PARSE_SCRIPT], {
    input: buffer,
    maxBuffer: 20 * 1024 * 1024,
  });
  if (result.status !== 0) {
    throw new Error(result.stderr.toString() || 'pdf-parse failed');
  }
  return JSON.parse(result.stdout.toString()) as { text: string; pages: string[]; total: number };
}

const PDF_PARSE_SCRIPT = `
const { PDFParse } = require('pdf-parse');
const chunks = [];
process.stdin.on('data', (chunk) => chunks.push(chunk));
process.stdin.on('end', async () => {
  const parser = new PDFParse({ data: Buffer.concat(chunks) });
  try {
    const result = await parser.getText();
    process.stdout.write(JSON.stringify({
      text: result.text,
      pages: result.pages.map((page) => page.text),
      total: result.total,
    }));
  } finally {
    await parser.destroy();
  }
});
`;

function mediaBox(buffer: Buffer): { width: number; height: number } {
  const match = buffer.toString('latin1').match(/\/MediaBox\s*\[([^\]]+)\]/);
  if (match === null) {
    throw new Error('MediaBox missing');
  }
  const numbers = match[1].trim().split(/\s+/).map(Number);
  return { width: numbers[2] ?? 0, height: numbers[3] ?? 0 };
}

type PdfDocNode = {
  text?: unknown;
  unbreakable?: unknown;
  stack?: PdfDocNode[];
  columns?: unknown;
  table?: unknown;
};

function collectPdfText(node: unknown): string {
  if (typeof node === 'string') {
    return node;
  }
  if (Array.isArray(node)) {
    return node.map((item) => collectPdfText(item)).join(' ');
  }
  if (node === null || typeof node !== 'object') {
    return '';
  }
  return Object.values(node as Record<string, unknown>)
    .map((part) => collectPdfText(part))
    .join(' ');
}

function isKpiRowNode(node: PdfDocNode): boolean {
  if (node.unbreakable !== true || !Array.isArray(node.stack) || node.stack.length !== 1) {
    return false;
  }
  const inner = node.stack[0];
  return inner !== undefined && Array.isArray(inner.columns);
}

function collectKpiRows(node: unknown, found: PdfDocNode[] = []): PdfDocNode[] {
  if (Array.isArray(node)) {
    for (const item of node) {
      collectKpiRows(item, found);
    }
    return found;
  }
  if (node === null || typeof node !== 'object') {
    return found;
  }
  const record = node as PdfDocNode;
  if (isKpiRowNode(record)) {
    found.push(record);
  }
  collectKpiRows(record.stack, found);
  collectKpiRows(record.columns, found);
  return found;
}

function statisticsFixture(options: { livesEnabled: boolean }) {
  return {
    groupId: 100007,
    generatedAt: GENERATED_AT,
    currencyMeta: { name: 'Marchewki', emoji: null },
    members: { enrolledStudents: 2, activeLast7Days: 1, activeLast30Days: 2, postsPublished: 0 },
    currency: {
      totalEarned: 9,
      totalCurrentBalance: 3,
      totalSpent: 0,
      averageEarned: 4.5,
      averageBalance: 1.5,
      medianEarned: 4.5,
      maxCurrentBalance: 3,
      maxTotalEarned: 9,
    },
    badges: {
      totalAvailable: 1,
      totalEarned: 1,
      uniqueBadgesEarned: 1,
      studentsWithBadge: 1,
      averagePerStudent: 0.5,
      maxEarnedBySingleStudent: 1,
      byTier: [{
        tierId: 1,
        tierName: 'Zwykłe',
        defaultKey: 'common',
        color: null,
        availableCount: 1,
        earnedCount: 1,
      }],
      mostPopular: [],
    },
    shop: {
      publishedItems: 1,
      totalPurchased: 1,
      totalUsed: 0,
      currentlyHeldInInventories: 1,
      totalCurrencySpent: 12,
      mostPopularItems: [],
    },
    activities: {
      totalStages: 1,
      totalActivities: 15,
      totalCompletions: 1,
      averageCompletionRatePercent: 3.3,
      maxCompletedBySingleStudent: 1,
      stageBreakdown: [],
    },
    ranks: { totalRanks: 0, assignedStudents: 1, distribution: [] },
    lives: {
      enabled: options.livesEnabled,
      label: 'Hearts',
      maxLives: 3,
      startingLives: 3,
      averageLives: 0,
      studentsWithFullLives: 0,
      studentsWithZeroLives: 0,
      extraLivesPurchased: 0,
    },
  };
}

function emptyReport(generatedAt: string): GroupGamificationReport {
  return {
    generatedAt,
    group: {
      id: 100007,
      name: 'Pusta',
      currency: 'Marchewki',
      currencyEmoji: '⭐',
      livesEnabled: false,
      livesLabel: 'Życia',
    },
    activities: [],
    students: [],
  };
}

function richReport(): GroupGamificationReport {
  const activities: GroupReportActivityColumn[] = Array.from({ length: 15 }, (_, index) => ({
    id: index + 1,
    stageId: index < 8 ? 10 : 20,
    stageName: index < 8 ? 'Wstęp' : 'Dalej',
    name: `Zadanie ${index + 1}`,
    reward: index + 1,
    isVisible: true,
  }));
  return {
    generatedAt: GENERATED_AT,
    group: {
      id: 100007,
      name: 'Zażółć gęślą jaźń',
      currency: 'Marchewki',
      currencyEmoji: '⭐',
      livesEnabled: true,
      livesLabel: '❤️',
    },
    activities,
    students: [
      person({
        name: 'Żaneta',
        surname: 'Łękawska-Śródka',
        nickname: 'Ż 😀',
        email: 'zaneta@example.test',
        rank: { id: 3, name: 'Adept', requiredPoints: 10 },
        activities: {
          completed: 1,
          total: 15,
          items: activities.map((activity, index) => ({
            activityId: activity.id,
            status: index === 0 ? 'completed' : 'not_completed',
            completedAt: null,
            reward: activity.reward,
          })),
        },
        badges: [{ id: 1, name: LONG_NAME, rarity: 'common', isSecret: true }],
      }),
      person({
        accountId: 2,
        name: 'Jan',
        surname: 'Kowalski',
        activities: {
          completed: 15,
          total: 15,
          items: activities.map((activity) => ({
            activityId: activity.id,
            status: 'completed' as const,
            completedAt: null,
            reward: activity.reward,
          })),
        },
      }),
    ],
  };
}

function crowdedReport(): GroupGamificationReport {
  const activity: GroupReportActivityColumn = {
    id: 1,
    stageId: 10,
    stageName: 'Wstęp',
    name: 'Start',
    reward: 1,
    isVisible: true,
  };
  const students = Array.from({ length: 55 }, (_, index) => person({
    accountId: index + 1,
    name: `Osoba ${index + 1}`,
    surname: 'Test',
    activities: {
      completed: 0,
      total: 1,
      items: [{ activityId: 1, status: 'not_completed', completedAt: null, reward: 0 }],
    },
  }));
  return {
    ...emptyReport(GENERATED_AT),
    group: { ...emptyReport(GENERATED_AT).group, name: 'Tłum' },
    activities: [activity],
    students,
  };
}

function shopReport(withPurchases = false): GroupShopReport {
  return {
    generatedAt: GENERATED_AT,
    group: { id: 100007, name: 'Zażółć gęślą jaźń', shopOpen: true },
    items: [{
      itemId: 1,
      name: 'Eliksir',
      categories: ['Napoje'],
      isExtraLife: false,
      isPublished: true,
      listed: true,
      basePrice: 12,
      minPrice: 12,
      stockQuantity: 4,
      perStudentLimit: 1,
      purchasedCount: 1,
      usedCount: 0,
      ownedNow: 1,
      revenue: 12,
      buyers: 1,
      lastPurchaseAt: GENERATED_AT,
    }],
    totals: {
      purchases: 1,
      uses: 0,
      revenue: 12,
      distinctBuyers: 1,
      itemsListed: 1,
      itemsNeverBought: 0,
    },
    purchases: withPurchases
      ? [{ at: GENERATED_AT, accountId: 1, student: 'Żaneta', itemId: 1, itemName: 'Eliksir', price: 12 }]
      : undefined,
  };
}

function completionModel(type: typeof REPORT_TYPE_COMPLETIONS | typeof REPORT_TYPE_PARTICIPANT) {
  const built = buildCompletionReport({
    generatedAt: GENERATED_AT,
    publicGroupId: 100007,
    groupName: 'Zażółć gęślą jaźń',
    scope: { type: REPORT_TYPE_COMPLETIONS },
    students: [{ accountId: 1, name: 'Żaneta', surname: 'Łękawska-Śródka', nickname: 'Ż' }],
    stageActivities: [{ stageId: 1, stageName: 'Wstęp', activityId: 10, activityName: 'Start' }],
    completions: new Set(['1:10']),
  });
  if (type === REPORT_TYPE_PARTICIPANT) {
    const student = built.students[0];
    return {
      ...built,
      scope: {
        type: REPORT_TYPE_PARTICIPANT,
        participant: {
          accountId: student.accountId,
          name: student.name,
          surname: student.surname,
          nickname: student.nickname,
        },
      },
    };
  }
  return built;
}

function person(
  overrides: Partial<GroupReportStudent> & Pick<GroupReportStudent, 'name' | 'surname'>,
): GroupReportStudent {
  return {
    accountId: 1,
    nickname: '',
    email: 'osoba@example.test',
    rank: null,
    autoRank: true,
    currency: 3,
    totalEarned: 9,
    lives: 2,
    livesLost: 1,
    activities: { completed: 0, total: 0, items: [] },
    badges: [],
    items: { owned: [], purchased: [], usedHistory: [], purchasedCount: 0, usedCount: 0 },
    ...overrides,
  };
}
