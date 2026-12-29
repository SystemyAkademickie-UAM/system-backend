import {
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import type { Request } from 'express';
import { DataSource, Repository } from 'typeorm';

import { SessionService, type SessionSubject } from '../../auth/session/session.service';
import {
  GROUP_RESPONSE_GROUP_ID_OFFSET,
  toInternalGroupId,
} from '../../constants/group-api-constants';
import {
  ADMINISTRATOR_ROLE_NAME,
  LECTURER_ROLE_NAME,
  STUDENT_ROLE_NAME,
  SUPER_ROLE_NAME,
} from '../../constants/role-name-constants';
import { AccountEntity } from '../../database/entities/account.entity';
import { EnrollmentEntity } from '../../database/entities/enrollment.entity';
import { GroupEntity } from '../../database/entities/group.entity';
import { UserRolesService } from '../../user-roles/user-roles-service';
import { GroupStatisticsCacheService } from './group-statistics-cache.service';
import {
  GROUP_STATS_ACTIVITIES_SUMMARY_SQL,
  GROUP_STATS_BADGES_BY_TIER_SQL,
  GROUP_STATS_BADGES_SUMMARY_SQL,
  GROUP_STATS_BADGES_TOP_SQL,
  GROUP_STATS_ECONOMY_SQL,
  GROUP_STATS_ENGAGEMENT_SQL,
  GROUP_STATS_RANKS_DISTRIBUTION_SQL,
  GROUP_STATS_SHOP_SUMMARY_SQL,
  GROUP_STATS_SHOP_TOP_SQL,
  GROUP_STATS_STAGES_BREAKDOWN_SQL,
  GROUP_STATS_STUDENT_NAMES_SQL,
} from './group-statistics.queries';
import type {
  GroupStatisticsResponseBody,
  GroupStatisticsStudentItem,
} from './group-statistics.types';

function toNumber(value: unknown, fallback = 0): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function toBoolean(value: unknown): boolean {
  return value === true || value === 't' || value === 1;
}

function roundOneDecimal(value: number): number {
  return Math.round(value * 10) / 10;
}

function computeClampedPercent(numerator: number, denominator: number): number {
  if (!Number.isFinite(denominator) || denominator <= 0) {
    return 0;
  }
  const raw = (numerator / denominator) * 100;
  return Math.min(100, Math.max(0, roundOneDecimal(raw)));
}

interface EconomyRow {
  enrolled_students?: unknown;
  total_earned?: unknown;
  total_current_balance?: unknown;
  total_spent?: unknown;
  average_earned?: unknown;
  average_balance?: unknown;
  median_earned?: unknown;
  max_current_balance?: unknown;
  max_total_earned?: unknown;
  assigned_students?: unknown;
  average_lives?: unknown;
  students_with_zero_lives?: unknown;
  students_with_full_lives?: unknown;
}

interface EngagementRow {
  active_last_7_days?: unknown;
  active_last_30_days?: unknown;
  posts_published?: unknown;
}

interface BadgesSummaryRow {
  total_available?: unknown;
  total_earned?: unknown;
  unique_badges_earned?: unknown;
  students_with_badge?: unknown;
  max_earned_by_single_student?: unknown;
}

interface BadgeTierRow {
  tier_id?: unknown;
  tier_name?: unknown;
  default_key?: unknown;
  color?: unknown;
  available_count?: unknown;
  earned_count?: unknown;
}

interface PopularBadgeRow {
  badge_id?: unknown;
  name?: unknown;
  is_secret?: unknown;
  earned_count?: unknown;
}

interface ShopSummaryRow {
  published_items?: unknown;
  total_purchased?: unknown;
  total_used?: unknown;
  currently_held?: unknown;
  total_currency_spent?: unknown;
  extra_lives_purchased?: unknown;
}

interface PopularShopItemRow {
  item_id?: unknown;
  name?: unknown;
  is_extra_life?: unknown;
  purchase_count?: unknown;
}

interface ActivitiesSummaryRow {
  total_stages?: unknown;
  total_activities?: unknown;
  total_completions?: unknown;
  max_completed_by_single_student?: unknown;
}

interface StageBreakdownRow {
  stage_id?: unknown;
  name?: unknown;
  activities_count?: unknown;
  completions_count?: unknown;
}

interface RankDistributionRow {
  rank_id?: unknown;
  name?: unknown;
  required_points?: unknown;
  students_count?: unknown;
}

interface StudentNameStatsRow {
  account_id?: unknown;
  name?: unknown;
  surname?: unknown;
  nickname?: unknown;
  current_balance?: unknown;
  total_earned?: unknown;
  rank_name?: unknown;
  completed_activities?: unknown;
  earned_badges?: unknown;
  purchases_count?: unknown;
  lives?: unknown;
}

/**
 * Provides anonymized aggregate statistics for members of a course group.
 */
@Injectable()
export class GroupStatisticsService {
  constructor(
    private readonly sessionService: SessionService,
    private readonly userRolesService: UserRolesService,
    @InjectDataSource() private readonly dataSource: DataSource,
    @InjectRepository(GroupEntity)
    private readonly groupRepository: Repository<GroupEntity>,
    @InjectRepository(AccountEntity)
    private readonly accountRepository: Repository<AccountEntity>,
    @InjectRepository(EnrollmentEntity)
    private readonly enrollmentRepository: Repository<EnrollmentEntity>,
    private readonly cacheService: GroupStatisticsCacheService,
  ) {}

  async getGroupStatistics(
    req: Request,
    publicGroupId: number,
    options?: { forceRefresh?: boolean; includeNames?: boolean },
  ): Promise<GroupStatisticsResponseBody> {
    const subject = await this.sessionService.resolveSubjectFromRequest(req);
    if (!subject) {
      throw new UnauthorizedException('Not authorized');
    }

    const internalGroupId = toInternalGroupId(publicGroupId);
    const group = await this.groupRepository.findOne({
      where: { id: internalGroupId },
    });
    if (!group) {
      throw new NotFoundException('Group not found');
    }

    const canViewStudentNames = await this.assertCanViewGroupStatisticsAndResolveManager(
      subject,
      group,
    );

    const baseStats = await this.cacheService.getOrCompute(
      internalGroupId,
      () => this.computeGroupStatistics(group),
      { forceRefresh: Boolean(options?.forceRefresh) },
    );

    if (canViewStudentNames && options?.includeNames) {
      const students = await this.computeStudentBreakdown(internalGroupId, toBoolean(group.livesEnabled));
      return {
        ...baseStats,
        canViewStudentNames: true,
        studentNamesIncluded: true,
        students,
      };
    }

    return {
      ...baseStats,
      canViewStudentNames,
      studentNamesIncluded: false,
    };
  }

  /**
   * Cached statistics for an internal group id. Skips the member check.
   * Callers must already have authorized the group (report endpoints).
   * Does not change GET /groups/:groupId/statistics.
   */
  async getComputedGroupStatistics(internalGroupId: number): Promise<GroupStatisticsResponseBody> {
    const group = await this.groupRepository.findOne({
      where: { id: internalGroupId },
    });
    if (!group) {
      throw new NotFoundException('Group not found');
    }
    return this.cacheService.getOrCompute(
      internalGroupId,
      () => this.computeGroupStatistics(group),
    );
  }

  private async assertCanViewGroupStatisticsAndResolveManager(
    subject: SessionSubject,
    group: GroupEntity,
  ): Promise<boolean> {
    if (subject.activeRole === SUPER_ROLE_NAME) {
      return true;
    }

    const isSuper =
      subject.activeRole === null &&
      (await this.userRolesService.userHasRole(subject.userId, SUPER_ROLE_NAME));
    if (isSuper) {
      return true;
    }

    const teacherAccount = await this.accountRepository.findOne({
      where: { id: group.teacherAccountId },
      select: ['id', 'organizationId'],
    });
    const groupOrganizationId = teacherAccount?.organizationId ?? null;

    if (subject.organizationId != null && groupOrganizationId === subject.organizationId) {
      if (subject.activeRole === ADMINISTRATOR_ROLE_NAME) {
        return true;
      }
      if (subject.activeRole === null) {
        const isOrgAdmin = await this.userRolesService.userHasRoleInOrganization(
          subject.userId,
          subject.organizationId,
          ADMINISTRATOR_ROLE_NAME,
        );
        if (isOrgAdmin) {
          return true;
        }
      }
    }

    if (subject.activeRole === LECTURER_ROLE_NAME || subject.activeRole === null) {
      const lecturerAccountId =
        subject.organizationId != null
          ? await this.userRolesService.findAccountIdForRoleInOrganization(
              subject.userId,
              subject.organizationId,
              LECTURER_ROLE_NAME,
            )
          : await this.userRolesService.findAccountIdForRole(subject.userId, LECTURER_ROLE_NAME);
      if (lecturerAccountId !== null && lecturerAccountId === group.teacherAccountId) {
        return true;
      }
    }

    if (subject.activeRole === STUDENT_ROLE_NAME || subject.activeRole === null) {
      const studentAccountId =
        subject.organizationId != null
          ? await this.userRolesService.findAccountIdForRoleInOrganization(
              subject.userId,
              subject.organizationId,
              STUDENT_ROLE_NAME,
            )
          : await this.userRolesService.findAccountIdForRole(subject.userId, STUDENT_ROLE_NAME);
      if (studentAccountId !== null) {
        const isEnrolled = await this.enrollmentRepository.exist({
          where: { groupId: group.id, studentAccountId },
        });
        if (isEnrolled) {
          return false;
        }
      }
    }

    throw new ForbiddenException('Only group members can view group statistics');
  }

  private async computeStudentBreakdown(
    internalGroupId: number,
    livesEnabled: boolean,
  ): Promise<GroupStatisticsStudentItem[]> {
    const rows = (await this.dataSource.query(GROUP_STATS_STUDENT_NAMES_SQL, [
      internalGroupId,
    ])) as StudentNameStatsRow[];

    return rows.map((row) => ({
      accountId: toNumber(row.account_id),
      name: row.name ? String(row.name) : null,
      surname: row.surname ? String(row.surname) : null,
      nickname: row.nickname ? String(row.nickname) : null,
      currentBalance: toNumber(row.current_balance),
      totalEarned: toNumber(row.total_earned),
      rankName: row.rank_name ? String(row.rank_name) : null,
      completedActivities: toNumber(row.completed_activities),
      earnedBadges: toNumber(row.earned_badges),
      purchasesCount: toNumber(row.purchases_count),
      lives: livesEnabled && row.lives != null ? toNumber(row.lives) : null,
    }));
  }

  private async computeGroupStatistics(group: GroupEntity): Promise<GroupStatisticsResponseBody> {
    const internalGroupId = group.id;
    const maxLivesCap = group.lives ?? null;

    const [
      economyRows,
      engagementRows,
      badgesSummaryRows,
      badgesByTierRows,
      badgesTopRows,
      shopSummaryRows,
      shopTopRows,
      activitiesSummaryRows,
      stagesBreakdownRows,
      ranksDistributionRows,
    ] = await Promise.all([
      this.dataSource.query(GROUP_STATS_ECONOMY_SQL, [internalGroupId, maxLivesCap]) as Promise<EconomyRow[]>,
      this.dataSource.query(GROUP_STATS_ENGAGEMENT_SQL, [internalGroupId]) as Promise<EngagementRow[]>,
      this.dataSource.query(GROUP_STATS_BADGES_SUMMARY_SQL, [internalGroupId]) as Promise<BadgesSummaryRow[]>,
      this.dataSource.query(GROUP_STATS_BADGES_BY_TIER_SQL, [internalGroupId]) as Promise<BadgeTierRow[]>,
      this.dataSource.query(GROUP_STATS_BADGES_TOP_SQL, [internalGroupId]) as Promise<PopularBadgeRow[]>,
      this.dataSource.query(GROUP_STATS_SHOP_SUMMARY_SQL, [internalGroupId]) as Promise<ShopSummaryRow[]>,
      this.dataSource.query(GROUP_STATS_SHOP_TOP_SQL, [internalGroupId]) as Promise<PopularShopItemRow[]>,
      this.dataSource.query(GROUP_STATS_ACTIVITIES_SUMMARY_SQL, [internalGroupId]) as Promise<ActivitiesSummaryRow[]>,
      this.dataSource.query(GROUP_STATS_STAGES_BREAKDOWN_SQL, [internalGroupId]) as Promise<StageBreakdownRow[]>,
      this.dataSource.query(GROUP_STATS_RANKS_DISTRIBUTION_SQL, [internalGroupId]) as Promise<RankDistributionRow[]>,
    ]);

    const economy = economyRows[0] ?? {};
    const engagement = engagementRows[0] ?? {};
    const badgesSummary = badgesSummaryRows[0] ?? {};
    const shopSummary = shopSummaryRows[0] ?? {};
    const activitiesSummary = activitiesSummaryRows[0] ?? {};

    const enrolledStudents = toNumber(economy.enrolled_students);
    const totalBadgesEarned = toNumber(badgesSummary.total_earned);
    const averageBadgesPerStudent =
      enrolledStudents > 0 ? roundOneDecimal(totalBadgesEarned / enrolledStudents) : 0;

    const totalActivities = toNumber(activitiesSummary.total_activities);
    const totalCompletions = toNumber(activitiesSummary.total_completions);
    const averageCompletionRatePercent = computeClampedPercent(
      totalCompletions,
      enrolledStudents * totalActivities,
    );

    const livesEnabled = toBoolean(group.livesEnabled);

    return {
      groupId: internalGroupId + GROUP_RESPONSE_GROUP_ID_OFFSET,
      generatedAt: new Date().toISOString(),
      cacheTtlSeconds: this.cacheService.getTtlSeconds(),
      currencyMeta: {
        name: group.currency ?? null,
        emoji: group.currencyEmoji ?? null,
      },
      members: {
        enrolledStudents,
        activeLast7Days: toNumber(engagement.active_last_7_days),
        activeLast30Days: toNumber(engagement.active_last_30_days),
        postsPublished: toNumber(engagement.posts_published),
      },
      currency: {
        totalEarned: toNumber(economy.total_earned),
        totalCurrentBalance: toNumber(economy.total_current_balance),
        totalSpent: toNumber(economy.total_spent),
        averageEarned: toNumber(economy.average_earned),
        averageBalance: toNumber(economy.average_balance),
        medianEarned: toNumber(economy.median_earned),
        maxCurrentBalance: toNumber(economy.max_current_balance),
        maxTotalEarned: toNumber(economy.max_total_earned),
      },
      badges: {
        totalAvailable: toNumber(badgesSummary.total_available),
        totalEarned: totalBadgesEarned,
        uniqueBadgesEarned: toNumber(badgesSummary.unique_badges_earned),
        studentsWithBadge: toNumber(badgesSummary.students_with_badge),
        averagePerStudent: averageBadgesPerStudent,
        maxEarnedBySingleStudent: toNumber(badgesSummary.max_earned_by_single_student),
        byTier: badgesByTierRows.map((row) => ({
          tierId: toNumber(row.tier_id),
          tierName: String(row.tier_name ?? ''),
          defaultKey: row.default_key ? String(row.default_key) : null,
          color: row.color ? String(row.color) : null,
          availableCount: toNumber(row.available_count),
          earnedCount: toNumber(row.earned_count),
        })),
        mostPopular: badgesTopRows.map((row) => {
          const isSecret = toBoolean(row.is_secret);
          const earnedCount = toNumber(row.earned_count);
          return {
            badgeId: toNumber(row.badge_id),
            name: isSecret ? null : row.name ? String(row.name) : null,
            isSecret,
            earnedCount,
            sharePercent: computeClampedPercent(earnedCount, enrolledStudents),
          };
        }),
      },
      shop: {
        publishedItems: toNumber(shopSummary.published_items),
        totalPurchased: toNumber(shopSummary.total_purchased),
        totalUsed: toNumber(shopSummary.total_used),
        currentlyHeldInInventories: toNumber(shopSummary.currently_held),
        totalCurrencySpent: toNumber(shopSummary.total_currency_spent),
        mostPopularItems: shopTopRows.map((row) => ({
          itemId: toNumber(row.item_id),
          name: String(row.name ?? ''),
          isExtraLife: toBoolean(row.is_extra_life),
          purchaseCount: toNumber(row.purchase_count),
        })),
      },
      activities: {
        totalStages: toNumber(activitiesSummary.total_stages),
        totalActivities,
        totalCompletions,
        averageCompletionRatePercent,
        maxCompletedBySingleStudent: toNumber(activitiesSummary.max_completed_by_single_student),
        stageBreakdown: stagesBreakdownRows.map((row) => {
          const activitiesCount = toNumber(row.activities_count);
          const completionsCount = toNumber(row.completions_count);
          return {
            stageId: toNumber(row.stage_id),
            name: String(row.name ?? ''),
            activitiesCount,
            completionsCount,
            completionRatePercent: computeClampedPercent(
              completionsCount,
              enrolledStudents * activitiesCount,
            ),
          };
        }),
      },
      ranks: {
        totalRanks: ranksDistributionRows.length,
        assignedStudents: toNumber(economy.assigned_students),
        distribution: ranksDistributionRows.map((row) => {
          const studentsCount = toNumber(row.students_count);
          return {
            rankId: toNumber(row.rank_id),
            name: String(row.name ?? ''),
            requiredPoints: toNumber(row.required_points),
            studentsCount,
            sharePercent: computeClampedPercent(studentsCount, enrolledStudents),
          };
        }),
      },
      lives: {
        enabled: livesEnabled,
        label: livesEnabled && group.livesLabel ? group.livesLabel : null,
        maxLives: livesEnabled ? maxLivesCap : null,
        startingLives: livesEnabled ? (group.startingLives ?? null) : null,
        averageLives: livesEnabled ? toNumber(economy.average_lives) : 0,
        studentsWithFullLives: livesEnabled ? toNumber(economy.students_with_full_lives) : 0,
        studentsWithZeroLives: livesEnabled ? toNumber(economy.students_with_zero_lives) : 0,
        extraLivesPurchased: livesEnabled ? toNumber(shopSummary.extra_lives_purchased) : 0,
      },
    };
  }
}
