import type {
  GroupGamificationReport,
  GroupReportActivityColumn,
  GroupReportBadge,
  GroupReportOwnedItem,
  GroupReportPurchaseEvent,
  GroupReportStudent,
  GroupReportStudentActivity,
  GroupReportUseEvent,
  GroupShopPurchaseLogEntry,
  GroupShopReport,
  GroupShopReportItem,
} from './group-gamification-report.types';

const GAMIFICATION_ROOT_KEYS = ['generatedAt', 'group', 'activities', 'students'] as const;
const GAMIFICATION_GROUP_KEYS = [
  'id',
  'name',
  'currency',
  'currencyEmoji',
  'livesEnabled',
  'livesLabel',
] as const;
const ACTIVITY_COLUMN_KEYS = ['id', 'stageId', 'stageName', 'name', 'reward', 'isVisible'] as const;
const STUDENT_KEYS = [
  'accountId',
  'name',
  'surname',
  'nickname',
  'email',
  'rank',
  'autoRank',
  'currency',
  'totalEarned',
  'lives',
  'livesLost',
  'activities',
  'badges',
  'items',
] as const;
const STUDENT_ACTIVITY_KEYS = ['activityId', 'status', 'completedAt', 'reward'] as const;
const BADGE_KEYS = ['id', 'name', 'rarity', 'isSecret'] as const;
const OWNED_ITEM_KEYS = ['itemId', 'name', 'quantity'] as const;
const PURCHASE_EVENT_KEYS = ['itemId', 'name', 'price', 'at'] as const;
const USE_EVENT_KEYS = ['itemId', 'name', 'at'] as const;
const STUDENT_ITEMS_KEYS = ['owned', 'purchased', 'usedHistory', 'purchasedCount', 'usedCount'] as const;
const RANK_KEYS = ['id', 'name', 'requiredPoints'] as const;

const SHOP_ROOT_KEYS = ['generatedAt', 'group', 'items', 'totals', 'purchases'] as const;
const SHOP_GROUP_KEYS = ['id', 'name', 'shopOpen'] as const;
const SHOP_ITEM_KEYS = [
  'itemId',
  'name',
  'categories',
  'isExtraLife',
  'isPublished',
  'listed',
  'basePrice',
  'minPrice',
  'stockQuantity',
  'perStudentLimit',
  'purchasedCount',
  'usedCount',
  'ownedNow',
  'revenue',
  'buyers',
  'lastPurchaseAt',
] as const;
const SHOP_TOTALS_KEYS = [
  'purchases',
  'uses',
  'revenue',
  'distinctBuyers',
  'itemsListed',
  'itemsNeverBought',
] as const;
const SHOP_PURCHASE_LOG_KEYS = ['at', 'accountId', 'student', 'itemId', 'itemName', 'price'] as const;

function keysOf(value: object): string[] {
  return Object.keys(value).sort();
}

function sorted(keys: readonly string[]): string[] {
  return [...keys].sort();
}

