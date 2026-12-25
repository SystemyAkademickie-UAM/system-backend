import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { Request } from 'express';
import { DataSource } from 'typeorm';

import { parseBacklogPayload } from '../backlog/backlog-payload';
import {
  GROUP_AUTHORIZATION_MISSING_GROUP_MESSAGE,
  GROUP_GAMIFICATION_CSV_ACTIVITIES_DONE_BY_LANG,
  GROUP_GAMIFICATION_CSV_ACTIVITIES_TOTAL_BY_LANG,
  GROUP_GAMIFICATION_CSV_BADGES_BY_LANG,
  GROUP_GAMIFICATION_CSV_ITEMS_OWNED_BY_LANG,
  GROUP_GAMIFICATION_CSV_ITEMS_PURCHASED_BY_LANG,
  GROUP_GAMIFICATION_CSV_ITEMS_USED_BY_LANG,
  GROUP_GAMIFICATION_CSV_LEADING_HEADERS_BY_LANG,
  GROUP_GAMIFICATION_CSV_LIVES_BY_LANG,
  GROUP_GAMIFICATION_CSV_PERCENT_BY_LANG,
  GROUP_REPORT_ACTIVITY_HEADER_SEPARATOR,
  GROUP_REPORT_BADGE_SEPARATOR,
  GROUP_REPORT_DEFAULT_STARTING_LIVES,
  GROUP_REPORT_PURCHASED_COLUMN_SUFFIX,
  GROUP_REPORT_PURCHASED_COLUMN_SUFFIX_BY_LANG,
  GROUP_REPORT_USED_COLUMN_SUFFIX,
  GROUP_REPORT_USED_COLUMN_SUFFIX_BY_LANG,
  GROUP_SHOP_CSV_HEADERS_BY_LANG,
  GROUP_SHOP_PURCHASE_CSV_HEADERS_BY_LANG,
  REPORT_CSV_NO_BY_LANG,
  REPORT_CSV_NONE_BY_LANG,
  REPORT_CSV_YES_BY_LANG,
} from '../constants/group-report-constants';
import { GROUP_RESPONSE_GROUP_ID_OFFSET } from '../constants/group-api-constants';
import { GroupAuthorizationService } from '../groups/group-authorization.service';
import { serializeCsv } from './csv.util';
import { completionPercent } from './reports/report-pdf.filters';
import { formatReportTimestamp } from './reports/report-pdf.text';
import { ReportLang } from './reports/report-format';
import type {
  GroupGamificationReport,
  GroupReportActivityColumn,
  GroupReportBadge,
  GroupReportOwnedItem,
  GroupReportPurchaseEvent,
  GroupReportStudent,
  GroupReportUseEvent,
  GroupShopPurchaseLogEntry,
  GroupShopReport,
  GroupShopReportItem,
} from './group-gamification-report.types';

const SHOP_PURCHASE_TYPE = 'SHOP_PURCHASE';
const ITEM_USED_TYPE = 'ITEM_USED';
const LIVES_CHANGED_TYPE = 'LIVES_CHANGED';
const COMPLETED_STATUS = 'completed' as const;
const NOT_COMPLETED_STATUS = 'not_completed' as const;

interface GroupMetaRow {
  id: number;
  name: string;
  currency: string | null;
  currencyEmoji: string | null;
  livesEnabled: boolean | string | null;
  livesLabel: string | null;
  startingLives: number | string | null;
  shopOpen: boolean | string | null;
}

interface StudentStatsRow {
  accountId: number | string;
  name: string | null;
  surname: string | null;
  nickname: string | null;
  email: string | null;
  currency: number | string | null;
  totalEarned: number | string | null;
  lives: number | string | null;
  autoRankEnabled: boolean | string | null;
  rankId: number | string | null;
  rankName: string | null;
  requiredPoints: number | string | null;
  hasStats: boolean | string | null;
}

interface ActivityRow {
  id: number | string;
  stageId: number | string;
  stageName: string | null;
  name: string | null;
  reward: number | string | null;
  isVisible: boolean | string | null;
}

interface CompletionRow {
  activityId: number | string | null;
  accountId: number | string | null;
  date: Date | string | null;
}

interface BadgeRow {
  accountId: number | string | null;
  id: number | string | null;
  name: string | null;
  rarity: string | null;
  isSecret: boolean | string | null;
}

interface InventoryRow {
  accountId: number | string | null;
  itemId: number | string | null;
  name: string | null;
  quantity: number | string | null;
}

