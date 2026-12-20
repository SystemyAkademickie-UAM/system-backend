import { DataSource } from 'typeorm';

import { GroupEntity } from '../database/entities/group.entity';
import { RankingRaceResultEntity } from '../database/entities/ranking-race-result.entity';
import { RankingRaceRewardItemEntity } from '../database/entities/ranking-race-reward-item.entity';
import { RankingRaceRewardEntity } from '../database/entities/ranking-race-reward.entity';
import { RankingRaceEntity } from '../database/entities/ranking-race.entity';
import { StudentStatsEntity } from '../database/entities/student-stats.entity';
import { RankingEvaluationService } from './ranking-evaluation.service';
import { hasStudentReachedTarget } from './ranking-leaderboard.queries';

describe('hasStudentReachedTarget', () => {
  const baseRow = {
    enrollmentId: 1,
    studentAccountId: 10,
    nickname: 'Alicja',
    studentName: 'Alicja',
    studentSurname: 'Kowalska',
    avatarUrl: null,
    totalEarned: 250,
    badgeCount: 3,
    activityCount: 7,
    rankId: 5,
    rankName: 'Adept',
    rankPoints: 200,
    scoreValue: 250,
  };

  it('checks currency_target against totalEarned', () => {
    expect(
      hasStudentReachedTarget(baseRow, {
        criterionType: 'currency_target',
        targetValue: 250,
        targetRankId: null,
        targetRankPointsSnapshot: null,
      }),
    ).toBe(true);
    expect(
      hasStudentReachedTarget(baseRow, {
        criterionType: 'currency_target',
        targetValue: 251,
        targetRankId: null,
        targetRankPointsSnapshot: null,
      }),
    ).toBe(false);
  });

  it('checks rank_target by exact rankId or higher threshold', () => {
    expect(
      hasStudentReachedTarget(baseRow, {
        criterionType: 'rank_target',
        targetValue: null,
        targetRankId: 5,
        targetRankPointsSnapshot: 200,
      }),
    ).toBe(true);
    expect(
      hasStudentReachedTarget(baseRow, {
        criterionType: 'rank_target',
        targetValue: null,
        targetRankId: 4,
        targetRankPointsSnapshot: 100,
      }),
    ).toBe(true);
    expect(
      hasStudentReachedTarget(baseRow, {
        criterionType: 'rank_target',
        targetValue: null,
        targetRankId: 6,
        targetRankPointsSnapshot: 500,
      }),
    ).toBe(false);
  });

  it('checks badges_target and activities_target', () => {
    expect(
      hasStudentReachedTarget(baseRow, {
        criterionType: 'badges_target',
        targetValue: 3,
        targetRankId: null,
        targetRankPointsSnapshot: null,
      }),
    ).toBe(true);
    expect(
      hasStudentReachedTarget(baseRow, {
        criterionType: 'activities_target',
        targetValue: 8,
        targetRankId: null,
        targetRankPointsSnapshot: null,
      }),
    ).toBe(false);
  });

  it('returns false for time-based race criteria', () => {
    expect(
      hasStudentReachedTarget(baseRow, {
        criterionType: 'currency_race',
        targetValue: 1,
        targetRankId: null,
        targetRankPointsSnapshot: null,
      }),
    ).toBe(false);
  });
});

