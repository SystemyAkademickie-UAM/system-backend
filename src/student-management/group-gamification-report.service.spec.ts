import { BadRequestException, ForbiddenException, NotFoundException, ParseEnumPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import type { Request } from 'express';
import { DataSource } from 'typeorm';

import { GroupAuthorizationService } from '../groups/group-authorization.service';
import { GroupGamificationReportService } from './group-gamification-report.service';
import { GroupReportFormat } from './group-report-format';
import { ReportLang } from './reports/report-format';

const GROUP_ID = 7;
const PUBLIC_GROUP_ID = 100007;
const GENERATED_AT = '2026-12-10T18:00:00.000Z';
const COMPLETED_AT = '2026-12-01T10:00:00.000Z';
const PURCHASED_AT = '2026-12-02T10:00:00.000Z';
const USED_AT = '2026-12-03T10:00:00.000Z';
const MALFORMED_AT = '2026-12-04T10:00:00.000Z';
const EXTRA_LIFE_AT = '2026-12-05T10:00:00.000Z';
const STUDENT_COUNT_FOR_QUERY_TEST = 50;

function groupRow() {
  return {
    id: GROUP_ID,
    name: 'Quest Group',
    currency: 'XP',
    currencyEmoji: 'star',
    livesEnabled: true,
    livesLabel: 'Hearts',
    startingLives: 4,
    shopOpen: true,
  };
}

function students() {
  return [
    {
      accountId: 11,
      name: 'Jan',
      surname: 'Kowalski',
      nickname: 'J',
      email: 'jan@example.test',
      currency: 20,
      totalEarned: 40,
      lives: 2,
      autoRankEnabled: true,
      rankId: 3,
      rankName: 'Adventurer',
      requiredPoints: 10,
      hasStats: true,
    },
    {
      accountId: 12,
      name: 'An;na',
      surname: 'Nowak',
      nickname: '=cmd',
      email: 'anna@example.test',
      currency: null,
      totalEarned: null,
      lives: null,
      autoRankEnabled: null,
      rankId: null,
      rankName: null,
      requiredPoints: null,
      hasStats: false,
    },
  ];
}

function activities() {
  return [
    { id: 1, stageId: 1, stageName: 'Quest', name: 'Walk', reward: 5, isVisible: true },
    { id: 2, stageId: 1, stageName: 'Quest', name: 'Run', reward: 8, isVisible: true },
    { id: 3, stageId: 2, stageName: 'Boss', name: 'Fight', reward: 15, isVisible: false },
  ];
}

function routeSql(sql: string): unknown[] {
  if (sql.includes('education.groups g')) {
    return [groupRow()];
  }
  if (sql.includes('education.stages s')) {
    return activities();
  }
  if (sql.includes('analytics.activity_backlog')) {
    return [{ activityId: 1, accountId: 11, date: new Date(COMPLETED_AT) }];
  }
  if (sql.includes('gamification.earned_badges')) {
    return [{ accountId: 11, id: 9, name: 'Secret Star', rarity: 'rare', isSecret: true }];
  }
  if (sql.includes('SUM(ei.quantity)')) {
    return [{ itemId: 4, ownedNow: 2 }];
  }
  if (sql.includes('gamification.earned_items ei')) {
    return [{ accountId: 11, itemId: 4, name: 'Potion', quantity: 2 }];
  }
  if (sql.includes('gamification.enrollments e')) {
    return students();
  }
  if (sql.includes('studentName')) {
    return [
      { accountId: 11, type: 'SHOP_PURCHASE', date: new Date(PURCHASED_AT), value: JSON.stringify({ itemId: 4, itemName: 'Potion', price: 12 }), studentName: 'Jan', studentSurname: 'Kowalski', studentNickname: 'J' },
      { accountId: 11, type: 'ITEM_USED', date: new Date(USED_AT), value: JSON.stringify({ itemId: 4, itemName: 'Potion' }), studentName: 'Jan', studentSurname: 'Kowalski', studentNickname: 'J' },
      { accountId: 11, type: 'SHOP_PURCHASE', date: new Date(EXTRA_LIFE_AT), value: JSON.stringify({ itemId: 8, itemName: 'Extra Life', price: 5, isExtraLife: true }), studentName: 'Jan', studentSurname: 'Kowalski', studentNickname: 'J' },
      { accountId: 12, type: 'SHOP_PURCHASE', date: new Date(MALFORMED_AT), value: JSON.stringify({ itemId: 99, itemName: 'Deleted Hat', price: 7 }), studentName: 'An;na', studentSurname: 'Nowak', studentNickname: '=cmd' },
    ];
  }
  if (sql.includes('LIVES_CHANGED')) {
    return [
      { accountId: 11, type: 'SHOP_PURCHASE', date: new Date(PURCHASED_AT), value: JSON.stringify({ itemId: 4, itemName: 'Potion', price: 12 }) },
      { accountId: 11, type: 'ITEM_USED', date: new Date(USED_AT), value: JSON.stringify({ itemId: 4, itemName: 'Potion', basePrice: 10 }) },
      { accountId: 11, type: 'LIVES_CHANGED', date: new Date(PURCHASED_AT), value: JSON.stringify({ delta: -1, lives: 2 }) },
      { accountId: 11, type: 'LIVES_CHANGED', date: new Date(USED_AT), value: JSON.stringify({ delta: 1, lives: 3 }) },
      { accountId: 11, type: 'SHOP_PURCHASE', date: new Date(MALFORMED_AT), value: 'not-json' },
      { accountId: 11, type: 'SHOP_PURCHASE', date: new Date(EXTRA_LIFE_AT), value: JSON.stringify({ itemId: 8, itemName: 'Extra Life', price: 5 }) },
    ];
  }
  if (sql.includes('array_agg')) {
    return [
      { itemId: 6, name: 'Shield', categories: ['Defense'], isExtraLife: false, isPublished: true, basePrice: 3, minPrice: 1, stockQuantity: 4, perStudentLimit: 1 },
      { itemId: 4, name: 'Potion', categories: ['Boosts'], isExtraLife: false, isPublished: true, basePrice: 10, minPrice: 2, stockQuantity: 5, perStudentLimit: 1 },
      { itemId: 8, name: 'Extra Life', categories: [], isExtraLife: true, isPublished: false, basePrice: 5, minPrice: 0, stockQuantity: null, perStudentLimit: null },
    ];
  }
  return [];
}

describe('GroupGamificationReportService', () => {
  let service: GroupGamificationReportService;
  let query: jest.Mock;
  let authorize: jest.Mock;
  const request = {} as Request;

  beforeEach(async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date(GENERATED_AT));
    query = jest.fn(async (sql: string) => routeSql(sql));
    authorize = jest.fn().mockResolvedValue(1);
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        GroupGamificationReportService,
        { provide: DataSource, useValue: { query } },
        { provide: GroupAuthorizationService, useValue: { assertLecturerOwnsGroupFromRequest: authorize } },
      ],
    }).compile();
    service = module.get(GroupGamificationReportService);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('refuses a missing session and a lecturer who does not own the group', async () => {
    authorize.mockRejectedValue(new ForbiddenException('Not authorized'));
    await expect(service.getGroupGamificationReport(request, GROUP_ID)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.getGroupShopReport(request, GROUP_ID, false)).rejects.toBeInstanceOf(ForbiddenException);
    expect(query).not.toHaveBeenCalled();
  });

  it('returns the report when an administrator or super is authorized', async () => {
    const actual = await service.getGroupGamificationReport(request, GROUP_ID);
    expect(authorize).toHaveBeenCalledWith(request, GROUP_ID);
    expect(actual.group.id).toBe(PUBLIC_GROUP_ID);
  });

  it('turns a missing group from authorization into not found', async () => {
    authorize.mockRejectedValue(new ForbiddenException('Group not found'));
    await expect(service.getGroupGamificationReport(request, GROUP_ID)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('assembles students, activities, badges, items, and lives from a fixed set of queries', async () => {
    const actual = await service.getGroupGamificationReport(request, GROUP_ID);
    expect(query).toHaveBeenCalledTimes(7);
    expect(actual).toEqual({
      generatedAt: GENERATED_AT,
      group: {
        id: PUBLIC_GROUP_ID,
        name: 'Quest Group',
        currency: 'XP',
        currencyEmoji: 'star',
        livesEnabled: true,
        livesLabel: 'Hearts',
      },
      activities: [
        { id: 1, stageId: 1, stageName: 'Quest', name: 'Walk', reward: 5, isVisible: true },
        { id: 2, stageId: 1, stageName: 'Quest', name: 'Run', reward: 8, isVisible: true },
        { id: 3, stageId: 2, stageName: 'Boss', name: 'Fight', reward: 15, isVisible: false },
      ],
      students: [
        {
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
            total: 3,
            items: [
              { activityId: 1, status: 'completed', completedAt: COMPLETED_AT, reward: 5 },
              { activityId: 2, status: 'not_completed', completedAt: null, reward: 8 },
              { activityId: 3, status: 'not_completed', completedAt: null, reward: 15 },
            ],
          },
          badges: [{ id: 9, name: 'Secret Star', rarity: 'rare', isSecret: true }],
          items: {
            owned: [{ itemId: 4, name: 'Potion', quantity: 2 }],
            purchased: [
              { itemId: 4, name: 'Potion', price: 12, at: PURCHASED_AT },
              { itemId: null, name: '', price: 0, at: MALFORMED_AT },
              { itemId: 8, name: 'Extra Life', price: 5, at: EXTRA_LIFE_AT },
            ],
            usedHistory: [{ itemId: 4, name: 'Potion', at: USED_AT }],
            purchasedCount: 3,
            usedCount: 1,
          },
        },
        {
          accountId: 12,
          name: 'An;na',
          surname: 'Nowak',
          nickname: '=cmd',
          email: 'anna@example.test',
          rank: null,
          autoRank: true,
          currency: 0,
          totalEarned: 0,
          lives: 4,
          livesLost: 0,
          activities: {
            completed: 0,
            total: 3,
            items: [
              { activityId: 1, status: 'not_completed', completedAt: null, reward: 5 },
              { activityId: 2, status: 'not_completed', completedAt: null, reward: 8 },
              { activityId: 3, status: 'not_completed', completedAt: null, reward: 15 },
            ],
          },
          badges: [],
          items: { owned: [], purchased: [], usedHistory: [], purchasedCount: 0, usedCount: 0 },
        },
      ],
    });
  });

  it('keeps the query count fixed for many students', async () => {
    query.mockImplementation(async (sql: string) => {
      if (sql.includes('gamification.enrollments e')) {
        return Array.from({ length: STUDENT_COUNT_FOR_QUERY_TEST }, (_, index) => ({
          accountId: index + 1,
          name: 'A',
          surname: `S${index}`,
          nickname: '',
          email: '',
          currency: null,
          totalEarned: null,
          lives: null,
          autoRankEnabled: null,
          rankId: null,
          rankName: null,
          requiredPoints: null,
          hasStats: false,
        }));
      }
      return routeSql(sql);
    });
    const actual = await service.getGroupGamificationReport(request, GROUP_ID);
    expect(actual.students).toHaveLength(STUDENT_COUNT_FOR_QUERY_TEST);
    expect(query).toHaveBeenCalledTimes(7);
  });

  it('writes a wide CSV with a BOM, owned counts, and formula protection', async () => {
    const report = await service.getGroupGamificationReport(request, GROUP_ID);
    const csv = service.renderGamificationCsv(report);
    const header = csv.split('\r\n')[0]?.replace(/^\uFEFF/, '') ?? '';
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(header.split(';')).toEqual([
      'First name',
      'Last name',
      'Nickname',
      'Rank',
      'Currency',
      'TotalEarned',
      'Lives',
      'Quest > Walk',
      'Quest > Run',
      'Boss > Fight',
      'Completed',
      'Total',
      'Percent',
      'Badges',
      'Extra Life',
      'Potion',
      'Extra Life (purchased)',
      'Potion (purchased)',
      'Extra Life (used)',
      'Potion (used)',
      'Items owned',
      'Items purchased',
      'Items used',
    ]);
    expect(csv).toContain('Jan;Kowalski;J;Adventurer;20;40;2;1;0;0;1;3;33;Secret Star;0;2;1;1;0;1;2;3;1');
    expect(csv).toContain('"An;na";Nowak;\'=cmd;none;0;0;4;0;0;0;0;3;0;none;0;0;0;0;0;0;0;0;0');
  });

  it('translates gamification CSV headers for Polish', async () => {
    const report = await service.getGroupGamificationReport(request, GROUP_ID);
    const csv = service.renderGamificationCsv(report, ReportLang.Pl);
    const header = csv.split('\r\n')[0]?.replace(/^\uFEFF/, '') ?? '';
    expect(header.split(';').slice(0, 7)).toEqual([
      'Imię',
      'Nazwisko',
      'Pseudonim',
      'Ranga',
      'Waluta',
      'Łącznie zdobyte',
      'Życia',
    ]);
    expect(header).toContain('(kupione)');
    expect(header).toContain('(użyte)');
  });

  it('totals shop revenue and keeps an unlisted backlog item', async () => {
    const actual = await service.getGroupShopReport(request, GROUP_ID, true);
    expect(query).toHaveBeenCalledTimes(4);
    expect(actual.totals).toEqual({
      purchases: 3,
      uses: 1,
      revenue: 24,
      distinctBuyers: 2,
      itemsListed: 3,
      itemsNeverBought: 1,
    });
    expect(actual.group.shopOpen).toBe(true);
    const extraLife = actual.items.find((item) => item.itemId === 8);
    const deleted = actual.items.find((item) => item.itemId === 99);
    expect(extraLife).toMatchObject({ ownedNow: 0, purchasedCount: 1, isExtraLife: true, listed: true });
    expect(deleted).toMatchObject({ name: 'Deleted Hat', listed: false, purchasedCount: 1, revenue: 7 });
    expect(actual.purchases).toEqual([
      {
        at: PURCHASED_AT,
        accountId: 11,
        student: 'Kowalski Jan',
        itemId: 4,
        itemName: 'Potion',
        price: 12,
        studentName: 'Jan',
        studentSurname: 'Kowalski',
        studentNickname: 'J',
      },
      {
        at: EXTRA_LIFE_AT,
        accountId: 11,
        student: 'Kowalski Jan',
        itemId: 8,
        itemName: 'Extra Life',
        price: 5,
        studentName: 'Jan',
        studentSurname: 'Kowalski',
        studentNickname: 'J',
      },
      {
        at: MALFORMED_AT,
        accountId: 12,
        student: 'Nowak An;na',
        itemId: 99,
        itemName: 'Deleted Hat',
        price: 7,
        studentName: 'An;na',
        studentSurname: 'Nowak',
        studentNickname: '=cmd',
      },
    ]);
    const summary = service.renderShopCsv({ ...actual, purchases: undefined });
    expect(summary.startsWith('\uFEFF')).toBe(true);
    expect(summary).toContain('Deleted Hat');
    expect(summary).toContain('Name;Categories');
    expect(summary).not.toContain('ItemId');
    expect(summary).toContain('Yes');
    const detail = service.renderShopCsv(actual);
    expect(detail).toContain('At;First name;Last name;Nickname;Item;Price');
    expect(detail).toContain('Jan;Kowalski;J;Potion;12');
    expect(detail).not.toContain('AccountId');
  });
});

describe('GroupReportFormat pipe', () => {
  const pipe = new ParseEnumPipe(GroupReportFormat);
  const metadata = { type: 'query' as const, metatype: String, data: 'format' };

  function transform(value: string): Promise<unknown> {
    return (pipe as unknown as { transform: (input: string, meta: typeof metadata) => Promise<unknown> }).transform(value, metadata);
  }

  it('rejects an unknown format', async () => {
    await expect(transform('xlsx')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('accepts json and csv', async () => {
    await expect(transform('json')).resolves.toBe(GroupReportFormat.Json);
    await expect(transform('csv')).resolves.toBe(GroupReportFormat.Csv);
  });
});