interface BacklogRow {
  accountId: number | string | null;
  type: string | null;
  date: Date | string | null;
  value: string | null;
  studentName?: string | null;
  studentSurname?: string | null;
  studentNickname?: string | null;
}

interface CatalogItemRow {
  itemId: number | string;
  name: string | null;
  categories: string[] | string | null;
  isExtraLife: boolean | string | null;
  isPublished: boolean | string | null;
  basePrice: number | string | null;
  minPrice: number | string | null;
  stockQuantity: number | string | null;
  perStudentLimit: number | string | null;
}

interface OwnedSumRow {
  itemId: number | string | null;
  ownedNow: number | string | null;
}

interface ParsedShopEvent {
  accountId: number | null;
  type: string;
  at: string | null;
  itemId: number | null;
  name: string;
  price: number;
  delta: number | null;
  student: string;
  studentName: string;
  studentSurname: string;
  studentNickname: string;
}

interface GamificationRows {
  group: GroupMetaRow;
  students: StudentStatsRow[];
  activities: ActivityRow[];
  completions: CompletionRow[];
  badges: BadgeRow[];
  inventory: InventoryRow[];
  backlog: BacklogRow[];
}

/**
 * Builds the whole-group gamification report and the shop report.
 * Each report uses a fixed number of group-scoped queries.
 */