describe('RankingEvaluationService', () => {
  function createHarness(input: {
    race: RankingRaceEntity;
    rewards?: RankingRaceRewardEntity[];
    rewardItems?: RankingRaceRewardItemEntity[];
    existingResults?: RankingRaceResultEntity[];
    liveRows: Array<Record<string, unknown>>;
    statsByEnrollment?: Map<number, StudentStatsEntity>;
  }) {
    const savedRaces: RankingRaceEntity[] = [];
    const savedResults: RankingRaceResultEntity[] = [];
    const savedStats: StudentStatsEntity[] = [];
    const notifications: Array<{ type: string; payload: Record<string, unknown> }> = [];
    const loggedEvents: Array<{ accountId: number; type: string; payload: Record<string, unknown> }> = [];

    const raceRepo = {
      find: jest.fn(async () => [input.race]),
      findOne: jest.fn(async () => input.race),
      save: jest.fn(async (entity: RankingRaceEntity) => {
        savedRaces.push({ ...entity });
        return entity;
      }),
    };

    const resultRepo = {
      find: jest.fn(async () => input.existingResults ?? []),
      create: jest.fn((data: Partial<RankingRaceResultEntity>) => ({ ...data }) as RankingRaceResultEntity),
      save: jest.fn(async (data: RankingRaceResultEntity | RankingRaceResultEntity[]) => {
        if (Array.isArray(data)) {
          savedResults.push(...data);
        } else {
          savedResults.push(data);
        }
        return data;
      }),
    };

    const rewardRepo = {
      find: jest.fn(async () => input.rewards ?? []),
    };

    const rewardItemRepo = {
      find: jest.fn(async () => input.rewardItems ?? []),
    };

    const groupRepo = {
      findOne: jest.fn(async () => ({ id: input.race.groupId, teacherAccountId: 99, currency: 'Monety', lives: 3 } as GroupEntity)),
    };

    const statsRepo = {
      findOne: jest.fn(async ({ where }: { where: { enrollmentId: number } }) => (
        input.statsByEnrollment?.get(where.enrollmentId) ?? null
      )),
      create: jest.fn((data: Partial<StudentStatsEntity>) => ({ ...data }) as StudentStatsEntity),
      save: jest.fn(async (entity: StudentStatsEntity) => {
        savedStats.push({ ...entity });
        return entity;
      }),
    };

    const rankRepo = {
      find: jest.fn(async () => []),
    };

    const itemRepo = {
      findOne: jest.fn(async () => null),
    };

    const earnedItemRepo = {
      findOne: jest.fn(async () => null),
      create: jest.fn((data: Record<string, unknown>) => data),
      save: jest.fn(async (data: Record<string, unknown>) => data),
    };

    const manager = {
      query: jest.fn(async () => input.liveRows),
      getRepository: jest.fn((entityClass: unknown) => {
        if (entityClass === RankingRaceEntity) return raceRepo;
        if (entityClass === RankingRaceResultEntity) return resultRepo;
        if (entityClass === RankingRaceRewardEntity) return rewardRepo;
        if (entityClass === RankingRaceRewardItemEntity) return rewardItemRepo;
        if (entityClass === GroupEntity) return groupRepo;
        if (entityClass === StudentStatsEntity) return statsRepo;
        if (entityClass === Object) return statsRepo;
        if (String(entityClass).includes('RankEntity')) return rankRepo;
        if (String(entityClass).includes('ItemEntity')) return itemRepo;
        if (String(entityClass).includes('EarnedItemEntity')) return earnedItemRepo;
        return statsRepo;
      }),
    };

    const dataSource = {
      transaction: jest.fn(async <T>(fn: (m: typeof manager) => Promise<T>) => fn(manager)),
    } as unknown as DataSource;

    const backlogService = {
      notifyEnrolledStudents: jest.fn(async (_g: number, type: string, payload: Record<string, unknown>) => {
        notifications.push({ type, payload });
      }),
      logEvent: jest.fn(async (_g: number, accountId: number, type: string, payload: Record<string, unknown>) => {
        loggedEvents.push({ accountId, type, payload });
      }),
    };

    const service = new RankingEvaluationService(
      dataSource,
      raceRepo as never,
      rewardRepo as never,
      rewardItemRepo as never,
      resultRepo as never,
      groupRepo as never,
      backlogService as never,
    );

    return {
      service,
      savedRaces,
      savedResults,
      savedStats,
      notifications,
      loggedEvents,
    };
  }

  it('auto-finishes a 1-winner target race, awards currency, and sends notifications', async () => {
    const race = {
      id: 1,
      groupId: 10,
      title: 'Wyścig 100 monet',
      description: null,
      criterionType: 'currency_target',
      targetValue: 100,
      targetRankId: null,
      targetRankNameSnapshot: null,
      targetRankPointsSnapshot: null,
      winnerCount: 1,
      status: 'active',
      scheduledStartAt: null,
      startedAt: new Date('2026-12-20T10:00:00Z'),
      endsAt: null,
      finishedAt: null,
      finishReason: null,
      startReminderSent: true,
      endReminderSent: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    } as RankingRaceEntity;

    const stats = new Map<number, StudentStatsEntity>([
      [101, { id: 1, enrollmentId: 101, currency: 100, totalEarned: 100, rankId: null, autoRankEnabled: true, lives: 3 }],
    ]);

    const harness = createHarness({
      race,
      rewards: [{ id: 11, raceId: 1, place: 1, currencyAmount: 50 }],
      liveRows: [
        {
          enrollmentId: 101,
          studentAccountId: 501,
          nickname: 'Smok',
          studentName: 'Jan',
          studentSurname: 'Nowak',
          avatarUrl: null,
          totalEarned: 100,
          badgeCount: 0,
          activityCount: 1,
          rankId: null,
          rankName: null,
          rankPoints: null,
          scoreValue: 100,
        },
        {
          enrollmentId: 102,
          studentAccountId: 502,
          nickname: 'Lis',
          studentName: 'Anna',
          studentSurname: 'Kot',
          avatarUrl: null,
          totalEarned: 40,
          badgeCount: 0,
          activityCount: 0,
          rankId: null,
          rankName: null,
          rankPoints: null,
          scoreValue: 40,
        },
      ],
      statsByEnrollment: stats,
    });

    await harness.service.evaluateGroupActiveRaces(10);

    expect(race.status).toBe('finished_awarded');
    expect(race.finishReason).toBe('criterion_reached');
    expect(harness.savedStats[0].currency).toBe(150);
    expect(harness.savedStats[0].totalEarned).toBe(150);
    expect(harness.savedResults.find((r) => r.studentAccountId === 501)?.isWinner).toBe(true);
    expect(harness.savedResults.find((r) => r.studentAccountId === 502)?.isWinner).toBe(false);
    expect(harness.notifications.some((n) => n.type === 'RANKING_FINISHED')).toBe(true);
    expect(harness.loggedEvents.some((e) => e.type === 'RANKING_REWARD_GRANTED' && e.accountId === 501)).toBe(true);
    expect(harness.loggedEvents.some((e) => e.type === 'RANKING_LECTURER_FINISHED')).toBe(true);
  });

  it('finishes manually without rewards and marks no winners', async () => {
    const race = {
      id: 2,
      groupId: 10,
      title: 'Wyścig czasowy',
      description: null,
      criterionType: 'activities_race',
      targetValue: null,
      targetRankId: null,
      targetRankNameSnapshot: null,
      targetRankPointsSnapshot: null,
      winnerCount: 3,
      status: 'active',
      scheduledStartAt: null,
      startedAt: new Date('2026-12-20T10:00:00Z'),
      endsAt: new Date('2026-12-25T10:00:00Z'),
      finishedAt: null,
      finishReason: null,
      startReminderSent: true,
      endReminderSent: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    } as RankingRaceEntity;

    const harness = createHarness({
      race,
      rewards: [{ id: 12, raceId: 2, place: 1, currencyAmount: 100 }],
      liveRows: [
        {
          enrollmentId: 101,
          studentAccountId: 501,
          nickname: 'Smok',
          studentName: 'Jan',
          studentSurname: 'Nowak',
          avatarUrl: null,
          totalEarned: 20,
          badgeCount: 0,
          activityCount: 4,
          rankId: null,
          rankName: null,
          rankPoints: null,
          scoreValue: 4,
        },
      ],
    });

    const outcome = await harness.service.finishRaceById(2, false, 'manual_no_rewards');
    expect(outcome).not.toBeNull();
    expect(race.status).toBe('finished_no_rewards');
    expect(race.finishReason).toBe('manual_no_rewards');
    expect(harness.savedStats).toHaveLength(0);
    expect(harness.savedResults[0].isWinner).toBe(false);
    expect(harness.savedResults[0].rewardCurrencyGranted).toBe(0);
  });
});
