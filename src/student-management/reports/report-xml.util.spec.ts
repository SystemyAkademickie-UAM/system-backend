import { NotImplementedException } from '@nestjs/common';

import { REPORT_PRETTY_INDENT_SPACES } from '../../constants/group-report-constants';
import type { GroupGamificationReport, GroupShopReport } from '../group-gamification-report.types';
import { buildCompletionReport } from './completion-report.model';
import type { CompletionMatrixReport } from './completion-report.types';
import { renderReport } from './render-report';
import { ReportFormat, ReportLang } from './report-format';
import {
  REPORT_TYPE_COMPLETIONS,
  REPORT_TYPE_GAMIFICATION,
  REPORT_TYPE_PARTICIPANT,
  REPORT_TYPE_SHOP,
  REPORT_TYPE_STAGE,
} from './report-types';
import { serializeReportXml, XML_ARRAY_ITEM_ELEMENT } from './report-xml.util';

const GENERATED_AT = '2026-12-14T12:00:00.000Z';
const STUDENT_NAME = 'Łukasz "Ala" <b> & Co';

interface XmlElement {
  name: string;
  attrs: Record<string, string>;
  children: XmlElement[];
  text: string;
}

describe('report XML serializer', () => {
  it('escapes a student name and drops characters that are illegal in XML 1.0', () => {
    const dirty = `${STUDENT_NAME}\u0000\u0001\u0008\u000B\u000C\u000E\u001F\uFFFE\uFFFF\uD800\u0001\uDC00`;
    const report = completionReport(dirty);
    const xml = serializeReportXml(REPORT_TYPE_COMPLETIONS, report);
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(xml.charCodeAt(0)).not.toBe(0xfeff);
    expect(xml).toContain('Łukasz &quot;Ala&quot; &lt;b&gt; &amp; Co');
    expect(xml).not.toContain('<b>');
    expect(xml).not.toContain('& Co');
    const root = parseReportXml(xml);
    const surname = findPath(root, ['students', 'student', 'surname']);
    expect(surname.text).toBe(STUDENT_NAME);
  });

  it('keeps a valid surrogate pair and drops a lone surrogate', () => {
    const report = completionReport('A\uD83D\uDE00B\uD800C');
    const xml = serializeReportXml(REPORT_TYPE_COMPLETIONS, report);
    const surname = findPath(parseReportXml(xml), ['students', 'student', 'surname']);
    expect(surname.text).toBe('A\uD83D\uDE00BC');
  });

  it('writes null as an empty nil element and nests arrays', () => {
    const xml = serializeReportXml(REPORT_TYPE_GAMIFICATION, gamificationReport());
    const root = parseReportXml(xml);
    const rank = findPath(root, ['students', 'student', 'rank']);
    expect(rank.attrs.nil).toBe('true');
    expect(rank.children).toHaveLength(0);
    expect(rank.text).toBe('');
    const category = findPath(root, ['students', 'student', 'items', 'owned', 'item', 'name']);
    expect(category.text).toBe('Potion');
    const badge = findPath(root, ['students', 'student', 'badges', 'badge', 'name']);
    expect(badge.text).toBe('Secret & Star');
  });

  it.each([
    [REPORT_TYPE_GAMIFICATION, gamificationReport()],
    [REPORT_TYPE_SHOP, shopReport()],
    [REPORT_TYPE_COMPLETIONS, completionReport(STUDENT_NAME)],
    [REPORT_TYPE_STAGE, stageReport()],
    [REPORT_TYPE_PARTICIPANT, participantReport()],
  ])('is well formed and mirrors every JSON field for %s', (type, model) => {
    const before = JSON.stringify(model);
    const xml = serializeReportXml(type, model);
    expect(JSON.stringify(model)).toBe(before);
    if (!('schemaVersion' in model)) {
      expect(model).not.toHaveProperty('schemaVersion');
    }
    const root = parseReportXml(xml);
    expect(root.name).toBe('report');
    expect(root.attrs.type).toBe(type);
    expect(root.attrs.schemaVersion).toBe('1');
    expect(root.attrs.generatedAt).toBe(GENERATED_AT);
    expectJsonMatchesXml(model, root);
  });

  it('serializes statistics arrays on a gamification download payload', () => {
    const xml = serializeReportXml(REPORT_TYPE_GAMIFICATION, {
      ...gamificationReport(),
      shop: shopReport(),
      statistics: {
        groupId: 100007,
        generatedAt: GENERATED_AT,
        currencyMeta: { name: 'XP', emoji: null },
        members: { enrolledStudents: 1, activeLast7Days: 1, activeLast30Days: 1, postsPublished: 0 },
        currency: {
          totalEarned: 1,
          totalCurrentBalance: 1,
          totalSpent: 0,
          averageEarned: 1,
          averageBalance: 1,
          medianEarned: 1,
          maxCurrentBalance: 1,
          maxTotalEarned: 1,
        },
        badges: {
          totalAvailable: 1,
          totalEarned: 1,
          uniqueBadgesEarned: 1,
          studentsWithBadge: 1,
          averagePerStudent: 1,
          maxEarnedBySingleStudent: 1,
          byTier: [{
            tierId: 1,
            tierName: 'Zwykłe',
            defaultKey: 'common',
            color: null,
            availableCount: 1,
            earnedCount: 1,
          }],
          mostPopular: [{
            badgeId: 9,
            name: 'Star',
            isSecret: false,
            earnedCount: 1,
            sharePercent: 100,
          }],
        },
        shop: {
          publishedItems: 1,
          totalPurchased: 1,
          totalUsed: 0,
          currentlyHeldInInventories: 1,
          totalCurrencySpent: 12,
          mostPopularItems: [{
            itemId: 4,
            name: 'Potion',
            isExtraLife: false,
            purchaseCount: 1,
          }],
        },
        activities: {
          totalStages: 1,
          totalActivities: 1,
          totalCompletions: 1,
          averageCompletionRatePercent: 100,
          maxCompletedBySingleStudent: 1,
          stageBreakdown: [{
            stageId: 1,
            name: 'Quest',
            activitiesCount: 1,
            completionsCount: 1,
            completionRatePercent: 100,
          }],
        },
        ranks: {
          totalRanks: 1,
          assignedStudents: 1,
          distribution: [{
            rankId: 3,
            name: 'Adventurer',
            requiredPoints: 10,
            studentsCount: 1,
            sharePercent: 100,
          }],
        },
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
      },
    });
    expect(xml).toContain('<badgeTier>');
    expect(xml).toContain('<popularBadge>');
    expect(xml).toContain('<popularItem>');
    expect(xml).toContain('<stageBreakdown>');
    expect(xml).toContain('<rankShare>');
    expect(() => serializeReportXml(REPORT_TYPE_GAMIFICATION, {
      leftover: [{ id: 1 }],
    })).toThrow('No XML item element for array "leftover"');
  });

  it('omits an undefined shop purchase log', () => {
    const report = shopReport();
    delete (report as { purchases?: unknown }).purchases;
    const xml = serializeReportXml(REPORT_TYPE_SHOP, report);
    expect(xml).not.toContain('<purchase>');
    expectJsonMatchesXml(report, parseReportXml(xml));
  });
});