@Injectable()
export class GroupGamificationReportService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly groupAuthorization: GroupAuthorizationService,
  ) {}

  /** Returns the group gamification report as JSON. */
  async getGroupGamificationReport(req: Request, groupId: number): Promise<GroupGamificationReport> {
    await this.authorize(req, groupId);
    return this.loadGamificationReportModel(groupId);
  }

  /**
   * Assembled gamification model for a group the caller already authorized.
   * Used by the participant report so rank/balance/badges/items match the group report.
   */
  async loadGamificationReportModel(groupId: number): Promise<GroupGamificationReport> {
    const rows = await this.loadGamificationRows(groupId);
    return this.assembleGamificationReport(rows);
  }

  /** Renders the wide one-row-per-student gamification CSV. Headers follow `lang`. */
  renderGamificationCsv(
    report: GroupGamificationReport,
    lang: ReportLang = ReportLang.En,
  ): string {
    const csvLang = lang === ReportLang.Pl ? 'pl' : 'en';
    const activityHeaders = uniqueLabels(report.activities.map((activity) => ({
      id: activity.id,
      name: `${activity.stageName}${GROUP_REPORT_ACTIVITY_HEADER_SEPARATOR}${activity.name}`,
    })));
    const productHeaders = uniqueLabels(collectProductColumns(report));
    const purchasedSuffix = csvLang === 'pl'
      ? GROUP_REPORT_PURCHASED_COLUMN_SUFFIX
      : GROUP_REPORT_PURCHASED_COLUMN_SUFFIX_BY_LANG.en;
    const usedSuffix = csvLang === 'pl'
      ? GROUP_REPORT_USED_COLUMN_SUFFIX
      : GROUP_REPORT_USED_COLUMN_SUFFIX_BY_LANG.en;
    const header = [
      ...GROUP_GAMIFICATION_CSV_LEADING_HEADERS_BY_LANG[csvLang],
      ...(report.group.livesEnabled ? [GROUP_GAMIFICATION_CSV_LIVES_BY_LANG[csvLang]] : []),
      ...report.activities.map((activity) => activityHeaders.get(activity.id) ?? activity.name),
      GROUP_GAMIFICATION_CSV_ACTIVITIES_DONE_BY_LANG[csvLang],
      GROUP_GAMIFICATION_CSV_ACTIVITIES_TOTAL_BY_LANG[csvLang],
      GROUP_GAMIFICATION_CSV_PERCENT_BY_LANG[csvLang],
      GROUP_GAMIFICATION_CSV_BADGES_BY_LANG[csvLang],
      ...productHeaders.values(),
      ...[...productHeaders.values()].map((name) => `${name}${purchasedSuffix}`),
      ...[...productHeaders.values()].map((name) => `${name}${usedSuffix}`),
      GROUP_GAMIFICATION_CSV_ITEMS_OWNED_BY_LANG[csvLang],
      GROUP_GAMIFICATION_CSV_ITEMS_PURCHASED_BY_LANG[csvLang],
      GROUP_GAMIFICATION_CSV_ITEMS_USED_BY_LANG[csvLang],
    ];
    const rows = report.students.map((student) => this.buildStudentCsvRow(student, report, productHeaders, csvLang));
    return serializeCsv(header, rows);
  }

  /** Returns the shop report. The purchase log is included only when `includePurchases` is true. */
  async getGroupShopReport(req: Request, groupId: number, includePurchases: boolean): Promise<GroupShopReport> {
    await this.authorize(req, groupId);
    const loaded = await this.loadShopRows(groupId);
    return this.assembleShopReport(loaded.group, loaded.items, loaded.owned, loaded.events, includePurchases);
  }

  /** Renders the shop CSV. A purchase log replaces the item table when the report includes purchases. */
  renderShopCsv(report: GroupShopReport, lang: ReportLang = ReportLang.En): string {
    const csvLang = lang === ReportLang.Pl ? 'pl' : 'en';
    if (report.purchases !== undefined) {
      const rows = report.purchases.map((entry) => [
        formatCsvTimestamp(entry.at, lang),
        entry.studentName ?? '',
        entry.studentSurname ?? entry.student,
        entry.studentNickname ?? '',
        entry.itemName,
        String(entry.price),
      ]);
      return serializeCsv([...GROUP_SHOP_PURCHASE_CSV_HEADERS_BY_LANG[csvLang]], rows);
    }
    const rows = report.items.map((item) => [
      item.name,
      item.categories.join(GROUP_REPORT_BADGE_SEPARATOR),
      csvBoolean(item.isExtraLife, csvLang),
      csvBoolean(item.isPublished, csvLang),
      csvBoolean(item.listed, csvLang),
      item.basePrice === null ? '' : String(item.basePrice),
      item.minPrice === null ? '' : String(item.minPrice),
      item.stockQuantity === null ? '' : String(item.stockQuantity),
      item.perStudentLimit === null ? '' : String(item.perStudentLimit),
      String(item.purchasedCount),
      String(item.usedCount),
      String(item.ownedNow),
      String(item.buyers),
      item.lastPurchaseAt === null ? '' : formatCsvTimestamp(item.lastPurchaseAt, lang),
    ]);
    return serializeCsv([...GROUP_SHOP_CSV_HEADERS_BY_LANG[csvLang]], rows);
  }

  private async authorize(req: Request, groupId: number): Promise<void> {
    try {
      await this.groupAuthorization.assertLecturerOwnsGroupFromRequest(req, groupId);
    } catch (err: unknown) {
      if (err instanceof ForbiddenException && err.message === GROUP_AUTHORIZATION_MISSING_GROUP_MESSAGE) {
        throw new NotFoundException(`Group ${groupId} not found`);
      }
      throw err;
    }
  }

  private async loadGamificationRows(groupId: number): Promise<GamificationRows> {
    const [groups, students, activities, completions, badges, inventory, backlog] = await Promise.all([
      this.dataSource.query<GroupMetaRow[]>(GROUP_META_SQL, [groupId]),
      this.dataSource.query<StudentStatsRow[]>(STUDENT_SQL, [groupId]),
      this.dataSource.query<ActivityRow[]>(ACTIVITY_SQL, [groupId]),
      this.dataSource.query<CompletionRow[]>(COMPLETION_SQL, [groupId]),
      this.dataSource.query<BadgeRow[]>(BADGE_SQL, [groupId]),
      this.dataSource.query<InventoryRow[]>(INVENTORY_SQL, [groupId]),
      this.dataSource.query<BacklogRow[]>(GAMIFICATION_BACKLOG_SQL, [groupId]),
    ]);
    const group = groups[0];
    if (group === undefined) {
      throw new NotFoundException(`Group ${groupId} not found`);
    }
    return { group, students, activities, completions, badges, inventory, backlog };
  }

  private assembleGamificationReport(rows: GamificationRows): GroupGamificationReport {
    const startingLives = toNumber(rows.group.startingLives, GROUP_REPORT_DEFAULT_STARTING_LIVES);
    const activities = rows.activities.map(mapActivityColumn);
    const completions = indexCompletions(rows.completions);
    const badges = indexByAccount(rows.badges, (row) => toNullableNumber(row.accountId));
    const inventory = indexByAccount(rows.inventory, (row) => toNullableNumber(row.accountId));
    const events = rows.backlog.map(parseBacklogRow);
    const eventsByAccount = indexByAccount(events, (event) => event.accountId);
    return {
      generatedAt: new Date().toISOString(),
      group: {
        id: toNumber(rows.group.id, 0) + GROUP_RESPONSE_GROUP_ID_OFFSET,
        name: rows.group.name ?? '',
        currency: rows.group.currency ?? '',
        currencyEmoji: rows.group.currencyEmoji ?? '',
        livesEnabled: toBooleanFlag(rows.group.livesEnabled, false),
        livesLabel: rows.group.livesLabel ?? '',
      },
      activities,
      students: rows.students.map((student) => this.assembleStudent(
        student,
        startingLives,
        activities,
        completions,
        badges.get(toNumber(student.accountId, 0)) ?? [],
        inventory.get(toNumber(student.accountId, 0)) ?? [],
        eventsByAccount.get(toNumber(student.accountId, 0)) ?? [],
      )),
    };
  }

  private assembleStudent(
    student: StudentStatsRow,
    startingLives: number,
    activities: readonly GroupReportActivityColumn[],
    completions: ReadonlyMap<string, string>,
    badges: readonly BadgeRow[],
    inventory: readonly InventoryRow[],
    events: readonly ParsedShopEvent[],
  ): GroupReportStudent {
    const accountId = toNumber(student.accountId, 0);
    const hasStats = toBooleanFlag(student.hasStats, false);
    const activityItems = activities.map((activity) => {
      const completedAt = completions.get(`${accountId}:${activity.id}`) ?? null;
      return {
        activityId: activity.id,
        status: completedAt === null ? NOT_COMPLETED_STATUS : COMPLETED_STATUS,
        completedAt,
        reward: activity.reward,
      };
    });
    const completed = activityItems.filter((item) => item.status === COMPLETED_STATUS).length;
    const purchased = events
      .filter((event) => event.type === SHOP_PURCHASE_TYPE)
      .map((event) => toPurchaseEvent(event));
    const usedHistory = events
      .filter((event) => event.type === ITEM_USED_TYPE && event.at !== null)
      .map((event) => toUseEvent(event));
    return {
      accountId,
      name: student.name ?? '',
      surname: student.surname ?? '',
      nickname: student.nickname ?? '',
      email: student.email ?? '',
      rank: hasStats && student.rankId !== null ? {
        id: toNumber(student.rankId, 0),
        name: student.rankName ?? '',
        requiredPoints: toNumber(student.requiredPoints, 0),
      } : null,
      autoRank: hasStats ? toBooleanFlag(student.autoRankEnabled, true) : true,
      currency: hasStats ? toNumber(student.currency, 0) : 0,
      totalEarned: hasStats ? toNumber(student.totalEarned, 0) : 0,
      lives: hasStats ? toNumber(student.lives, startingLives) : startingLives,
      livesLost: sumLivesLost(events),
      activities: { completed, total: activities.length, items: activityItems },
      badges: badges.map(mapBadge),
      items: {
        owned: inventory.map(mapOwnedItem),
        purchased,
        usedHistory,
        purchasedCount: purchased.length,
        usedCount: usedHistory.length,
      },
    };
  }

  private buildStudentCsvRow(
    student: GroupReportStudent,
    report: GroupGamificationReport,
    productHeaders: ReadonlyMap<number, string>,
    csvLang: 'pl' | 'en',
  ): string[] {
    const completedByActivity = new Map(student.activities.items.map((item) => [item.activityId, item.status]));
    const ownedByItem = new Map(student.items.owned.map((item) => [item.itemId, item.quantity]));
    const purchasedByItem = countByItemId(student.items.purchased);
    const usedByItem = countByItemId(student.items.usedHistory);
    const productIds = [...productHeaders.keys()];
    const none = REPORT_CSV_NONE_BY_LANG[csvLang];
    const badges = student.badges.map((badge) => badge.name).join(GROUP_REPORT_BADGE_SEPARATOR);
    const ownedTotal = student.items.owned.reduce((total, item) => total + item.quantity, 0);
    const cells = [
      student.name,
      student.surname,
      student.nickname,
      student.rank?.name ?? none,
      String(student.currency),
      String(student.totalEarned),
    ];
    if (report.group.livesEnabled) {
      cells.push(String(student.lives));
    }
    cells.push(
      ...report.activities.map((activity) => completedByActivity.get(activity.id) === COMPLETED_STATUS ? '1' : '0'),
      String(student.activities.completed),
      String(student.activities.total),
      String(completionPercent(student.activities.completed, student.activities.total)),
      badges.length === 0 ? none : badges,
      ...productIds.map((itemId) => String(ownedByItem.get(itemId) ?? 0)),
      ...productIds.map((itemId) => String(purchasedByItem.get(itemId) ?? 0)),
      ...productIds.map((itemId) => String(usedByItem.get(itemId) ?? 0)),
      String(ownedTotal),
      String(student.items.purchasedCount),
      String(student.items.usedCount),
    );
    return cells;
  }

  private async loadShopRows(groupId: number): Promise<{
    group: GroupMetaRow;
    items: CatalogItemRow[];
    owned: OwnedSumRow[];
    events: BacklogRow[];
  }> {
    const [groups, items, owned, events] = await Promise.all([
      this.dataSource.query<GroupMetaRow[]>(GROUP_META_SQL, [groupId]),
      this.dataSource.query<CatalogItemRow[]>(CATALOG_SQL, [groupId]),
      this.dataSource.query<OwnedSumRow[]>(OWNED_SUM_SQL, [groupId]),
      this.dataSource.query<BacklogRow[]>(SHOP_BACKLOG_SQL, [groupId]),
    ]);
    const group = groups[0];
    if (group === undefined) {
      throw new NotFoundException(`Group ${groupId} not found`);
    }
    return { group, items, owned, events };
  }

  private assembleShopReport(
    group: GroupMetaRow,
    catalog: readonly CatalogItemRow[],
    ownedRows: readonly OwnedSumRow[],
    backlog: readonly BacklogRow[],
    includePurchases: boolean,
  ): GroupShopReport {
    const events = backlog.map(parseBacklogRow);
    const ownedByItem = new Map(ownedRows.map((row) => [toNumber(row.itemId, 0), toNumber(row.ownedNow, 0)]));
    const items = buildShopItems(catalog, ownedByItem, events);
    const purchaseEvents = events.filter((event) => event.type === SHOP_PURCHASE_TYPE);
    const buyers = new Set(purchaseEvents.map((event) => event.accountId).filter((id) => id !== null));
    const report: GroupShopReport = {
      generatedAt: new Date().toISOString(),
      group: {
        id: toNumber(group.id, 0) + GROUP_RESPONSE_GROUP_ID_OFFSET,
        name: group.name ?? '',
        shopOpen: toBooleanFlag(group.shopOpen, false),
      },
      items,
      totals: {
        purchases: purchaseEvents.length,
        uses: events.filter((event) => event.type === ITEM_USED_TYPE).length,
        revenue: purchaseEvents.reduce((sum, event) => sum + event.price, 0),
        distinctBuyers: buyers.size,
        itemsListed: catalog.length,
        itemsNeverBought: items.filter((item) => item.listed && item.purchasedCount === 0).length,
      },
    };
    if (!includePurchases) {
      return report;
    }
    return { ...report, purchases: purchaseEvents.filter((event) => event.at !== null).map(toPurchaseLog) };
  }
}

