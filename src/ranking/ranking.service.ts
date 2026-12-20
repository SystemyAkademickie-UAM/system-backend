import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Request } from 'express';
import { DataSource, In, Repository } from 'typeorm';

import { SessionService } from '../auth/session/session.service';
import { BacklogService } from '../backlog/backlog-service';
import {
  isRankingFinishedStatus,
  isRankingTargetCriterion,
  isRankingTimeRaceCriterion,
  RANKING_HISTORY_PAGE_SIZE_DEFAULT,
  RANKING_LEADERBOARD_PAGE_SIZE_DEFAULT,
  RANKING_PAGE_SIZE_MAX,
  type RankingCriterionType,
} from '../constants/ranking-constants';
import {
  ADMINISTRATOR_ROLE_NAME,
  LECTURER_ROLE_NAME,
  STUDENT_ROLE_NAME,
  SUPER_ROLE_NAME,
} from '../constants/role-name-constants';
import { EnrollmentEntity } from '../database/entities/enrollment.entity';
import { GroupEntity } from '../database/entities/group.entity';
import { ItemEntity } from '../database/entities/item.entity';
import { RankEntity } from '../database/entities/rank.entity';
import { RankingRaceResultEntity } from '../database/entities/ranking-race-result.entity';
import { RankingRaceRewardItemEntity } from '../database/entities/ranking-race-reward-item.entity';
import { RankingRaceRewardEntity } from '../database/entities/ranking-race-reward.entity';
import { RankingRaceEntity } from '../database/entities/ranking-race.entity';
import { GroupAuthorizationService } from '../groups/group-authorization.service';
import { UserRolesService } from '../user-roles/user-roles-service';
import {
  type CreateRankingRaceDto,
  type RankingRewardPlaceInputDto,
  type UpdateRankingRaceDto,
} from './dto/ranking-race.dto';
import { RankingEvaluationService } from './ranking-evaluation.service';
import {
  fetchLiveLeaderboardRows,
  formatCriterionLabelPl,
  hasStudentReachedTarget,
} from './ranking-leaderboard.queries';
import type {
  RankingGroupOverviewResponseDto,
  RankingHistoryResponseDto,
  RankingLeaderboardEntryDto,
  RankingLeaderboardResponseDto,
  RankingRaceResponseDto,
  RankingRewardOptionsResponseDto,
  RankingRewardPlaceDto,
  RankingWinnerSummaryDto,
} from './ranking.types';

interface RankingViewerContext {
  isLecturerView: boolean;
  studentAccountId: number | null;
  group: GroupEntity;
}

@Injectable()
export class RankingService {
  constructor(
    private readonly sessionService: SessionService,
    private readonly userRolesService: UserRolesService,
    private readonly groupAuthorizationService: GroupAuthorizationService,
    private readonly evaluationService: RankingEvaluationService,
    private readonly dataSource: DataSource,
    @InjectRepository(RankingRaceEntity)
    private readonly raceRepository: Repository<RankingRaceEntity>,
    @InjectRepository(RankingRaceRewardEntity)
    private readonly rewardRepository: Repository<RankingRaceRewardEntity>,
    @InjectRepository(RankingRaceRewardItemEntity)
    private readonly rewardItemRepository: Repository<RankingRaceRewardItemEntity>,
    @InjectRepository(RankingRaceResultEntity)
    private readonly resultRepository: Repository<RankingRaceResultEntity>,
    @InjectRepository(GroupEntity)
    private readonly groupRepository: Repository<GroupEntity>,
    @InjectRepository(EnrollmentEntity)
    private readonly enrollmentRepository: Repository<EnrollmentEntity>,
    @InjectRepository(RankEntity)
    private readonly rankRepository: Repository<RankEntity>,
    @InjectRepository(ItemEntity)
    private readonly itemRepository: Repository<ItemEntity>,
    @Optional() private readonly backlogService?: BacklogService,
  ) {}

