import { Injectable, Logger, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, Repository } from 'typeorm';

import { BacklogService } from '../backlog/backlog-service';
import {
  isRankingTargetCriterion,
  RANKING_REMINDER_WINDOW_MS,
  type RankingFinishReason,
} from '../constants/ranking-constants';
import { EarnedItemEntity } from '../database/entities/earned-item.entity';
import { GroupEntity } from '../database/entities/group.entity';
import { ItemEntity } from '../database/entities/item.entity';
import { RankEntity } from '../database/entities/rank.entity';
import {
  type GrantedRewardItemSnapshot,
  RankingRaceResultEntity,
} from '../database/entities/ranking-race-result.entity';
import { RankingRaceRewardItemEntity } from '../database/entities/ranking-race-reward-item.entity';
import { RankingRaceRewardEntity } from '../database/entities/ranking-race-reward.entity';
import { RankingRaceEntity } from '../database/entities/ranking-race.entity';
import { StudentStatsEntity } from '../database/entities/student-stats.entity';
import {
  fetchLiveLeaderboardRows,
  formatCriterionLabelPl,
  hasStudentReachedTarget,
} from './ranking-leaderboard.queries';
import type { RawLiveLeaderboardRow } from './ranking.types';

const RACE_WRITE_LOCK = { mode: 'pessimistic_write' as const };
const MAX_EVALUATION_DEPTH = 2;

export interface FinishRaceResult {
  race: RankingRaceEntity;
  winners: Array<{
    place: number;
    studentAccountId: number;
    nickname: string;
    scoreValue: number;
    currencyGranted: number;
    itemsGranted: GrantedRewardItemSnapshot[];
  }>;
}

@Injectable()
export class RankingEvaluationService {
  private readonly logger = new Logger(RankingEvaluationService.name);

  constructor(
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
    @Optional() private readonly backlogService?: BacklogService,
  ) {}

  /**
   * Reconciles scheduled starts, reminders, and expired deadlines for a single group.
   * Safe to invoke opportunistically on read endpoints because transitions use row locks.
   */
  async reconcileGroupDueRaces(groupId: number, now: Date = new Date()): Promise<void> {
    const candidates = await this.raceRepository.find({
      where: { groupId, status: In(['scheduled', 'active']) },
      select: ['id', 'status', 'scheduledStartAt', 'endsAt', 'startReminderSent', 'endReminderSent'],
    });

    for (const candidate of candidates) {
      if (candidate.status === 'scheduled' && candidate.scheduledStartAt) {
        const diffMs = candidate.scheduledStartAt.getTime() - now.getTime();
        if (diffMs <= 0) {
          await this.startRaceById(candidate.id, now);
          continue;
        }
        if (!candidate.startReminderSent && diffMs <= RANKING_REMINDER_WINDOW_MS) {
          await this.sendUpcomingStartReminder(candidate.id);
        }
      } else if (candidate.status === 'active' && candidate.endsAt) {
        const diffMs = candidate.endsAt.getTime() - now.getTime();
        if (diffMs <= 0) {
          await this.finishRaceById(candidate.id, true, 'time_ended', now);
          continue;
        }
        if (!candidate.endReminderSent && diffMs <= RANKING_REMINDER_WINDOW_MS) {
          await this.sendEndingSoonReminder(candidate.id);
        }
      }
    }
  }