const GROUP_META_SQL = `
SELECT g.id, g.name, g.currency, g.currency_emoji AS "currencyEmoji",
       g.lives_enabled AS "livesEnabled", g.lives_label AS "livesLabel",
       g.starting_lives AS "startingLives", g.shop_open AS "shopOpen"
FROM education.groups g
WHERE g.id = $1`.trim();

const STUDENT_SQL = `
SELECT a.id AS "accountId", u.name, u.surname, u.nickname, u.email,
       ss.currency, ss.total_earned AS "totalEarned", ss.lives,
       ss.auto_rank_enabled AS "autoRankEnabled",
       r.id AS "rankId", r.name AS "rankName", r.required_points AS "requiredPoints",
       (ss.enrollment_id IS NOT NULL) AS "hasStats"
FROM gamification.enrollments e
JOIN auth.accounts a ON a.id = e.student_account_id
JOIN auth.users u ON u.id = a.user_id
LEFT JOIN gamification.student_stats ss ON ss.enrollment_id = e.id
LEFT JOIN gamification.ranks r ON r.id = ss.rank_id
WHERE e.group_id = $1
ORDER BY u.surname, u.name`.trim();

const ACTIVITY_SQL = `
SELECT a.id, s.id AS "stageId", s.name AS "stageName", a.name,
       a.currency AS "reward", a.is_visible AS "isVisible"
FROM education.stages s
JOIN education.activities a ON a.stage_id = s.id
WHERE s.group_id = $1
ORDER BY s.display_order NULLS LAST, s.id, a.id`.trim();