  async getOverview(req: Request, groupId: number): Promise<RankingGroupOverviewResponseDto> {
    const viewer = await this.resolveViewer(req, groupId);
    await this.evaluationService.reconcileGroupDueRaces(groupId);

    const allRaces = await this.raceRepository.find({
      where: { groupId },
      order: { createdAt: 'DESC' },
    });

    const activeRaces = allRaces
      .filter((r) => r.status === 'active')
      .sort((a, b) => (a.startedAt?.getTime() ?? 0) - (b.startedAt?.getTime() ?? 0));

    const scheduledRaces = allRaces
      .filter((r) => r.status === 'scheduled')
      .sort((a, b) => {
        const aTime = a.scheduledStartAt?.getTime() ?? Number.MAX_SAFE_INTEGER;
        const bTime = b.scheduledStartAt?.getTime() ?? Number.MAX_SAFE_INTEGER;
        if (aTime !== bTime) {
          return aTime - bTime;
        }
        return b.createdAt.getTime() - a.createdAt.getTime();
      });

    const finishedRaces = allRaces
      .filter((r) => isRankingFinishedStatus(r.status))
      .sort((a, b) => (b.finishedAt?.getTime() ?? 0) - (a.finishedAt?.getTime() ?? 0));

    const latestFinished = finishedRaces[0] ?? null;
    const historyCount = Math.max(0, finishedRaces.length - 1);

    const toHydrate = [
      ...activeRaces,
      ...scheduledRaces,
      ...(latestFinished ? [latestFinished] : []),
    ];
    const hydratedMap = await this.hydrateRaces(toHydrate, groupId, viewer.isLecturerView);

    return {
      serverNow: new Date().toISOString(),
      currencyMeta: {
        name: viewer.group.currency ?? null,
        emoji: viewer.group.currencyEmoji ?? null,
      },
      showMemberAvatars: viewer.group.rankShowMemberAvatars ?? true,
      isLecturerView: viewer.isLecturerView,
      activeRaces: activeRaces.map((r) => hydratedMap.get(r.id)!),
      scheduledRaces: scheduledRaces.map((r) => hydratedMap.get(r.id)!),
      latestFinishedRace: latestFinished ? hydratedMap.get(latestFinished.id) ?? null : null,
      hasHistory: historyCount > 0,
      historyCount,
    };
  }

  async getHistory(
    req: Request,
    groupId: number,
    pageRaw?: number,
    limitRaw?: number,
  ): Promise<RankingHistoryResponseDto> {
    const viewer = await this.resolveViewer(req, groupId);
    await this.evaluationService.reconcileGroupDueRaces(groupId);

    const page = this.clampPositiveInt(pageRaw, 1, 10_000);
    const limit = this.clampPositiveInt(limitRaw, RANKING_HISTORY_PAGE_SIZE_DEFAULT, RANKING_PAGE_SIZE_MAX);

    const finishedRaces = await this.raceRepository.find({
      where: {
        groupId,
        status: In(['finished_awarded', 'finished_no_rewards']),
      },
      order: { finishedAt: 'DESC', id: 'DESC' },
    });

    // The newest finished race stays pinned at the bottom of /ranking; /ranking/history lists older ones.
    const olderRaces = finishedRaces.slice(1);
    const total = olderRaces.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const safePage = Math.min(page, totalPages);
    const startIndex = (safePage - 1) * limit;
    const pageRaces = olderRaces.slice(startIndex, startIndex + limit);

    const hydratedMap = await this.hydrateRaces(pageRaces, groupId, viewer.isLecturerView);

    return {
      serverNow: new Date().toISOString(),
      currencyMeta: {
        name: viewer.group.currency ?? null,
        emoji: viewer.group.currencyEmoji ?? null,
      },
      showMemberAvatars: viewer.group.rankShowMemberAvatars ?? true,
      isLecturerView: viewer.isLecturerView,
      items: pageRaces.map((r) => hydratedMap.get(r.id)!),
      total,
      page: safePage,
      limit,
      totalPages,
    };
  }

  async getRace(req: Request, groupId: number, raceId: number): Promise<RankingRaceResponseDto> {
    const viewer = await this.resolveViewer(req, groupId);
    await this.evaluationService.reconcileGroupDueRaces(groupId);

    const race = await this.findRaceOrFail(groupId, raceId);
    const hydratedMap = await this.hydrateRaces([race], groupId, viewer.isLecturerView);
    return hydratedMap.get(race.id)!;
  }

