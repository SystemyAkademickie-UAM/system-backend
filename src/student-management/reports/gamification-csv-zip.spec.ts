import { ZipStore } from '../../common/zip-store.util';
import { CSV_BOM, CSV_SEPARATOR } from '../csv.util';
import type {
  GroupGamificationReport,
  GroupShopReport,
} from '../group-gamification-report.types';
import { GroupGamificationReportService } from '../group-gamification-report.service';
import { buildGamificationCsvZip } from './gamification-csv-zip';
import type { GroupReportStatistics } from './group-report-statistics';
import { ReportLang } from './report-format';

const GENERATED_AT = '2026-12-14T12:00:00.000Z';
const ZIP_LOCAL_SIGNATURE = 0x04034b50;
const ZIP_CENTRAL_SIGNATURE = 0x02014b50;
const ZIP_EOCD_SIGNATURE = 0x06054b50;
const ZIP_LOCAL_HEADER_LENGTH = 30;
const ZIP_CENTRAL_HEADER_LENGTH = 46;
const ZIP_EOCD_LENGTH = 22;
const ZIP_LOCAL_TIME_OFFSET = 10;
const ZIP_LOCAL_DATE_OFFSET = 12;
const ZIP_CENTRAL_TIME_OFFSET = 12;
const ZIP_CENTRAL_DATE_OFFSET = 14;
const DOS_YEAR_BASE = 1980;
const WARSAW_TIME_ZONE = 'Europe/Warsaw';

function statisticsFixture(): GroupReportStatistics {
  return {
    groupId: 100007,
    generatedAt: GENERATED_AT,
    currencyMeta: { name: 'XP', emoji: null },
    members: { enrolledStudents: 2, activeLast7Days: 1, activeLast30Days: 2, postsPublished: 0 },
    currency: {
      totalEarned: 40,
      totalCurrentBalance: 20,
      totalSpent: 12,
      averageEarned: 20,
      averageBalance: 10,
      medianEarned: 20,
      maxCurrentBalance: 20,
      maxTotalEarned: 40,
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
      mostPopular: [{
        badgeId: 9,
        name: 'Star',
        isSecret: false,
        earnedCount: 1,
        sharePercent: 50,
      }],
    },
    shop: {
      publishedItems: 1,
      totalPurchased: 1,
      totalUsed: 0,
      currentlyHeldInInventories: 1,
      totalCurrencySpent: 12,
      mostPopularItems: [{ itemId: 4, name: 'Potion', isExtraLife: false, purchaseCount: 1 }],
    },
    activities: {
      totalStages: 1,
      totalActivities: 1,
      totalCompletions: 1,
      averageCompletionRatePercent: 50,
      maxCompletedBySingleStudent: 1,
      stageBreakdown: [{
        stageId: 1,
        name: 'Quest',
        activitiesCount: 1,
        completionsCount: 1,
        completionRatePercent: 50,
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
        sharePercent: 50,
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
  };
}

function reportFixture(): GroupGamificationReport {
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
      id: 1,
      stageId: 1,
      stageName: 'Quest',
      name: 'Walk',
      reward: 5,
      isVisible: true,
    }],
    students: [{
      accountId: 11,
      name: 'Jan',
      surname: 'Kowalski',
      nickname: 'J',
      email: 'jan@example.test',
      rank: { id: 3, name: 'Adventurer', requiredPoints: 10 },
      autoRank: true,
      currency: 20,
      totalEarned: 40,
      lives: 2,
      livesLost: 1,
      activities: {
        completed: 1,
        total: 1,
        items: [{ activityId: 1, status: 'completed', completedAt: GENERATED_AT, reward: 5 }],
      },
      badges: [{ id: 9, name: 'Star', rarity: 'rare', isSecret: false }],
      items: {
        owned: [{ itemId: 4, name: 'Potion', quantity: 2 }],
        purchased: [{ itemId: 4, name: 'Potion', price: 12, at: GENERATED_AT }],
        usedHistory: [],
        purchasedCount: 1,
        usedCount: 0,
      },
    }],
  };
}