const COMPLETION_SQL = `
SELECT activity_id AS "activityId", account_id AS "accountId", date
FROM analytics.activity_backlog
WHERE group_id = $1`.trim();

const BADGE_SQL = `
SELECT e.student_account_id AS "accountId", b.id, b.name, b.rarity, b.is_secret AS "isSecret"
FROM gamification.earned_badges eb
JOIN gamification.badges b ON b.id = eb.badge_id
JOIN gamification.enrollments e ON e.id = eb.enrollment_id
WHERE b.group_id = $1
ORDER BY b.name, b.id`.trim();

const INVENTORY_SQL = `
SELECT e.student_account_id AS "accountId", i.id AS "itemId", i.name, ei.quantity
FROM gamification.earned_items ei
JOIN gamification.items i ON i.id = ei.item_id
JOIN gamification.enrollments e ON e.id = ei.enrollment_id
WHERE i.group_id = $1 AND i.is_extra_life = false`.trim();

const GAMIFICATION_BACKLOG_SQL = `
SELECT account_id AS "accountId", type, date, value
FROM analytics.backlog
WHERE group_id = $1 AND type IN ('SHOP_PURCHASE', 'ITEM_USED', 'LIVES_CHANGED')
ORDER BY date`.trim();

const CATALOG_SQL = `
SELECT i.id AS "itemId", i.name,
       COALESCE(array_agg(DISTINCT c.name) FILTER (WHERE c.name IS NOT NULL), '{}') AS categories,
       i.is_extra_life AS "isExtraLife", i.is_published AS "isPublished",
       sl.base_price AS "basePrice", sl.min_price AS "minPrice",
       sl.stock_quantity AS "stockQuantity", sl.per_student_limit AS "perStudentLimit"
FROM gamification.items i
LEFT JOIN gamification.shop_listings sl ON sl.item_id = i.id
LEFT JOIN gamification.item_category_links l ON l.item_id = i.id
LEFT JOIN gamification.item_categories c ON c.id = l.category_id
WHERE i.group_id = $1
GROUP BY i.id, i.name, i.is_extra_life, i.is_published, sl.base_price, sl.min_price, sl.stock_quantity, sl.per_student_limit
ORDER BY i.name, i.id`.trim();