describe('Group report JSON contract', () => {
  it('freezes GroupGamificationReport key sets', () => {
    const activity: GroupReportStudentActivity = {
      activityId: 1,
      status: 'completed',
      completedAt: '2026-12-01T10:00:00.000Z',
      reward: 5,
    };
    const badge: GroupReportBadge = { id: 9, name: 'Secret Star', rarity: 'rare', isSecret: true };
    const owned: GroupReportOwnedItem = { itemId: 4, name: 'Potion', quantity: 2 };
    const purchased: GroupReportPurchaseEvent = {
      itemId: 4,
      name: 'Potion',
      price: 12,
      at: '2026-12-02T10:00:00.000Z',
    };
    const used: GroupReportUseEvent = { itemId: 4, name: 'Potion', at: '2026-12-03T10:00:00.000Z' };
    const column: GroupReportActivityColumn = {
      id: 1,
      stageId: 1,
      stageName: 'Quest',
      name: 'Walk',
      reward: 5,
      isVisible: false,
    };
    const student: GroupReportStudent = {
      accountId: 11,
      name: 'Jan',
      surname: 'Kowalski',
      nickname: 'J',
      email: 'jan@example.test',
      rank: { id: 3, name: 'Adventurer', requiredPoints: 10 },
      autoRank: true,
      currency: 0,
      totalEarned: 0,
      lives: 3,
      livesLost: 0,
      activities: { completed: 1, total: 1, items: [activity] },
      badges: [badge],
      items: {
        owned: [owned],
        purchased: [purchased],
        usedHistory: [used],
        purchasedCount: 1,
        usedCount: 1,
      },
    };
    const report: GroupGamificationReport = {
      generatedAt: '2026-12-10T18:00:00.000Z',
      group: {
        id: 100007,
        name: 'Quest Group',
        currency: 'XP',
        currencyEmoji: 'star',
        livesEnabled: true,
        livesLabel: 'Hearts',
      },
      activities: [column],
      students: [student],
    };

    expect(keysOf(report)).toEqual(sorted(GAMIFICATION_ROOT_KEYS));
    expect(keysOf(report.group)).toEqual(sorted(GAMIFICATION_GROUP_KEYS));
    expect(keysOf(column)).toEqual(sorted(ACTIVITY_COLUMN_KEYS));
    expect(keysOf(student)).toEqual(sorted(STUDENT_KEYS));
    expect(student.rank === null ? [] : keysOf(student.rank)).toEqual(sorted(RANK_KEYS));
    expect(keysOf(student.activities)).toEqual(sorted(['completed', 'total', 'items']));
    expect(keysOf(activity)).toEqual(sorted(STUDENT_ACTIVITY_KEYS));
    expect(keysOf(badge)).toEqual(sorted(BADGE_KEYS));
    expect(keysOf(student.items)).toEqual(sorted(STUDENT_ITEMS_KEYS));
    expect(keysOf(owned)).toEqual(sorted(OWNED_ITEM_KEYS));
    expect(keysOf(purchased)).toEqual(sorted(PURCHASE_EVENT_KEYS));
    expect(keysOf(used)).toEqual(sorted(USE_EVENT_KEYS));
  });

  it('freezes GroupShopReport key sets including optional purchases', () => {
    const item: GroupShopReportItem = {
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
      usedCount: 1,
      ownedNow: 2,
      revenue: 12,
      buyers: 1,
      lastPurchaseAt: '2026-12-02T10:00:00.000Z',
    };
    const purchase: GroupShopPurchaseLogEntry = {
      at: '2026-12-02T10:00:00.000Z',
      accountId: 11,
      student: 'Kowalski Jan',
      itemId: 4,
      itemName: 'Potion',
      price: 12,
    };
    const report: GroupShopReport = {
      generatedAt: '2026-12-10T18:00:00.000Z',
      group: { id: 100007, name: 'Quest Group', shopOpen: true },
      items: [item],
      totals: {
        purchases: 1,
        uses: 1,
        revenue: 12,
        distinctBuyers: 1,
        itemsListed: 1,
        itemsNeverBought: 0,
      },
      purchases: [purchase],
    };

    expect(keysOf(report)).toEqual(sorted(SHOP_ROOT_KEYS));
    expect(keysOf(report.group)).toEqual(sorted(SHOP_GROUP_KEYS));
    expect(keysOf(item)).toEqual(sorted(SHOP_ITEM_KEYS));
    expect(keysOf(report.totals)).toEqual(sorted(SHOP_TOTALS_KEYS));
    expect(keysOf(purchase)).toEqual(sorted(SHOP_PURCHASE_LOG_KEYS));

    const summary: GroupShopReport = {
      generatedAt: report.generatedAt,
      group: report.group,
      items: report.items,
      totals: report.totals,
    };
    expect(keysOf(summary)).toEqual(sorted(['generatedAt', 'group', 'items', 'totals']));
  });
});