describe('renderReport', () => {
  const model = completionReport('Jan');

  it('returns inline JSON unless download=1, which pretty-prints an attachment', () => {
    const inline = renderReport(REPORT_TYPE_COMPLETIONS, model, ReportFormat.Json, {
      publicGroupId: 100007,
      lang: ReportLang.Pl,
      download: false,
    });
    expect(inline.attachment).toBe(false);
    expect(inline.body).toBe(model);
    const downloaded = renderReport(REPORT_TYPE_COMPLETIONS, model, ReportFormat.Json, {
      publicGroupId: 100007,
      lang: ReportLang.En,
      download: true,
    });
    expect(downloaded.attachment).toBe(true);
    expect(downloaded.filename).toBe('report-completions-grupa-a-b-2026-12-14.json');
    expect(downloaded.body).toBe(JSON.stringify(model, null, REPORT_PRETTY_INDENT_SPACES));
  });

  it('always attaches CSV and XML, and rejects PDF until it is implemented', () => {
    const csv = renderReport(REPORT_TYPE_COMPLETIONS, model, ReportFormat.Csv, {
      publicGroupId: 100007,
      lang: ReportLang.Pl,
      download: false,
    });
    expect(csv.attachment).toBe(true);
    expect(csv.contentType).toBe('text/csv; charset=utf-8');
    expect(String(csv.body).startsWith('\uFEFF')).toBe(true);
    const xml = renderReport(REPORT_TYPE_STAGE, stageReport(), ReportFormat.Xml, {
      publicGroupId: 100007,
      lang: ReportLang.Pl,
      download: false,
    });
    expect(xml.attachment).toBe(true);
    expect(xml.filename).toBe('raport-etap-etap-grupa-a-b-2026-12-14.xml');
    expect(xml.contentType).toBe('application/xml; charset=utf-8');
    expect(() => renderReport(REPORT_TYPE_GAMIFICATION, gamificationReport(), ReportFormat.Pdf, {
      publicGroupId: 100007,
      lang: ReportLang.Pl,
      download: false,
    })).toThrow(NotImplementedException);
  });

  it('uses the caller CSV renderer for gamification and shop', () => {
    const gamification = renderReport(REPORT_TYPE_GAMIFICATION, gamificationReport(), ReportFormat.Csv, {
      publicGroupId: 100007,
      lang: ReportLang.Pl,
      download: false,
      renderCsv: () => 'wide-csv',
    });
    expect(gamification.body).toBe('wide-csv');
    expect(gamification.filename).toBe('raport-grupa-quest-group-2026-12-14.csv');
    const shop = renderReport(REPORT_TYPE_SHOP, shopReport(), ReportFormat.Csv, {
      publicGroupId: 100007,
      lang: ReportLang.Pl,
      download: true,
      renderCsv: () => 'shop-csv',
    });
    expect(shop.filename).toBe('raport-sklep-quest-group-2026-12-14.csv');
  });
});