const OWNED_SUM_SQL = `
SELECT ei.item_id AS "itemId", COALESCE(SUM(ei.quantity), 0) AS "ownedNow"
FROM gamification.earned_items ei
JOIN gamification.items i ON i.id = ei.item_id
WHERE i.group_id = $1 AND i.is_extra_life = false
GROUP BY ei.item_id`.trim();

const SHOP_BACKLOG_SQL = `
SELECT b.account_id AS "accountId", b.type, b.date, b.value,
       u.name AS "studentName", u.surname AS "studentSurname", u.nickname AS "studentNickname"
FROM analytics.backlog b
LEFT JOIN auth.accounts a ON a.id = b.account_id
LEFT JOIN auth.users u ON u.id = a.user_id
WHERE b.group_id = $1 AND b.type IN ('SHOP_PURCHASE', 'ITEM_USED')
ORDER BY b.date`.trim();

function mapActivityColumn(row: ActivityRow): GroupReportActivityColumn {
  return {
    id: toNumber(row.id, 0),
    stageId: toNumber(row.stageId, 0),
    stageName: row.stageName ?? '',
    name: row.name ?? '',
    reward: toNumber(row.reward, 0),
    isVisible: toBooleanFlag(row.isVisible, true),
  };
}

function mapBadge(row: BadgeRow): GroupReportBadge {
  return {
    id: toNumber(row.id, 0),
    name: row.name ?? '',
    rarity: row.rarity ?? '',
    isSecret: toBooleanFlag(row.isSecret, false),
  };
}

function mapOwnedItem(row: InventoryRow): GroupReportOwnedItem {
  return {
    itemId: toNumber(row.itemId, 0),
    name: row.name ?? '',
    quantity: toNumber(row.quantity, 0),
  };
}

function indexCompletions(rows: readonly CompletionRow[]): Map<string, string> {
  const completions = new Map<string, string>();
  for (const row of rows) {
    const accountId = toNullableNumber(row.accountId);
    const activityId = toNullableNumber(row.activityId);
    const completedAt = toIsoTimestamp(row.date);
    if (accountId === null || activityId === null || completedAt === null) {
      continue;
    }
    const key = `${accountId}:${activityId}`;
    const current = completions.get(key);
    if (current === undefined || completedAt < current) {
      completions.set(key, completedAt);
    }
  }
  return completions;
}