  async getLeaderboard(
    req: Request,
    groupId: number,
    raceId: number,
    pageRaw?: number,
    limitRaw?: number,
  ): Promise<RankingLeaderboardResponseDto> {
    const viewer = await this.resolveViewer(req, groupId);
    await this.evaluationService.reconcileGroupDueRaces(groupId);

    const race = await this.findRaceOrFail(groupId, raceId);
    const page = this.clampPositiveInt(pageRaw, 1, 10_000);
    const limit = this.clampPositiveInt(limitRaw, RANKING_LEADERBOARD_PAGE_SIZE_DEFAULT, RANKING_PAGE_SIZE_MAX);

    let entries: RankingLeaderboardEntryDto[] = [];

    if (race.status === 'active') {
      const liveRows = await fetchLiveLeaderboardRows(this.dataSource, groupId, race.criterionType);
      const lockedResults = await this.resultRepository.find({ where: { raceId: race.id } });
      const lockedByAccount = new Map<number, RankingRaceResultEntity>();
      for (const res of lockedResults) {
        if (res.winnerPlace != null) {
          lockedByAccount.set(res.studentAccountId, res);
        }
      }

      const orderedRows = [
        ...liveRows
          .filter((r) => lockedByAccount.has(r.studentAccountId))
          .sort((a, b) => {
            const pA = lockedByAccount.get(a.studentAccountId)?.winnerPlace ?? Number.MAX_SAFE_INTEGER;
            const pB = lockedByAccount.get(b.studentAccountId)?.winnerPlace ?? Number.MAX_SAFE_INTEGER;
            return pA - pB;
          }),
        ...liveRows.filter((r) => !lockedByAccount.has(r.studentAccountId)),
      ];

      entries = orderedRows.map((row, idx) => {
        const locked = lockedByAccount.get(row.studentAccountId);
        const targetReached = locked != null || hasStudentReachedTarget(row, race);
        return {
          position: idx + 1,
          studentAccountId: row.studentAccountId,
          nickname: row.nickname?.trim() || `Uczestnik #${row.studentAccountId}`,
          ...(viewer.isLecturerView
            ? {
                studentName: row.studentName ?? undefined,
                studentSurname: row.studentSurname ?? undefined,
              }
            : {}),
          avatarUrl: viewer.group.rankShowMemberAvatars ? row.avatarUrl : null,
          scoreValue: locked ? locked.scoreValue : row.scoreValue,
          rankId: row.rankId,
          rankName: row.rankName,
          rankPoints: row.rankPoints,
          isCurrentUser: viewer.studentAccountId != null && row.studentAccountId === viewer.studentAccountId,
          isWinner: locked != null,
          winnerPlace: locked?.winnerPlace ?? null,
          targetReached,
          achievedAt: locked?.achievedAt?.toISOString() ?? null,
          rewardCurrencyGranted: 0,
          rewardItemsGranted: [],
        };
      });
    } else if (isRankingFinishedStatus(race.status)) {
      const results = await this.resultRepository.find({
        where: { raceId: race.id },
        order: { rankPosition: 'ASC' },
      });
      entries = results.map((row) => ({
        position: row.rankPosition,
        studentAccountId: row.studentAccountId,
        nickname: row.nicknameSnapshot?.trim() || `Uczestnik #${row.studentAccountId}`,
        ...(viewer.isLecturerView
          ? {
              studentName: row.studentNameSnapshot ?? undefined,
              studentSurname: row.studentSurnameSnapshot ?? undefined,
            }
          : {}),
        avatarUrl: viewer.group.rankShowMemberAvatars ? row.avatarUrlSnapshot : null,
        scoreValue: row.scoreValue,
        rankId: row.rankIdSnapshot,
        rankName: row.rankNameSnapshot,
        rankPoints: null,
        isCurrentUser: viewer.studentAccountId != null && row.studentAccountId === viewer.studentAccountId,
        isWinner: row.isWinner,
        winnerPlace: row.winnerPlace,
        targetReached: row.achievedAt != null,
        achievedAt: row.achievedAt?.toISOString() ?? null,
        rewardCurrencyGranted: row.rewardCurrencyGranted ?? 0,
        rewardItemsGranted: Array.isArray(row.rewardItemsGrantedJson) ? row.rewardItemsGrantedJson : [],
      }));
    }

    const total = entries.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const safePage = Math.min(page, totalPages);
    const startIndex = (safePage - 1) * limit;
    const pageItems = entries.slice(startIndex, startIndex + limit);
    const myEntry = viewer.studentAccountId != null
      ? entries.find((e) => e.studentAccountId === viewer.studentAccountId) ?? null
      : null;

    return {
      serverNow: new Date().toISOString(),
      raceId: race.id,
      status: race.status,
      criterionType: race.criterionType,
      targetValue: race.targetValue,
      targetRankId: race.targetRankId,
      targetRankName: race.targetRankNameSnapshot,
      targetRankPoints: race.targetRankPointsSnapshot,
      winnerCount: race.winnerCount === 3 ? 3 : 1,
      endsAt: race.endsAt?.toISOString() ?? null,
      showMemberAvatars: viewer.group.rankShowMemberAvatars ?? true,
      isLecturerView: viewer.isLecturerView,
      items: pageItems,
      myEntry,
      total,
      page: safePage,
      limit,
      totalPages,
    };
  }

  async getRewardOptions(req: Request, groupId: number): Promise<RankingRewardOptionsResponseDto> {
    await this.groupAuthorizationService.assertLecturerOwnsGroupFromRequest(req, groupId);
    const ranks = await this.rankRepository.find({
      where: { groupId },
      order: { requiredPoints: 'ASC', id: 'ASC' },
    });
    const items = await this.itemRepository.find({
      where: { groupId },
      order: { name: 'ASC', id: 'ASC' },
    });

    return {
      ranks: ranks.map((r) => ({
        id: r.id,
        name: r.name,
        requiredPoints: r.requiredPoints,
        icon: r.icon,
      })),
      items: items.map((item) => ({
        id: item.id,
        name: item.name,
        imageRef: item.imageRef,
        isPublished: item.isPublished,
        isExtraLife: item.isExtraLife,
      })),
    };
  }