function expectJsonMatchesXml(value: unknown, element: XmlElement): void {
  if (value === null || typeof value !== 'object') {
    throw new Error('report root must be an object');
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).filter((key) => record[key] !== undefined);
  expect(element.children.map((child) => child.name)).toEqual(keys);
  element.children.forEach((child) => {
    expectValue(record[child.name], child, child.name);
  });
}

function expectValue(value: unknown, element: XmlElement, key: string): void {
  if (value === null) {
    expect(element.attrs.nil).toBe('true');
    expect(element.children).toHaveLength(0);
    expect(element.text).toBe('');
    return;
  }
  if (Array.isArray(value)) {
    const itemName = XML_ARRAY_ITEM_ELEMENT[key];
    expect(itemName).toBeDefined();
    expect(element.children).toHaveLength(value.length);
    element.children.forEach((child, index) => {
      expect(child.name).toBe(itemName);
      expectValue(value[index], child, child.name);
    });
    return;
  }
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record).filter((childKey) => record[childKey] !== undefined);
    expect(element.children.map((child) => child.name)).toEqual(keys);
    element.children.forEach((child) => {
      expectValue(record[child.name], child, child.name);
    });
    return;
  }
  expect(element.children).toHaveLength(0);
  expect(element.text).toBe(String(value));
  expect(element.attrs.nil).toBeUndefined();
}