function parseBacklogRow(row: BacklogRow): ParsedShopEvent {
  const payload = parseBacklogPayload(row.value);
  const studentName = row.studentName ?? '';
  const studentSurname = row.studentSurname ?? '';
  const studentNickname = row.studentNickname ?? '';
  const student = `${studentSurname} ${studentName}`.trim();
  return {
    accountId: toNullableNumber(row.accountId),
    type: row.type ?? '',
    at: toIsoTimestamp(row.date),
    itemId: readPayloadNumber(payload.itemId),
    name: typeof payload.itemName === 'string' ? payload.itemName : '',
    price: readPayloadNumber(payload.price) ?? readPayloadNumber(payload.basePrice) ?? 0,
    delta: readPayloadNumber(payload.delta),
    student,
    studentName,
    studentSurname,
    studentNickname,
  };
}

function toPurchaseEvent(event: ParsedShopEvent): GroupReportPurchaseEvent {
  return {
    itemId: event.itemId,
    name: event.name,
    price: event.price,
    at: event.at ?? '',
  };
}

function toUseEvent(event: ParsedShopEvent): GroupReportUseEvent {
  return { itemId: event.itemId, name: event.name, at: event.at ?? '' };
}

function toPurchaseLog(event: ParsedShopEvent): GroupShopPurchaseLogEntry {
  return {
    at: event.at ?? '',
    accountId: event.accountId,
    student: event.student,
    itemId: event.itemId,
    itemName: event.name,
    price: event.price,
    studentName: event.studentName,
    studentSurname: event.studentSurname,
    studentNickname: event.studentNickname,
  };
}

function csvBoolean(value: boolean, lang: 'pl' | 'en'): string {
  return value ? REPORT_CSV_YES_BY_LANG[lang] : REPORT_CSV_NO_BY_LANG[lang];
}

function formatCsvTimestamp(value: string, lang: ReportLang): string {
  if (value.length === 0) {
    return '';
  }
  return formatReportTimestamp(value, lang);
}

function sumLivesLost(events: readonly ParsedShopEvent[]): number {
  let lost = 0;
  for (const event of events) {
    if (event.type !== LIVES_CHANGED_TYPE) {
      continue;
    }
    if (event.delta !== null && event.delta < 0) {
      lost += -event.delta;
    }
  }
  return lost;
}

function buildShopItems(
  catalog: readonly CatalogItemRow[],
  ownedByItem: ReadonlyMap<number, number>,
  events: readonly ParsedShopEvent[],
): GroupShopReportItem[] {
  const stats = collectItemStats(events);
  const listedIds = new Set<number>();
  const items: GroupShopReportItem[] = catalog.map((row) => {
    const itemId = toNumber(row.itemId, 0);
    listedIds.add(itemId);
    const key = itemKey(itemId, row.name ?? '');
    const itemStats = stats.get(key);
    const isExtraLife = toBooleanFlag(row.isExtraLife, false);
    return {
      itemId,
      name: row.name ?? '',
      categories: readCategories(row.categories),
      isExtraLife,
      isPublished: toBooleanFlag(row.isPublished, false),
      listed: true,
      basePrice: toNullableNumber(row.basePrice),
      minPrice: toNullableNumber(row.minPrice),
      stockQuantity: toNullableNumber(row.stockQuantity),
      perStudentLimit: toNullableNumber(row.perStudentLimit),
      purchasedCount: itemStats?.purchasedCount ?? 0,
      usedCount: itemStats?.usedCount ?? 0,
      ownedNow: isExtraLife ? 0 : (ownedByItem.get(itemId) ?? 0),
      revenue: itemStats?.revenue ?? 0,
      buyers: itemStats?.buyers.size ?? 0,
      lastPurchaseAt: itemStats?.lastPurchaseAt ?? null,
    };
  });
  for (const [key, itemStats] of stats) {
    if (itemStats.itemId !== null && listedIds.has(itemStats.itemId)) {
      continue;
    }
    if (itemStats.itemId === null && items.some((item) => item.name === itemStats.name && item.listed)) {
      continue;
    }
    items.push({
      itemId: itemStats.itemId,
      name: itemStats.name || key,
      categories: [],
      isExtraLife: false,
      isPublished: false,
      listed: false,
      basePrice: null,
      minPrice: null,
      stockQuantity: null,
      perStudentLimit: null,
      purchasedCount: itemStats.purchasedCount,
      usedCount: itemStats.usedCount,
      ownedNow: 0,
      revenue: itemStats.revenue,
      buyers: itemStats.buyers.size,
      lastPurchaseAt: itemStats.lastPurchaseAt,
    });
  }
  return items;
}