  async createRace(req: Request, groupId: number, dto: CreateRankingRaceDto): Promise<RankingRaceResponseDto> {
    const actorAccountId = await this.groupAuthorizationService.assertLecturerOwnsGroupFromRequest(req, groupId);
    const group = await this.findGroupOrFail(groupId);

    const validated = await this.validateAndResolveRaceConfig(groupId, {
      criterionType: dto.criterionType,
      targetValue: dto.targetValue ?? null,
      targetRankId: dto.targetRankId ?? null,
      winnerCount: dto.winnerCount === 3 ? 3 : 1,
      scheduledStartAt: dto.scheduledStartAt ? new Date(dto.scheduledStartAt) : null,
      endsAt: dto.endsAt ? new Date(dto.endsAt) : null,
      rewards: dto.rewards,
    });

    const created = await this.dataSource.transaction(async (manager) => {
      const raceRepo = manager.getRepository(RankingRaceEntity);
      const race = raceRepo.create({
        groupId,
        createdByAccountId: actorAccountId,
        title: dto.title.trim(),
        description: dto.description?.trim() ? dto.description.trim() : null,
        criterionType: dto.criterionType,
        targetValue: validated.targetValue,
        targetRankId: validated.targetRankId,
        targetRankNameSnapshot: validated.targetRankNameSnapshot,
        targetRankPointsSnapshot: validated.targetRankPointsSnapshot,
        winnerCount: validated.winnerCount,
        status: 'scheduled',
        scheduledStartAt: validated.scheduledStartAt,
        endsAt: validated.endsAt,
        startedAt: null,
        finishedAt: null,
        finishReason: null,
        startReminderSent: false,
        endReminderSent: false,
      });
      const savedRace = await raceRepo.save(race);
      await this.replaceRewardsInsideTransaction(manager, savedRace.id, validated.resolvedRewards);
      return savedRace;
    });

    if (this.backlogService) {
      const criterionLabel = formatCriterionLabelPl({ ...created, currencyName: group.currency });
      await this.backlogService.notifyEnrolledStudents(groupId, 'RANKING_CREATED', {
        message: `Utworzono nowy wyścig: "${created.title}".`,
        raceId: created.id,
        raceTitle: created.title,
        criterionLabel,
        winnerCount: created.winnerCount,
        scheduledStartAt: created.scheduledStartAt?.toISOString() ?? null,
        endsAt: created.endsAt?.toISOString() ?? null,
      });
    }

    const hydrated = await this.hydrateRaces([created], groupId, true);
    return hydrated.get(created.id)!;
  }

  async updateRace(
    req: Request,
    groupId: number,
    raceId: number,
    dto: UpdateRankingRaceDto,
  ): Promise<RankingRaceResponseDto> {
    await this.groupAuthorizationService.assertLecturerOwnsGroupFromRequest(req, groupId);
    const race = await this.findRaceOrFail(groupId, raceId);
    if (race.status !== 'scheduled') {
      throw new BadRequestException('Można edytować wyłącznie wyścigi, które jeszcze nie wystartowały.');
    }

    const existingRewards = await this.loadRewardsForRaces([race.id]);
    const existingRewardInputs: RankingRewardPlaceInputDto[] = (existingRewards.get(race.id) ?? []).map((r) => ({
      place: r.place,
      currencyAmount: r.currencyAmount,
      items: r.items
        .filter((item) => item.itemId != null)
        .map((item) => ({ itemId: item.itemId!, quantity: item.quantity })),
    }));

    const mergedCriterion = dto.criterionType ?? race.criterionType;
    const mergedWinnerCount = (dto.winnerCount ?? race.winnerCount) === 3 ? 3 : 1;
    const mergedScheduledStart = dto.scheduledStartAt !== undefined
      ? (dto.scheduledStartAt ? new Date(dto.scheduledStartAt) : null)
      : race.scheduledStartAt;
    const mergedEndsAt = dto.endsAt !== undefined
      ? (dto.endsAt ? new Date(dto.endsAt) : null)
      : race.endsAt;

    const validated = await this.validateAndResolveRaceConfig(groupId, {
      criterionType: mergedCriterion,
      targetValue: dto.targetValue !== undefined ? (dto.targetValue ?? null) : race.targetValue,
      targetRankId: dto.targetRankId !== undefined ? (dto.targetRankId ?? null) : race.targetRankId,
      winnerCount: mergedWinnerCount,
      scheduledStartAt: mergedScheduledStart,
      endsAt: mergedEndsAt,
      rewards: dto.rewards ?? existingRewardInputs,
    });

    const updated = await this.dataSource.transaction(async (manager) => {
      const raceRepo = manager.getRepository(RankingRaceEntity);
      const locked = await raceRepo.findOne({ where: { id: race.id, groupId }, lock: { mode: 'pessimistic_write' } });
      if (!locked || locked.status !== 'scheduled') {
        throw new BadRequestException('Wyścig został już uruchomiony i nie może być edytowany.');
      }
      if (dto.title !== undefined) {
        locked.title = dto.title.trim();
      }
      if (dto.description !== undefined) {
        locked.description = dto.description?.trim() ? dto.description.trim() : null;
      }
      locked.criterionType = mergedCriterion;
      locked.targetValue = validated.targetValue;
      locked.targetRankId = validated.targetRankId;
      locked.targetRankNameSnapshot = validated.targetRankNameSnapshot;
      locked.targetRankPointsSnapshot = validated.targetRankPointsSnapshot;
      locked.winnerCount = validated.winnerCount;
      locked.scheduledStartAt = validated.scheduledStartAt;
      locked.endsAt = validated.endsAt;
      locked.startReminderSent = false;
      locked.endReminderSent = false;

      const saved = await raceRepo.save(locked);
      await this.replaceRewardsInsideTransaction(manager, saved.id, validated.resolvedRewards);
      return saved;
    });

    const hydrated = await this.hydrateRaces([updated], groupId, true);
    return hydrated.get(updated.id)!;
  }