function findPath(root: XmlElement, names: string[]): XmlElement {
  let current = root;
  for (const name of names) {
    const next = current.children.find((child) => child.name === name);
    if (next === undefined) {
      throw new Error(`missing <${name}> under <${current.name}>`);
    }
    current = next;
  }
  return current;
}

function parseReportXml(xml: string): XmlElement {
  expect(xml.includes('\uFEFF')).toBe(false);
  const source = xml.replace(/^<\?xml[^?]*\?>\s*/, '');
  let index = 0;

  function readEntity(): string {
    const semi = source.indexOf(';', index);
    if (semi < 0) {
      throw new Error('unterminated entity');
    }
    const token = source.slice(index, semi + 1);
    index = semi + 1;
    switch (token) {
      case '&amp;':
        return '&';
      case '&lt;':
        return '<';
      case '&gt;':
        return '>';
      case '&quot;':
        return '"';
      case '&apos;':
        return "'";
      default:
        throw new Error(`unexpected entity ${token}`);
    }
  }

  function parseElement(): XmlElement {
    while (index < source.length && /\s/.test(source[index])) {
      index += 1;
    }
    if (source[index] !== '<') {
      throw new Error(`expected tag at ${index}`);
    }
    index += 1;
    if (source[index] === '/' || source[index] === '?' || source[index] === '!') {
      throw new Error(`unexpected markup at ${index}`);
    }
    let name = '';
    while (index < source.length && /[A-Za-z0-9_]/.test(source[index])) {
      name += source[index];
      index += 1;
    }
    if (name.length === 0) {
      throw new Error('missing element name');
    }
    const attrs: Record<string, string> = {};
    while (index < source.length && source[index] !== '>' && source[index] !== '/') {
      while (index < source.length && /\s/.test(source[index])) {
        index += 1;
      }
      if (source[index] === '>' || source[index] === '/') {
        break;
      }
      let attr = '';
      while (index < source.length && /[A-Za-z0-9_]/.test(source[index])) {
        attr += source[index];
        index += 1;
      }
      if (source[index] !== '=') {
        throw new Error(`expected = after ${attr}`);
      }
      index += 1;
      const quote = source[index];
      if (quote !== '"' && quote !== "'") {
        throw new Error('expected quoted attribute');
      }
      index += 1;
      let attrValue = '';
      while (index < source.length && source[index] !== quote) {
        if (source[index] === '&') {
          attrValue += readEntity();
        } else {
          attrValue += source[index];
          index += 1;
        }
      }
      if (source[index] !== quote) {
        throw new Error('unterminated attribute');
      }
      index += 1;
      attrs[attr] = attrValue;
    }
    if (source[index] === '/' && source[index + 1] === '>') {
      index += 2;
      return { name, attrs, children: [], text: '' };
    }
    if (source[index] !== '>') {
      throw new Error(`expected > after ${name}`);
    }
    index += 1;
    let text = '';
    const children: XmlElement[] = [];
    while (index < source.length) {
      if (source.startsWith('</', index)) {
        index += 2;
        if (!source.startsWith(name, index)) {
          throw new Error(`closing tag does not match ${name}`);
        }
        index += name.length;
        if (source[index] !== '>') {
          throw new Error(`expected > after </${name}`);
        }
        index += 1;
        if (children.length > 0 && text.trim() !== '') {
          throw new Error(`mixed content in ${name}`);
        }
        return {
          name,
          attrs,
          children,
          text: children.length > 0 ? '' : text,
        };
      }
      if (source[index] === '<') {
        children.push(parseElement());
        continue;
      }
      if (source[index] === '&') {
        text += readEntity();
        continue;
      }
      text += source[index];
      index += 1;
    }
    throw new Error(`unclosed ${name}`);
  }

  const root = parseElement();
  while (index < source.length && /\s/.test(source[index])) {
    index += 1;
  }
  if (index !== source.length) {
    throw new Error(`trailing content at ${index}`);
  }
  return root;
}