function shopFixture(): GroupShopReport {
  return {
    generatedAt: GENERATED_AT,
    group: { id: 100007, name: 'Quest Group', shopOpen: true },
    items: [{
      itemId: 4,
      name: 'Potion',
      categories: ['Boosts'],
      isExtraLife: false,
      isPublished: true,
      listed: true,
      basePrice: 10,
      minPrice: 2,
      stockQuantity: 5,
      perStudentLimit: 1,
      purchasedCount: 1,
      usedCount: 0,
      ownedNow: 2,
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
  };
}

function buildZip(lang: ReportLang): Buffer {
  const service = Object.create(GroupGamificationReportService.prototype) as GroupGamificationReportService;
  return buildGamificationCsvZip({
    report: reportFixture(),
    shop: shopFixture(),
    statistics: statisticsFixture(),
    lang,
    renderParticipantsCsv: (report, csvLang) => service.renderGamificationCsv(report, csvLang),
    renderShopItemsCsv: (shop, csvLang) => service.renderShopCsv(shop, csvLang),
  });
}

function assertCsvEntry(zip: Buffer, name: string, expectedHeaderStart: string): void {
  const data = ZipStore.readEntry(zip, name);
  expect(data).not.toBeNull();
  const text = data!.toString('utf8');
  expect(text.startsWith(CSV_BOM)).toBe(true);
  expect(text).toContain(CSV_SEPARATOR);
  expect(text.replace(CSV_BOM, '').split('\r\n')[0]).toContain(expectedHeaderStart);
}

describe('buildGamificationCsvZip', () => {
  it('packs four Polish CSV files with BOM and semicolons', () => {
    const zip = buildZip(ReportLang.Pl);
    expect(ZipStore.listNames(zip)).toEqual([
      'uczestnicy.csv',
      'zaliczenia.csv',
      'sklep.csv',
      'statystyki.csv',
    ]);
    assertCsvEntry(zip, 'uczestnicy.csv', 'Imię');
    assertCsvEntry(zip, 'zaliczenia.csv', 'Imię');
    assertCsvEntry(zip, 'sklep.csv', 'Nazwa');
    assertCsvEntry(zip, 'statystyki.csv', 'Sekcja');
    const participants = ZipStore.readEntry(zip, 'uczestnicy.csv')!.toString('utf8');
    expect(participants.replace(CSV_BOM, '').split('\r\n')[0]).toMatch(/^Imię;Nazwisko;Pseudonim;/);
    expect(participants).toContain('Życia');
    const shop = ZipStore.readEntry(zip, 'sklep.csv')!.toString('utf8');
    expect(shop).not.toContain('IdPrzedmiotu');
    expect(shop).toContain('Tak');
    const stats = ZipStore.readEntry(zip, 'statystyki.csv')!.toString('utf8');
    expect(stats).toContain('Uczestnicy');
    expect(stats).toContain('Odznaki');
    expect(stats).not.toContain('Id grupy');
    expect(stats).toContain('(UTC+');
    expect(stats).toContain('Tak');
  });

  it('packs four English CSV files with English headers', () => {
    const zip = buildZip(ReportLang.En);
    expect(ZipStore.listNames(zip)).toEqual([
      'participants.csv',
      'completions.csv',
      'shop.csv',
      'statistics.csv',
    ]);
    assertCsvEntry(zip, 'participants.csv', 'First name');
    assertCsvEntry(zip, 'completions.csv', 'First name');
    assertCsvEntry(zip, 'shop.csv', 'Name');
    assertCsvEntry(zip, 'statistics.csv', 'Section');
    const participants = ZipStore.readEntry(zip, 'participants.csv')!.toString('utf8');
    expect(participants.replace(CSV_BOM, '').split('\r\n')[0]).toMatch(/^First name;Last name;Nickname;/);
    expect(participants).toContain('(purchased)');
    expect(participants).toContain('(used)');
    expect(participants).not.toContain('(kupione)');
    const shop = ZipStore.readEntry(zip, 'shop.csv')!.toString('utf8');
    expect(shop).not.toContain('ItemId');
    expect(shop).toContain('Yes');
    const stats = ZipStore.readEntry(zip, 'statistics.csv')!.toString('utf8');
    expect(stats).not.toContain('Group id');
    expect(stats).toContain('(UTC+');
    expect(stats).toContain('Yes');
  });

  it('omits the lives column when lives are disabled', () => {
    const service = Object.create(GroupGamificationReportService.prototype) as GroupGamificationReportService;
    const zip = buildGamificationCsvZip({
      report: { ...reportFixture(), group: { ...reportFixture().group, livesEnabled: false } },
      shop: shopFixture(),
      statistics: statisticsFixture(),
      lang: ReportLang.Pl,
      renderParticipantsCsv: (report, csvLang) => service.renderGamificationCsv(report, csvLang),
      renderShopItemsCsv: (shop, csvLang) => service.renderShopCsv(shop, csvLang),
    });
    const header = ZipStore.readEntry(zip, 'uczestnicy.csv')!.toString('utf8').replace(CSV_BOM, '').split('\r\n')[0];
    expect(header).not.toContain('Życia');
  });

  it('writes the report generation time into every ZIP entry header', () => {
    const zip = buildZip(ReportLang.Pl);
    const expected = warsawDosDateTime(GENERATED_AT);
    const stamps = readZipDosStamps(zip);
    expect(stamps).toHaveLength(4);
    for (const stamp of stamps) {
      expect(stamp.localTime).toBe(expected.dosTime);
      expect(stamp.localDate).toBe(expected.dosDate);
      expect(stamp.centralTime).toBe(expected.dosTime);
      expect(stamp.centralDate).toBe(expected.dosDate);
      expect(stamp.localTime).not.toBe(0);
      expect(stamp.localDate).not.toBe(0);
    }
  });
});

function warsawDosDateTime(iso: string): { dosTime: number; dosDate: number } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: WARSAW_TIME_ZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    })
      .formatToParts(new Date(iso))
      .map((part) => [part.type, Number(part.value)]),
  );
  const year = parts.year ?? DOS_YEAR_BASE;
  const month = parts.month ?? 1;
  const day = parts.day ?? 1;
  const hour = parts.hour ?? 0;
  const minute = parts.minute ?? 0;
  const second = parts.second ?? 0;
  return {
    dosTime: ((hour & 0x1f) << 11) | ((minute & 0x3f) << 5) | (Math.floor(second / 2) & 0x1f),
    dosDate: (((year - DOS_YEAR_BASE) & 0x7f) << 9) | ((month & 0x0f) << 5) | (day & 0x1f),
  };
}