interface ItemStats {
  itemId: number | null;
  name: string;
  purchasedCount: number;
  usedCount: number;
  revenue: number;
  buyers: Set<number>;
  lastPurchaseAt: string | null;
}

function collectItemStats(events: readonly ParsedShopEvent[]): Map<string, ItemStats> {
  const stats = new Map<string, ItemStats>();
  for (const event of events) {
    if (event.type !== SHOP_PURCHASE_TYPE && event.type !== ITEM_USED_TYPE) {
      continue;
    }
    const key = itemKey(event.itemId, event.name);
    const current = stats.get(key) ?? {
      itemId: event.itemId,
      name: event.name,
      purchasedCount: 0,
      usedCount: 0,
      revenue: 0,
      buyers: new Set<number>(),
      lastPurchaseAt: null,
    };
    if (event.type === SHOP_PURCHASE_TYPE) {
      current.purchasedCount += 1;
      current.revenue += event.price;
      if (event.accountId !== null) {
        current.buyers.add(event.accountId);
      }
      if (event.at !== null && (current.lastPurchaseAt === null || event.at > current.lastPurchaseAt)) {
        current.lastPurchaseAt = event.at;
      }
    }
    if (event.type === ITEM_USED_TYPE) {
      current.usedCount += 1;
    }
    if (current.name.length === 0 && event.name.length > 0) {
      current.name = event.name;
    }
    stats.set(key, current);
  }
  return stats;
}

function collectProductColumns(report: GroupGamificationReport): { id: number; name: string }[] {
  const products = new Map<number, string>();
  for (const student of report.students) {
    for (const item of student.items.owned) {
      products.set(item.itemId, item.name);
    }
    for (const item of [...student.items.purchased, ...student.items.usedHistory]) {
      if (item.itemId !== null) {
        products.set(item.itemId, products.get(item.itemId) || item.name);
      }
    }
  }
  return [...products.entries()]
    .sort((left, right) => left[1].localeCompare(right[1]) || left[0] - right[0])
    .map(([id, name]) => ({ id, name }));
}

function uniqueLabels(rows: readonly { id: number; name: string }[]): Map<number, string> {
  const counts = new Map<string, number>();
  for (const row of rows) {
    counts.set(row.name, (counts.get(row.name) ?? 0) + 1);
  }
  const labels = new Map<number, string>();
  for (const row of rows) {
    const duplicated = (counts.get(row.name) ?? 0) > 1;
    labels.set(row.id, duplicated ? `${row.name} (#${row.id})` : row.name);
  }
  return labels;
}

function countByItemId(events: readonly { itemId: number | null }[]): Map<number, number> {
  const counts = new Map<number, number>();
  for (const event of events) {
    if (event.itemId === null) {
      continue;
    }
    counts.set(event.itemId, (counts.get(event.itemId) ?? 0) + 1);
  }
  return counts;
}

function itemKey(itemId: number | null, name: string): string {
  return itemId === null ? `name:${name}` : `id:${itemId}`;
}

function indexByAccount<T>(rows: readonly T[], readAccountId: (row: T) => number | null): Map<number, T[]> {
  const grouped = new Map<number, T[]>();
  for (const row of rows) {
    const accountId = readAccountId(row);
    if (accountId === null) {
      continue;
    }
    const current = grouped.get(accountId) ?? [];
    current.push(row);
    grouped.set(accountId, current);
  }
  return grouped;
}

function readCategories(value: string[] | string | null): string[] {
  if (Array.isArray(value)) {
    return value.filter((name) => name.length > 0);
  }
  if (typeof value !== 'string' || value === '{}' || value.length === 0) {
    return [];
  }
  const inner = value.startsWith('{') && value.endsWith('}') ? value.slice(1, -1) : value;
  if (inner.length === 0) {
    return [];
  }
  return inner.split(',').map((name) => name.replace(/^"|"$/g, '')).filter((name) => name.length > 0);
}

function readPayloadNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string' && value.trim().length > 0) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function toNumber(value: unknown, fallback: number): number {
  const parsed = toNullableNumber(value);
  return parsed === null ? fallback : parsed;
}

function toNullableNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function toBooleanFlag(value: unknown, fallback: boolean): boolean {
  if (value === true || value === 't' || value === 'true' || value === 1 || value === '1') {
    return true;
  }
  if (value === false || value === 'f' || value === 'false' || value === 0 || value === '0') {
    return false;
  }
  return fallback;
}

function toIsoTimestamp(value: unknown): string | null {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString();
  }
  if (typeof value === 'string' && value.length > 0) {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
  }
  return null;
}