function completionReport(surname: string): CompletionMatrixReport {
  return buildCompletionReport({
    generatedAt: GENERATED_AT,
    publicGroupId: 100007,
    groupName: 'Grupa "A" & B',
    scope: { type: REPORT_TYPE_COMPLETIONS },
    students: [{ accountId: 11, name: 'Ala', surname, nickname: "O'Hara" }],
    stageActivities: [{ stageId: 1, stageName: 'Etap', activityId: 10, activityName: 'Zadanie' }],
    completions: new Set(['11:10']),
  });
}

function stageReport(): CompletionMatrixReport {
  const report = completionReport('Nowak');
  return {
    ...report,
    scope: { type: REPORT_TYPE_STAGE, stage: { id: 1, name: 'Etap' } },
  };
}

function participantReport(): CompletionMatrixReport {
  const report = completionReport('Nowak');
  const student = report.students[0];
  return {
    ...report,
    scope: {
      type: REPORT_TYPE_PARTICIPANT,
      participant: {
        accountId: student.accountId,
        name: student.name,
        surname: student.surname,
        nickname: student.nickname,
      },
    },
    summary: {
      rank: { id: 3, name: 'Adventurer' },
      balance: 20,
      earned: 40,
      activities: { completed: 1, total: 1, percent: 100 },
      badges: [{ id: 9, name: 'Star & Co', isSecret: true }],
      items: { owned: 2, purchased: 1, used: 0 },
    },
  };
}

function gamificationReport(): GroupGamificationReport {
  return {
    generatedAt: GENERATED_AT,
    group: {
      id: 100007,
      name: 'Quest Group',
      currency: 'XP',
      currencyEmoji: 'star',
      livesEnabled: true,
      livesLabel: 'Hearts',
    },
    activities: [{
      id: 10,
      stageId: 1,
      stageName: 'Etap',
      name: 'Zadanie',
      reward: 5,
      isVisible: false,
    }],
    students: [{
      accountId: 11,
      name: 'Ala',
      surname: 'Nowak',
      nickname: 'A',
      email: 'ala@example.test',
      rank: null,
      autoRank: true,
      currency: 0,
      totalEarned: 4,
      lives: 3,
      livesLost: 1,
      activities: {
        completed: 1,
        total: 1,
        items: [{
          activityId: 10,
          status: 'completed',
          completedAt: null,
          reward: 5,
        }],
      },
      badges: [{ id: 9, name: 'Secret & Star', rarity: 'rare', isSecret: true }],
      items: {
        owned: [{ itemId: 4, name: 'Potion', quantity: 2 }],
        purchased: [{ itemId: 4, name: 'Potion', price: 12, at: GENERATED_AT }],
        usedHistory: [{ itemId: null, name: 'Potion', at: GENERATED_AT }],
        purchasedCount: 1,
        usedCount: 1,
      },
    }],
  };
}

function shopReport(): GroupShopReport {
  return {
    generatedAt: GENERATED_AT,
    group: { id: 100007, name: 'Quest Group', shopOpen: false },
    items: [{
      itemId: null,
      name: 'Deleted Hat',
      categories: ['Boosts', 'A & B'],
      isExtraLife: false,
      isPublished: true,
      listed: false,
      basePrice: null,
      minPrice: null,
      stockQuantity: null,
      perStudentLimit: null,
      purchasedCount: 1,
      usedCount: 0,
      ownedNow: 0,
      revenue: 7,
      buyers: 1,
      lastPurchaseAt: null,
    }],
    totals: {
      purchases: 1,
      uses: 0,
      revenue: 7,
      distinctBuyers: 1,
      itemsListed: 0,
      itemsNeverBought: 0,
    },
    purchases: [{
      at: GENERATED_AT,
      accountId: 11,
      student: 'Nowak Ala',
      itemId: null,
      itemName: 'Deleted Hat',
      price: 7,
    }],
  };
}
