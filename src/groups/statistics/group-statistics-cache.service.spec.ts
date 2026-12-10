import { GroupStatisticsCacheService } from './group-statistics-cache.service';
import type { GroupStatisticsResponseBody } from './group-statistics.types';

function makeSampleStats(groupId: number, totalEarned = 100): GroupStatisticsResponseBody {
  return {
    groupId: 100000 + groupId,
    generatedAt: '2026-12-10T20:00:00.000Z',
    cacheTtlSeconds: 60,
    currencyMeta: { name: 'Punkty', emoji: '🪙' },
    members: { enrolledStudents: 12, activeLast7Days: 8, activeLast30Days: 11, postsPublished: 3 },
    currency: {
      totalEarned,
      totalCurrentBalance: totalEarned - 20,
      totalSpent: 20,
      averageEarned: 10,
      averageBalance: 8,
      medianEarned: 9,
      maxCurrentBalance: 25,
      maxTotalEarned: 30,
    },
    badges: {
      totalAvailable: 5,
      totalEarned: 14,
      uniqueBadgesEarned: 4,
      studentsWithBadge: 9,
      averagePerStudent: 1.2,
      maxEarnedBySingleStudent: 3,
      byTier: [],
      mostPopular: [],
    },
    shop: {
      publishedItems: 4,
      totalPurchased: 6,
      totalUsed: 2,
      currentlyHeldInInventories: 4,
      uniqueBuyers: 5,
      totalCurrencySpent: 20,
      mostPopularItems: [],
    },
    activities: {
      totalStages: 2,
      totalActivities: 6,
      totalCompletions: 40,
      averageCompletionRatePercent: 55.6,
      maxCompletedBySingleStudent: 6,
      stageBreakdown: [],
    },
    ranks: {
      totalRanks: 3,
      assignedStudents: 10,
      distribution: [],
    },
    lives: {
      enabled: false,
      label: null,
      maxLives: null,
      startingLives: null,
      averageLives: 0,
      studentsWithFullLives: 0,
      studentsWithZeroLives: 0,
      extraLivesPurchased: 0,
    },
  };
}