  async deleteRace(req: Request, groupId: number, raceId: number): Promise<{ deleted: boolean }> {
    await this.groupAuthorizationService.assertLecturerOwnsGroupFromRequest(req, groupId);
    const race = await this.findRaceOrFail(groupId, raceId);
    if (race.status !== 'scheduled') {
      throw new BadRequestException('Można usunąć wyłącznie wyścig, który jeszcze nie wystartował.');
    }

    await this.raceRepository.delete({ id: race.id, groupId, status: 'scheduled' });

    if (this.backlogService) {
      await this.backlogService.notifyEnrolledStudents(groupId, 'RANKING_CANCELLED', {
        message: `Zaplanowany wyścig "${race.title}" został odwołany.`,
        raceId: race.id,
        raceTitle: race.title,
      });
    }

    return { deleted: true };
  }

  async startRace(req: Request, groupId: number, raceId: number): Promise<RankingRaceResponseDto> {
    await this.groupAuthorizationService.assertLecturerOwnsGroupFromRequest(req, groupId);
    const race = await this.findRaceOrFail(groupId, raceId);
    if (race.status !== 'scheduled') {
      throw new BadRequestException('Wyścig został już uruchomiony lub zakończony.');
    }

    const started = await this.evaluationService.startRaceById(race.id, new Date());
    if (!started) {
      throw new BadRequestException('Nie udało się uruchomić wyścigu.');
    }
    const hydrated = await this.hydrateRaces([started], groupId, true);
    return hydrated.get(started.id)!;
  }

  async finishRace(
    req: Request,
    groupId: number,
    raceId: number,
    awardRewards: boolean,
  ): Promise<RankingRaceResponseDto> {
    await this.groupAuthorizationService.assertLecturerOwnsGroupFromRequest(req, groupId);
    const race = await this.findRaceOrFail(groupId, raceId);
    if (race.status !== 'active') {
      throw new BadRequestException('Można zakończyć wyłącznie aktywny wyścig.');
    }

    const reason = awardRewards ? 'manual_awarded' : 'manual_no_rewards';
    const outcome = await this.evaluationService.finishRaceById(race.id, awardRewards, reason, new Date());
    if (!outcome) {
      throw new BadRequestException('Nie udało się zakończyć wyścigu.');
    }
    if (awardRewards && outcome.winners.some((w) => w.currencyGranted > 0)) {
      await this.evaluationService.evaluateGroupActiveRaces(groupId, 1);
    }

    const hydrated = await this.hydrateRaces([outcome.race], groupId, true);
    return hydrated.get(outcome.race.id)!;
  }