  /**
   * Processes all due scheduled/active races across every group (invoked by cron scheduler).
   */
  async reconcileAllDueRaces(now: Date = new Date()): Promise<void> {
    const candidates = await this.raceRepository.find({
      where: { status: In(['scheduled', 'active']) },
      select: ['id', 'groupId', 'status', 'scheduledStartAt', 'endsAt', 'startReminderSent', 'endReminderSent'],
    });

    for (const candidate of candidates) {
      try {
        if (candidate.status === 'scheduled' && candidate.scheduledStartAt) {
          const diffMs = candidate.scheduledStartAt.getTime() - now.getTime();
          if (diffMs <= 0) {
            await this.startRaceById(candidate.id, now);
          } else if (!candidate.startReminderSent && diffMs <= RANKING_REMINDER_WINDOW_MS) {
            await this.sendUpcomingStartReminder(candidate.id);
          }
        } else if (candidate.status === 'active' && candidate.endsAt) {
          const diffMs = candidate.endsAt.getTime() - now.getTime();
          if (diffMs <= 0) {
            await this.finishRaceById(candidate.id, true, 'time_ended', now);
          } else if (!candidate.endReminderSent && diffMs <= RANKING_REMINDER_WINDOW_MS) {
            await this.sendEndingSoonReminder(candidate.id);
          }
        }
      } catch (err: unknown) {
        this.logger.error(
          `Failed reconciling ranking race id=${candidate.id}: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }
  }

  /**
   * Evaluates every active target race in a group after a student stat/rank/badge/activity change.
   * Never throws back to the caller so primary gamification updates cannot be disrupted.
   */
  async evaluateGroupActiveRaces(groupId: number, depth = 0): Promise<void> {
    if (depth >= MAX_EVALUATION_DEPTH) {
      return;
    }
    try {
      const activeRaces = await this.raceRepository.find({
        where: { groupId, status: 'active' },
        select: ['id', 'criterionType', 'endsAt'],
      });
      if (activeRaces.length === 0) {
        return;
      }

      const now = new Date();
      for (const race of activeRaces) {
        if (race.endsAt && race.endsAt.getTime() <= now.getTime()) {
          const result = await this.finishRaceById(race.id, true, 'time_ended', now);
          if (result && result.winners.some((w) => w.currencyGranted > 0)) {
            await this.evaluateGroupActiveRaces(groupId, depth + 1);
          }
          continue;
        }
        if (isRankingTargetCriterion(race.criterionType)) {
          await this.evaluateTargetRace(race.id, depth, now);
        }
      }
    } catch (err: unknown) {
      this.logger.error(
        `Failed evaluating active ranking races for group ${groupId}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  /**
   * Transitions a `scheduled` race to `active` atomically, notifies students and lecturer,
   * and evaluates target criteria immediately.
   */
  async startRaceById(raceId: number, now: Date = new Date()): Promise<RankingRaceEntity | null> {
    const started = await this.dataSource.transaction(async (manager) => {
      const raceRepo = manager.getRepository(RankingRaceEntity);
      const race = await raceRepo.findOne({ where: { id: raceId }, lock: RACE_WRITE_LOCK });
      if (!race || race.status !== 'scheduled') {
        return null;
      }
      race.status = 'active';
      race.startedAt = now;
      race.startReminderSent = true;
      return raceRepo.save(race);
    });

    if (!started) {
      return null;
    }

    await this.notifyRaceStarted(started);

    if (isRankingTargetCriterion(started.criterionType)) {
      await this.evaluateTargetRace(started.id, 0, now);
    }

    const refreshed = await this.raceRepository.findOne({ where: { id: started.id } });
    return refreshed ?? started;
  }

  /**
   * Finishes an active race atomically (either awarding configured podium rewards or not),
   * persists an immutable leaderboard snapshot, and sends notifications.
   */
  async finishRaceById(
    raceId: number,
    awardRewards: boolean,
    reason: RankingFinishReason,
    now: Date = new Date(),
  ): Promise<FinishRaceResult | null> {
    const outcome = await this.dataSource.transaction(async (manager) => {
      const raceRepo = manager.getRepository(RankingRaceEntity);
      const race = await raceRepo.findOne({ where: { id: raceId }, lock: RACE_WRITE_LOCK });
      if (!race || race.status !== 'active') {
        return null;
      }
      return this.finalizeRaceInsideTransaction(manager, race, awardRewards, reason, now);
    });

    if (!outcome) {
      return null;
    }

    await this.notifyRaceFinished(outcome, awardRewards);
    return outcome;
  }

  private async evaluateTargetRace(raceId: number, depth: number, now: Date): Promise<void> {
    let lockedNewFinishers: Array<{
      studentAccountId: number;
      nickname: string;
      place: number;
      race: RankingRaceEntity;
    }> = [];
    let finishedOutcome: FinishRaceResult | null = null;

    await this.dataSource.transaction(async (manager) => {
      const raceRepo = manager.getRepository(RankingRaceEntity);
      const resultRepo = manager.getRepository(RankingRaceResultEntity);

      const race = await raceRepo.findOne({ where: { id: raceId }, lock: RACE_WRITE_LOCK });
      if (!race || race.status !== 'active' || !isRankingTargetCriterion(race.criterionType)) {
        return;
      }

      const existingLocked = await resultRepo.find({
        where: { raceId: race.id },
        order: { winnerPlace: 'ASC' },
      });
      const lockedByAccount = new Map<number, RankingRaceResultEntity>();
      const takenPlaces = new Set<number>();
      for (const row of existingLocked) {
        if (row.winnerPlace != null) {
          lockedByAccount.set(row.studentAccountId, row);
          takenPlaces.add(row.winnerPlace);
        }
      }

      const liveRows = await fetchLiveLeaderboardRows(manager, race.groupId, race.criterionType);
      const eligibleNew = liveRows.filter(
        (row) => !lockedByAccount.has(row.studentAccountId) && hasStudentReachedTarget(row, race),
      );

      let nextPlace = 1;
      for (const candidate of eligibleNew) {
        while (takenPlaces.has(nextPlace) && nextPlace <= race.winnerCount) {
          nextPlace += 1;
        }
        if (nextPlace > race.winnerCount) {
          break;
        }
        takenPlaces.add(nextPlace);

        const existingRow = existingLocked.find((r) => r.studentAccountId === candidate.studentAccountId);
        const lockRow = existingRow ?? resultRepo.create({
          raceId: race.id,
          enrollmentId: candidate.enrollmentId,
          studentAccountId: candidate.studentAccountId,
        });

        lockRow.enrollmentId = candidate.enrollmentId;
        lockRow.nicknameSnapshot = candidate.nickname;
        lockRow.studentNameSnapshot = candidate.studentName;
        lockRow.studentSurnameSnapshot = candidate.studentSurname;
        lockRow.avatarUrlSnapshot = candidate.avatarUrl;
        lockRow.rankPosition = nextPlace;
        lockRow.scoreValue = candidate.scoreValue;
        lockRow.rankIdSnapshot = candidate.rankId;
        lockRow.rankNameSnapshot = candidate.rankName;
        lockRow.isWinner = true;
        lockRow.winnerPlace = nextPlace;
        lockRow.achievedAt = now;
        lockRow.recordedAt = now;

        await resultRepo.save(lockRow);
        lockedByAccount.set(candidate.studentAccountId, lockRow);

        lockedNewFinishers.push({
          studentAccountId: candidate.studentAccountId,
          nickname: candidate.nickname ?? `Uczestnik #${candidate.studentAccountId}`,
          place: nextPlace,
          race,
        });
      }

      if (takenPlaces.size >= race.winnerCount) {
        finishedOutcome = await this.finalizeRaceInsideTransaction(
          manager,
          race,
          true,
          'criterion_reached',
          now,
        );
      }
    });

    if (finishedOutcome) {
      await this.notifyRaceFinished(finishedOutcome, true);
      if ((finishedOutcome as FinishRaceResult).winners.some((w) => w.currencyGranted > 0)) {
        await this.evaluateGroupActiveRaces((finishedOutcome as FinishRaceResult).race.groupId, depth + 1);
      }
      return;
    }

    for (const finisher of lockedNewFinishers) {
      await this.notifyPodiumReached(finisher.race, finisher.studentAccountId, finisher.nickname, finisher.place);
    }
  }

  private async finalizeRaceInsideTransaction(
    manager: EntityManager,
    race: RankingRaceEntity,
    awardRewards: boolean,
    reason: RankingFinishReason,
    now: Date,
  ): Promise<FinishRaceResult> {
    const resultRepo = manager.getRepository(RankingRaceResultEntity);
    const rewardRepo = manager.getRepository(RankingRaceRewardEntity);
    const rewardItemRepo = manager.getRepository(RankingRaceRewardItemEntity);
    const groupRepo = manager.getRepository(GroupEntity);

    const group = await groupRepo.findOne({ where: { id: race.groupId } });
    const liveRows = await fetchLiveLeaderboardRows(manager, race.groupId, race.criterionType);
    const existingResults = await resultRepo.find({ where: { raceId: race.id } });
    const lockedByAccount = new Map<number, RankingRaceResultEntity>();
    for (const res of existingResults) {
      if (res.winnerPlace != null) {
        lockedByAccount.set(res.studentAccountId, res);
      }
    }

    const orderedRows = this.orderWithLockedPodium(liveRows, lockedByAccount);
    const rewardRows = await rewardRepo.find({ where: { raceId: race.id } });
    const rewardIds = rewardRows.map((r) => r.id);
    const rewardItems = rewardIds.length > 0
      ? await rewardItemRepo.find({ where: { rewardId: In(rewardIds) } })
      : [];

    const rewardByPlace = new Map<number, { currencyAmount: number; items: RankingRaceRewardItemEntity[] }>();
    for (const rewardRow of rewardRows) {
      rewardByPlace.set(rewardRow.place, {
        currencyAmount: rewardRow.currencyAmount ?? 0,
        items: rewardItems.filter((item) => item.rewardId === rewardRow.id),
      });
    }

    const winners: FinishRaceResult['winners'] = [];
    const resultsToSave: RankingRaceResultEntity[] = [];

    for (let index = 0; index < orderedRows.length; index += 1) {
      const row = orderedRows[index];
      const position = index + 1;
      const existing = existingResults.find((r) => r.studentAccountId === row.studentAccountId);
      const isWinner = position <= race.winnerCount;
      const winnerPlace = isWinner ? position : null;

      let currencyGranted = 0;
      let itemsGranted: GrantedRewardItemSnapshot[] = [];

      if (awardRewards && isWinner && winnerPlace != null) {
        const placeReward = rewardByPlace.get(winnerPlace);
        if (placeReward) {
          const granted = await this.grantRewardToStudent(
            manager,
            race.groupId,
            group?.lives ?? null,
            row.enrollmentId,
            placeReward.currencyAmount,
            placeReward.items,
          );
          currencyGranted = granted.currencyGranted;
          itemsGranted = granted.itemsGranted;
        }
        winners.push({
          place: winnerPlace,
          studentAccountId: row.studentAccountId,
          nickname: row.nickname ?? `Uczestnik #${row.studentAccountId}`,
          scoreValue: row.scoreValue,
          currencyGranted,
          itemsGranted,
        });
      }

      const entity = existing ?? resultRepo.create({
        raceId: race.id,
        enrollmentId: row.enrollmentId,
        studentAccountId: row.studentAccountId,
      });

      entity.enrollmentId = row.enrollmentId;
      entity.nicknameSnapshot = row.nickname;
      entity.studentNameSnapshot = row.studentName;
      entity.studentSurnameSnapshot = row.studentSurname;
      entity.avatarUrlSnapshot = row.avatarUrl;
      entity.rankPosition = position;
      entity.scoreValue = existing?.winnerPlace != null ? existing.scoreValue : row.scoreValue;
      entity.rankIdSnapshot = row.rankId;
      entity.rankNameSnapshot = row.rankName;
      entity.isWinner = awardRewards && isWinner;
      entity.winnerPlace = isWinner ? winnerPlace : null;
      entity.achievedAt = existing?.achievedAt ?? (isWinner ? now : null);
      entity.rewardCurrencyGranted = currencyGranted;
      entity.rewardItemsGrantedJson = itemsGranted;
      entity.recordedAt = now;

      resultsToSave.push(entity);
    }

    if (resultsToSave.length > 0) {
      await resultRepo.save(resultsToSave, { chunk: 100 });
    }

    race.status = awardRewards ? 'finished_awarded' : 'finished_no_rewards';
    race.finishedAt = now;
    race.finishReason = reason;
    race.endReminderSent = true;
    await manager.getRepository(RankingRaceEntity).save(race);

    return { race, winners };
  }

  private orderWithLockedPodium(
    liveRows: RawLiveLeaderboardRow[],
    lockedByAccount: ReadonlyMap<number, RankingRaceResultEntity>,
  ): RawLiveLeaderboardRow[] {
    const lockedEntries = liveRows
      .filter((row) => lockedByAccount.has(row.studentAccountId))
      .sort((a, b) => {
        const placeA = lockedByAccount.get(a.studentAccountId)?.winnerPlace ?? Number.MAX_SAFE_INTEGER;
        const placeB = lockedByAccount.get(b.studentAccountId)?.winnerPlace ?? Number.MAX_SAFE_INTEGER;
        return placeA - placeB;
      });
    const remainingEntries = liveRows.filter((row) => !lockedByAccount.has(row.studentAccountId));
    return [...lockedEntries, ...remainingEntries];
  }

  private async grantRewardToStudent(
    manager: EntityManager,
    groupId: number,
    maxLives: number | null,
    enrollmentId: number,
    currencyAmount: number,
    rewardItems: RankingRaceRewardItemEntity[],
  ): Promise<{ currencyGranted: number; itemsGranted: GrantedRewardItemSnapshot[] }> {
    const statsRepo = manager.getRepository(StudentStatsEntity);
    const rankRepo = manager.getRepository(RankEntity);
    const itemRepo = manager.getRepository(ItemEntity);
    const earnedItemRepo = manager.getRepository(EarnedItemEntity);

    let currencyGranted = 0;
    const itemsGranted: GrantedRewardItemSnapshot[] = [];

    let stats: StudentStatsEntity | null = null;
    const ensureStats = async (): Promise<StudentStatsEntity> => {
      if (stats) {
        return stats;
      }
      stats = await statsRepo.findOne({
        where: { enrollmentId },
        lock: RACE_WRITE_LOCK,
      });
      if (!stats) {
        stats = statsRepo.create({
          enrollmentId,
          currency: 0,
          totalEarned: 0,
          rankId: null,
          autoRankEnabled: true,
        });
      }
      return stats;
    };

    if (currencyAmount > 0) {
      const currentStats = await ensureStats();
      currentStats.currency = (currentStats.currency ?? 0) + currencyAmount;
      currentStats.totalEarned = (currentStats.totalEarned ?? 0) + currencyAmount;
      if (currentStats.autoRankEnabled) {
        const eligibleRanks = await rankRepo.find({
          where: { groupId },
          order: { requiredPoints: 'DESC' },
        });
        const nextRank = eligibleRanks.find((r) => r.requiredPoints <= (currentStats.totalEarned ?? 0)) ?? null;
        currentStats.rankId = nextRank?.id ?? currentStats.rankId;
      }
      await statsRepo.save(currentStats);
      currencyGranted = currencyAmount;
    }

    for (const rewardItem of rewardItems) {
      if (rewardItem.itemId == null || rewardItem.quantity <= 0) {
        continue;
      }
      const item = await itemRepo.findOne({ where: { id: rewardItem.itemId, groupId } });
      if (!item) {
        continue;
      }

      if (item.isExtraLife) {
        const currentStats = await ensureStats();
        const currentLives = currentStats.lives ?? 0;
        currentStats.lives = maxLives == null
          ? currentLives + rewardItem.quantity
          : Math.min(maxLives, currentLives + rewardItem.quantity);
        await statsRepo.save(currentStats);
      } else {
        let earnedItem = await earnedItemRepo.findOne({
          where: { enrollmentId, itemId: item.id },
          lock: RACE_WRITE_LOCK,
        });
        if (earnedItem) {
          earnedItem.quantity += rewardItem.quantity;
        } else {
          earnedItem = earnedItemRepo.create({
            enrollmentId,
            itemId: item.id,
            quantity: rewardItem.quantity,
          });
        }
        await earnedItemRepo.save(earnedItem);
      }

      itemsGranted.push({
        itemId: item.id,
        itemName: item.name,
        quantity: rewardItem.quantity,
      });
    }

    return { currencyGranted, itemsGranted };
  }

  private async sendUpcomingStartReminder(raceId: number): Promise<void> {
    const race = await this.dataSource.transaction(async (manager) => {
      const repo = manager.getRepository(RankingRaceEntity);
      const locked = await repo.findOne({ where: { id: raceId }, lock: RACE_WRITE_LOCK });
      if (!locked || locked.status !== 'scheduled' || locked.startReminderSent || !locked.scheduledStartAt) {
        return null;
      }
      locked.startReminderSent = true;
      return repo.save(locked);
    });
    if (!race || !this.backlogService) {
      return;
    }
    const group = await this.groupRepository.findOne({ where: { id: race.groupId }, select: ['currency'] });
    await this.backlogService.notifyEnrolledStudents(race.groupId, 'RANKING_UPCOMING', {
      message: `Wyścig "${race.title}" wystartuje wkrótce.`,
      raceId: race.id,
      raceTitle: race.title,
      criterionLabel: formatCriterionLabelPl({ ...race, currencyName: group?.currency }),
      scheduledStartAt: race.scheduledStartAt?.toISOString() ?? null,
    });
  }

  private async sendEndingSoonReminder(raceId: number): Promise<void> {
    const race = await this.dataSource.transaction(async (manager) => {
      const repo = manager.getRepository(RankingRaceEntity);
      const locked = await repo.findOne({ where: { id: raceId }, lock: RACE_WRITE_LOCK });
      if (!locked || locked.status !== 'active' || locked.endReminderSent || !locked.endsAt) {
        return null;
      }
      locked.endReminderSent = true;
      return repo.save(locked);
    });
    if (!race || !this.backlogService) {
      return;
    }
    await this.backlogService.notifyEnrolledStudents(race.groupId, 'RANKING_ENDING_SOON', {
      message: `Wyścig "${race.title}" kończy się wkrótce.`,
      raceId: race.id,
      raceTitle: race.title,
      endsAt: race.endsAt?.toISOString() ?? null,
    });
  }

  private async notifyRaceStarted(race: RankingRaceEntity): Promise<void> {
    if (!this.backlogService) {
      return;
    }
    const group = await this.groupRepository.findOne({
      where: { id: race.groupId },
      select: ['teacherAccountId', 'currency'],
    });
    const criterionLabel = formatCriterionLabelPl({ ...race, currencyName: group?.currency });
    await this.backlogService.notifyEnrolledStudents(race.groupId, 'RANKING_STARTED', {
      message: `Wyścig "${race.title}" wystartował!`,
      raceId: race.id,
      raceTitle: race.title,
      criterionLabel,
      endsAt: race.endsAt?.toISOString() ?? null,
    });
    if (group?.teacherAccountId != null) {
      await this.backlogService.logEvent(race.groupId, group.teacherAccountId, 'RANKING_LECTURER_STARTED', {
        message: `Wyścig "${race.title}" wystartował.`,
        raceId: race.id,
        raceTitle: race.title,
        criterionLabel,
      });
    }
  }

  private async notifyPodiumReached(
    race: RankingRaceEntity,
    studentAccountId: number,
    nickname: string,
    place: number,
  ): Promise<void> {
    if (!this.backlogService) {
      return;
    }
    await this.backlogService.logEvent(race.groupId, studentAccountId, 'RANKING_PODIUM_REACHED', {
      message: `Osiągnąłeś(aś) ${place}. miejsce w wyścigu "${race.title}"!`,
      raceId: race.id,
      raceTitle: race.title,
      place,
    });
    await this.backlogService.logEvent(race.groupId, studentAccountId, 'RANKING_LECTURER_PODIUM_REACHED', {
      message: `${nickname} zajął(ęła) ${place}. miejsce w wyścigu "${race.title}".`,
      raceId: race.id,
      raceTitle: race.title,
      place,
      studentAccountId,
    });
  }

  private async notifyRaceFinished(outcome: FinishRaceResult, awardRewards: boolean): Promise<void> {
    if (!this.backlogService) {
      return;
    }
    const { race, winners } = outcome;
    const winnerSummary = winners
      .sort((a, b) => a.place - b.place)
      .map((w) => `${w.place}. ${w.nickname}`)
      .join(', ');

    const studentMessage = awardRewards
      ? winners.length > 0
        ? `Wyścig "${race.title}" zakończył się! Zwycięzcy: ${winnerSummary}.`
        : `Wyścig "${race.title}" zakończył się.`
      : `Wyścig "${race.title}" został zakończony bez przydzielania nagród.`;

    await this.backlogService.notifyEnrolledStudents(race.groupId, 'RANKING_FINISHED', {
      message: studentMessage,
      raceId: race.id,
      raceTitle: race.title,
      awardRewards,
      winnersSummary: winnerSummary || null,
      finishReason: race.finishReason,
    });

    const group = await this.groupRepository.findOne({
      where: { id: race.groupId },
      select: ['teacherAccountId'],
    });
    if (group?.teacherAccountId != null) {
      await this.backlogService.logEvent(race.groupId, group.teacherAccountId, 'RANKING_LECTURER_FINISHED', {
        message: studentMessage,
        raceId: race.id,
        raceTitle: race.title,
        awardRewards,
        winnersSummary: winnerSummary || null,
        finishReason: race.finishReason,
      });
    }

    if (awardRewards) {
      for (const winner of winners) {
        const parts: string[] = [];
        if (winner.currencyGranted > 0) {
          parts.push(`+${winner.currencyGranted} waluty`);
        }
        for (const item of winner.itemsGranted) {
          parts.push(item.quantity > 1 ? `${item.itemName} x${item.quantity}` : item.itemName);
        }
        const rewardSummary = parts.join(', ');
        await this.backlogService.logEvent(race.groupId, winner.studentAccountId, 'RANKING_REWARD_GRANTED', {
          message: rewardSummary
            ? `Gratulacje! Zajmujesz ${winner.place}. miejsce w wyścigu "${race.title}". Nagroda: ${rewardSummary}.`
            : `Gratulacje! Zajmujesz ${winner.place}. miejsce w wyścigu "${race.title}".`,
          raceId: race.id,
          raceTitle: race.title,
          place: winner.place,
          currencyAmount: winner.currencyGranted > 0 ? winner.currencyGranted : undefined,
          rewardSummary: rewardSummary || null,
          itemsGranted: winner.itemsGranted,
        });
      }
    }
  }
}