describe('GroupStatisticsCacheService', () => {
  it('returns cached entry within TTL without calling compute again', async () => {
    const cache = new GroupStatisticsCacheService({ ttlMs: 60_000, refreshCooldownMs: 10_000 });
    const compute = jest.fn().mockResolvedValue(makeSampleStats(1));

    const first = await cache.getOrCompute(1, compute, { nowMs: 1_000 });
    const second = await cache.getOrCompute(1, compute, { nowMs: 30_000 });

    expect(first).toEqual(second);
    expect(compute).toHaveBeenCalledTimes(1);
  });

  it('recomputes once cached entry expires past TTL', async () => {
    const cache = new GroupStatisticsCacheService({ ttlMs: 60_000, refreshCooldownMs: 10_000 });
    const compute = jest
      .fn()
      .mockResolvedValueOnce(makeSampleStats(1, 100))
      .mockResolvedValueOnce(makeSampleStats(1, 250));

    const first = await cache.getOrCompute(1, compute, { nowMs: 1_000 });
    const second = await cache.getOrCompute(1, compute, { nowMs: 62_000 });

    expect(first.currency.totalEarned).toBe(100);
    expect(second.currency.totalEarned).toBe(250);
    expect(compute).toHaveBeenCalledTimes(2);
  });

  it('coalesces 50 concurrent misses for the same group into a single compute call (singleflight)', async () => {
    const cache = new GroupStatisticsCacheService({ ttlMs: 60_000, refreshCooldownMs: 10_000 });
    let resolveCompute!: (val: GroupStatisticsResponseBody) => void;
    const compute = jest.fn(
      () =>
        new Promise<GroupStatisticsResponseBody>((resolve) => {
          resolveCompute = resolve;
        }),
    );

    const pending = Array.from({ length: 50 }, () => cache.getOrCompute(42, compute, { nowMs: 5_000 }));
    expect(compute).toHaveBeenCalledTimes(1);

    resolveCompute(makeSampleStats(42, 777));
    const results = await Promise.all(pending);

    expect(results).toHaveLength(50);
    for (const result of results) {
      expect(result.currency.totalEarned).toBe(777);
    }
    expect(compute).toHaveBeenCalledTimes(1);
  });

  it('enforces cooldown on forceRefresh and refreshes only after cooldown elapses', async () => {
    const cache = new GroupStatisticsCacheService({ ttlMs: 60_000, refreshCooldownMs: 10_000 });
    const compute = jest
      .fn()
      .mockResolvedValueOnce(makeSampleStats(3, 100))
      .mockResolvedValueOnce(makeSampleStats(3, 300));

    const initial = await cache.getOrCompute(3, compute, { nowMs: 1_000 });
    const withinCooldown = await cache.getOrCompute(3, compute, { forceRefresh: true, nowMs: 5_000 });
    const afterCooldown = await cache.getOrCompute(3, compute, { forceRefresh: true, nowMs: 11_500 });

    expect(initial.currency.totalEarned).toBe(100);
    expect(withinCooldown.currency.totalEarned).toBe(100);
    expect(afterCooldown.currency.totalEarned).toBe(300);
    expect(compute).toHaveBeenCalledTimes(2);
  });

  it('invalidates cached group entry without executing compute eagerly', async () => {
    const cache = new GroupStatisticsCacheService({ ttlMs: 60_000, refreshCooldownMs: 10_000 });
    const compute = jest
      .fn()
      .mockResolvedValueOnce(makeSampleStats(7, 100))
      .mockResolvedValueOnce(makeSampleStats(7, 180));

    await cache.getOrCompute(7, compute, { nowMs: 1_000 });
    cache.invalidateGroup(7);
    expect(compute).toHaveBeenCalledTimes(1);

    const updated = await cache.getOrCompute(7, compute, { nowMs: 2_000 });
    expect(updated.currency.totalEarned).toBe(180);
    expect(compute).toHaveBeenCalledTimes(2);
  });

  it('evicts least-recently-used entry when exceeding maxEntries', async () => {
    const cache = new GroupStatisticsCacheService({
      ttlMs: 60_000,
      refreshCooldownMs: 0,
      maxEntries: 2,
    });
    const compute = jest.fn(async (id: number) => makeSampleStats(id, id * 10));

    await cache.getOrCompute(1, () => compute(1), { nowMs: 1_000 });
    await cache.getOrCompute(2, () => compute(2), { nowMs: 2_000 });
    await cache.getOrCompute(1, () => compute(1), { nowMs: 3_000 }); // Touch group 1
    await cache.getOrCompute(3, () => compute(3), { nowMs: 4_000 }); // Should evict group 2

    expect(cache.size).toBe(2);
    expect(compute).toHaveBeenCalledTimes(3);

    await cache.getOrCompute(1, () => compute(1), { nowMs: 5_000 });
    expect(compute).toHaveBeenCalledTimes(3); // Group 1 is still cached

    await cache.getOrCompute(2, () => compute(2), { nowMs: 6_000 });
    expect(compute).toHaveBeenCalledTimes(4); // Group 2 was evicted and recomputed
  });

  it('clears inFlight slot when compute rejects so subsequent calls can retry', async () => {
    const cache = new GroupStatisticsCacheService({ ttlMs: 60_000, refreshCooldownMs: 10_000 });
    const compute = jest
      .fn()
      .mockRejectedValueOnce(new Error('DB temporarily unavailable'))
      .mockResolvedValueOnce(makeSampleStats(5, 50));

    await expect(cache.getOrCompute(5, compute, { nowMs: 1_000 })).rejects.toThrow(
      'DB temporarily unavailable',
    );
    const recovered = await cache.getOrCompute(5, compute, { nowMs: 1_500 });

    expect(recovered.currency.totalEarned).toBe(50);
    expect(compute).toHaveBeenCalledTimes(2);
  });
});