  private async validateAndResolveRaceConfig(
    groupId: number,
    input: {
      criterionType: RankingCriterionType;
      targetValue: number | null;
      targetRankId: number | null;
      winnerCount: 1 | 3;
      scheduledStartAt: Date | null;
      endsAt: Date | null;
      rewards: RankingRewardPlaceInputDto[];
    },
  ): Promise<{
    targetValue: number | null;
    targetRankId: number | null;
    targetRankNameSnapshot: string | null;
    targetRankPointsSnapshot: number | null;
    winnerCount: 1 | 3;
    scheduledStartAt: Date | null;
    endsAt: Date | null;
    resolvedRewards: Array<{
      place: number;
      currencyAmount: number;
      items: Array<{ itemId: number; itemNameSnapshot: string; quantity: number }>;
    }>;
  }> {
    let targetValue: number | null = null;
    let targetRankId: number | null = null;
    let targetRankNameSnapshot: string | null = null;
    let targetRankPointsSnapshot: number | null = null;

    if (
      input.criterionType === 'currency_target'
      || input.criterionType === 'badges_target'
      || input.criterionType === 'activities_target'
    ) {
      if (input.targetValue == null || !Number.isInteger(input.targetValue) || input.targetValue < 1) {
        throw new BadRequestException('Podaj dodatnią wartość celu dla wybranego kryterium.');
      }
      targetValue = input.targetValue;
    } else if (input.criterionType === 'rank_target') {
      if (input.targetRankId == null) {
        throw new BadRequestException('Wybierz docelową rangę z grupy.');
      }
      const rank = await this.rankRepository.findOne({ where: { id: input.targetRankId, groupId } });
      if (!rank) {
        throw new BadRequestException('Wybrana ranga nie należy do tej grupy.');
      }
      targetRankId = rank.id;
      targetRankNameSnapshot = rank.name;
      targetRankPointsSnapshot = rank.requiredPoints;
    }

    const now = Date.now();
    if (input.scheduledStartAt && Number.isNaN(input.scheduledStartAt.getTime())) {
      throw new BadRequestException('Nieprawidłowa data automatycznego startu.');
    }
    if (input.endsAt && Number.isNaN(input.endsAt.getTime())) {
      throw new BadRequestException('Nieprawidłowa data zakończenia wyścigu.');
    }

    if (isRankingTimeRaceCriterion(input.criterionType)) {
      if (!input.endsAt) {
        throw new BadRequestException('Wyścig z czasem wymaga podania daty zakończenia.');
      }
      if (input.endsAt.getTime() <= now) {
        throw new BadRequestException('Data zakończenia wyścigu musi być w przyszłości.');
      }
    } else if (isRankingTargetCriterion(input.criterionType) && input.endsAt && input.endsAt.getTime() <= now) {
      throw new BadRequestException('Data zakończenia wyścigu musi być w przyszłości.');
    }

    if (input.scheduledStartAt && input.endsAt && input.endsAt.getTime() <= input.scheduledStartAt.getTime()) {
      throw new BadRequestException('Data zakończenia musi być późniejsza niż data startu.');
    }

    const requestedPlaces = new Map<number, RankingRewardPlaceInputDto>();
    for (const reward of input.rewards ?? []) {
      if (reward.place > input.winnerCount) {
        continue;
      }
      requestedPlaces.set(reward.place, reward);
    }

    const allItemIds = Array.from(
      new Set(
        Array.from(requestedPlaces.values())
          .flatMap((r) => r.items ?? [])
          .map((item) => item.itemId),
      ),
    );

    const itemsById = new Map<number, ItemEntity>();
    if (allItemIds.length > 0) {
      const dbItems = await this.itemRepository.find({ where: { groupId, id: In(allItemIds) } });
      for (const dbItem of dbItems) {
        itemsById.set(dbItem.id, dbItem);
      }
      for (const itemId of allItemIds) {
        if (!itemsById.has(itemId)) {
          throw new BadRequestException(`Przedmiot ID ${itemId} nie należy do tej grupy.`);
        }
      }
    }

    const resolvedRewards: Array<{
      place: number;
      currencyAmount: number;
      items: Array<{ itemId: number; itemNameSnapshot: string; quantity: number }>;
    }> = [];

    for (let place = 1; place <= input.winnerCount; place += 1) {
      const placeInput = requestedPlaces.get(place);
      const currencyAmount = placeInput?.currencyAmount ?? 0;
      const mergedItems = new Map<number, number>();
      for (const item of placeInput?.items ?? []) {
        mergedItems.set(item.itemId, (mergedItems.get(item.itemId) ?? 0) + item.quantity);
      }
      const items = Array.from(mergedItems.entries()).map(([itemId, quantity]) => ({
        itemId,
        itemNameSnapshot: itemsById.get(itemId)!.name,
        quantity,
      }));
      resolvedRewards.push({ place, currencyAmount, items });
    }

    return {
      targetValue,
      targetRankId,
      targetRankNameSnapshot,
      targetRankPointsSnapshot,
      winnerCount: input.winnerCount,
      scheduledStartAt: input.scheduledStartAt,
      endsAt: input.endsAt,
      resolvedRewards,
    };
  }