function readZipDosStamps(zip: Buffer): Array<{
  localTime: number;
  localDate: number;
  centralTime: number;
  centralDate: number;
}> {
  const eocdOffset = findEocdOffset(zip);
  const entryCount = zip.readUInt16LE(eocdOffset + 10);
  let centralCursor = zip.readUInt32LE(eocdOffset + 16);
  const stamps = [];
  for (let i = 0; i < entryCount; i += 1) {
    if (zip.readUInt32LE(centralCursor) !== ZIP_CENTRAL_SIGNATURE) {
      throw new Error('Invalid zip central directory');
    }
    const nameLength = zip.readUInt16LE(centralCursor + 28);
    const extraLength = zip.readUInt16LE(centralCursor + 30);
    const commentLength = zip.readUInt16LE(centralCursor + 32);
    const localOffset = zip.readUInt32LE(centralCursor + 42);
    if (zip.readUInt32LE(localOffset) !== ZIP_LOCAL_SIGNATURE) {
      throw new Error('Invalid zip local header');
    }
    stamps.push({
      localTime: zip.readUInt16LE(localOffset + ZIP_LOCAL_TIME_OFFSET),
      localDate: zip.readUInt16LE(localOffset + ZIP_LOCAL_DATE_OFFSET),
      centralTime: zip.readUInt16LE(centralCursor + ZIP_CENTRAL_TIME_OFFSET),
      centralDate: zip.readUInt16LE(centralCursor + ZIP_CENTRAL_DATE_OFFSET),
    });
    centralCursor += ZIP_CENTRAL_HEADER_LENGTH + nameLength + extraLength + commentLength;
  }
  return stamps;
}

function findEocdOffset(zip: Buffer): number {
  for (let i = zip.length - ZIP_EOCD_LENGTH; i >= 0; i -= 1) {
    if (zip.readUInt32LE(i) === ZIP_EOCD_SIGNATURE) {
      return i;
    }
  }
  throw new Error('Zip end of central directory not found');
}