  private async replaceRewardsInsideTransaction(
    manager: DataSource['manager'],
    raceId: number,
    rewards: Array<{
      place: number;
      currencyAmount: number;
      items: Array<{ itemId: number; itemNameSnapshot: string; quantity: number }>;
    }>,
  ): Promise<void> {
    const rewardRepo = manager.getRepository(RankingRaceRewardEntity);
    const rewardItemRepo = manager.getRepository(RankingRaceRewardItemEntity);

    await rewardRepo.delete({ raceId });

    for (const reward of rewards) {
      const savedReward = await rewardRepo.save(
        rewardRepo.create({
          raceId,
          place: reward.place,
          currencyAmount: reward.currencyAmount,
        }),
      );
      if (reward.items.length > 0) {
        await rewardItemRepo.save(
          reward.items.map((item) =>
            rewardItemRepo.create({
              rewardId: savedReward.id,
              itemId: item.itemId,
              itemNameSnapshot: item.itemNameSnapshot,
              quantity: item.quantity,
            }),
          ),
        );
      }
    }
  }

  private async hydrateRaces(
    races: RankingRaceEntity[],
    groupId: number,
    isLecturerView: boolean,
  ): Promise<Map<number, RankingRaceResponseDto>> {
    const result = new Map<number, RankingRaceResponseDto>();
    if (races.length === 0) {
      return result;
    }

    const raceIds = races.map((r) => r.id);
    const [rewardsByRace, resultsAll, group, enrolledCount] = await Promise.all([
      this.loadRewardsForRaces(raceIds),
      this.resultRepository.find({
        where: { raceId: In(raceIds) },
        order: { rankPosition: 'ASC' },
      }),
      this.groupRepository.findOne({ where: { id: groupId }, select: ['rankShowMemberAvatars', 'teacherAccountId'] }),
      this.dataSource.query<Array<{ count: string }>>(
        `SELECT COUNT(*)::text AS count
         FROM gamification.enrollments e
         JOIN education.groups g ON g.id = e.group_id
         WHERE e.group_id = $1
           AND e.student_account_id <> g.teacher_account_id`,
        [groupId],
      ),
    ]);

    const showAvatars = group?.rankShowMemberAvatars ?? true;
    const liveParticipantCount = Number(enrolledCount[0]?.count ?? 0);

    const resultsByRace = new Map<number, RankingRaceResultEntity[]>();
    for (const row of resultsAll) {
      const list = resultsByRace.get(row.raceId) ?? [];
      list.push(row);
      resultsByRace.set(row.raceId, list);
    }

    for (const race of races) {
      const raceResults = resultsByRace.get(race.id) ?? [];
      const winners: RankingWinnerSummaryDto[] = raceResults
        .filter((r) => r.winnerPlace != null && (race.status === 'active' || r.isWinner))
        .sort((a, b) => (a.winnerPlace ?? 99) - (b.winnerPlace ?? 99))
        .map((r) => ({
          place: r.winnerPlace!,
          studentAccountId: r.studentAccountId,
          nickname: r.nicknameSnapshot?.trim() || `Uczestnik #${r.studentAccountId}`,
          ...(isLecturerView
            ? {
                studentName: r.studentNameSnapshot ?? undefined,
                studentSurname: r.studentSurnameSnapshot ?? undefined,
              }
            : {}),
          avatarUrl: showAvatars ? r.avatarUrlSnapshot : null,
          scoreValue: r.scoreValue,
          rankName: r.rankNameSnapshot,
          achievedAt: r.achievedAt?.toISOString() ?? null,
          rewardCurrencyGranted: r.rewardCurrencyGranted ?? 0,
          rewardItemsGranted: Array.isArray(r.rewardItemsGrantedJson) ? r.rewardItemsGrantedJson : [],
        }));

      result.set(race.id, {
        id: race.id,
        groupId: race.groupId,
        title: race.title,
        description: race.description,
        criterionType: race.criterionType,
        targetValue: race.targetValue,
        targetRankId: race.targetRankId,
        targetRankName: race.targetRankNameSnapshot,
        targetRankPoints: race.targetRankPointsSnapshot,
        winnerCount: race.winnerCount === 3 ? 3 : 1,
        status: race.status,
        scheduledStartAt: race.scheduledStartAt?.toISOString() ?? null,
        startedAt: race.startedAt?.toISOString() ?? null,
        endsAt: race.endsAt?.toISOString() ?? null,
        finishedAt: race.finishedAt?.toISOString() ?? null,
        finishReason: race.finishReason,
        rewards: rewardsByRace.get(race.id) ?? [],
        winners,
        participantCount: isRankingFinishedStatus(race.status) ? raceResults.length : liveParticipantCount,
        createdAt: race.createdAt.toISOString(),
        updatedAt: race.updatedAt.toISOString(),
      });
    }

    return result;
  }

  private async loadRewardsForRaces(raceIds: number[]): Promise<Map<number, RankingRewardPlaceDto[]>> {
    const map = new Map<number, RankingRewardPlaceDto[]>();
    if (raceIds.length === 0) {
      return map;
    }

    const rewardRows = await this.rewardRepository.find({
      where: { raceId: In(raceIds) },
      order: { place: 'ASC' },
    });
    const rewardIds = rewardRows.map((r) => r.id);
    const rewardItems = rewardIds.length > 0
      ? await this.rewardItemRepository.find({ where: { rewardId: In(rewardIds) }, order: { id: 'ASC' } })
      : [];

    const itemIds = Array.from(
      new Set(rewardItems.map((ri) => ri.itemId).filter((id): id is number => id != null)),
    );
    const dbItems = itemIds.length > 0
      ? await this.itemRepository.find({ where: { id: In(itemIds) }, select: ['id', 'imageRef', 'isExtraLife'] })
      : [];
    const itemMetaById = new Map(dbItems.map((item) => [item.id, item]));

    for (const rewardRow of rewardRows) {
      const list = map.get(rewardRow.raceId) ?? [];
      list.push({
        place: rewardRow.place,
        currencyAmount: rewardRow.currencyAmount ?? 0,
        items: rewardItems
          .filter((ri) => ri.rewardId === rewardRow.id)
          .map((ri) => {
            const meta = ri.itemId != null ? itemMetaById.get(ri.itemId) : undefined;
            return {
              itemId: ri.itemId,
              itemName: ri.itemNameSnapshot,
              quantity: ri.quantity,
              imageRef: meta?.imageRef ?? null,
              isExtraLife: meta?.isExtraLife ?? false,
            };
          }),
      });
      map.set(rewardRow.raceId, list);
    }

    return map;
  }

  private async resolveViewer(req: Request, groupId: number): Promise<RankingViewerContext> {
    const subject = await this.sessionService.resolveSubjectFromRequest(req);
    if (!subject) {
      throw new UnauthorizedException('Not authorized');
    }
    const group = await this.findGroupOrFail(groupId);

    const isOwner = await this.groupAuthorizationService.isLecturerOwner(
      subject.userId,
      groupId,
      subject.organizationId,
    );
    if (isOwner) {
      return { isLecturerView: true, studentAccountId: null, group };
    }

    const isSuper = await this.userRolesService.userHasRole(subject.userId, SUPER_ROLE_NAME);
    const isAdmin = subject.organizationId != null
      ? await this.userRolesService.userHasRoleInOrganization(
          subject.userId,
          subject.organizationId,
          ADMINISTRATOR_ROLE_NAME,
        )
      : await this.userRolesService.userHasRole(subject.userId, ADMINISTRATOR_ROLE_NAME);
    if (isSuper || isAdmin) {
      return { isLecturerView: true, studentAccountId: null, group };
    }

    const primaryRole = await this.userRolesService.resolvePrimaryRoleForUser(subject.userId);
    if (primaryRole === LECTURER_ROLE_NAME) {
      throw new ForbiddenException('Not authorized to access this group ranking');
    }

    const studentAccountId = subject.organizationId != null
      ? await this.userRolesService.findAccountIdForRoleInOrganization(
          subject.userId,
          subject.organizationId,
          STUDENT_ROLE_NAME,
        )
      : await this.userRolesService.findAccountIdForRole(subject.userId, STUDENT_ROLE_NAME);

    if (studentAccountId === null) {
      throw new ForbiddenException('Not authorized');
    }

    const enrolled = await this.enrollmentRepository.exist({
      where: { groupId, studentAccountId },
    });
    if (!enrolled) {
      throw new ForbiddenException('You are not enrolled in this group');
    }

    return { isLecturerView: false, studentAccountId, group };
  }

  private async findGroupOrFail(groupId: number): Promise<GroupEntity> {
    const group = await this.groupRepository.findOne({ where: { id: groupId } });
    if (!group) {
      throw new NotFoundException(`Group ${groupId} not found`);
    }
    return group;
  }

  private async findRaceOrFail(groupId: number, raceId: number): Promise<RankingRaceEntity> {
    const race = await this.raceRepository.findOne({ where: { id: raceId, groupId } });
    if (!race) {
      throw new NotFoundException(`Ranking race ${raceId} not found in group ${groupId}`);
    }
    return race;
  }

  private clampPositiveInt(raw: number | undefined, fallback: number, max: number): number {
    if (raw == null || !Number.isFinite(raw) || raw < 1) {
      return fallback;
    }
    return Math.min(max, Math.floor(raw));
  }
}
