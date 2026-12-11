import { Injectable, Optional } from '@nestjs/common';

import type { GroupStatisticsResponseBody } from './group-statistics.types';

const DEFAULT_CACHE_TTL_MS = 60_000;
const MIN_CACHE_TTL_MS = 5_000;
const MAX_CACHE_TTL_MS = 300_000;
const DEFAULT_REFRESH_COOLDOWN_MS = 10_000;
const DEFAULT_MAX_ENTRIES = 500;

export interface GroupStatisticsCacheOptions {
  ttlMs?: number;
  refreshCooldownMs?: number;
  maxEntries?: number;
}

interface CacheEntry {
  data: GroupStatisticsResponseBody;
  cachedAtMs: number;
  expiresAtMs: number;
}

function clampCacheTtlMs(rawValue: unknown): number {
  const parsed = Number(rawValue);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return DEFAULT_CACHE_TTL_MS;
  }
  return Math.min(MAX_CACHE_TTL_MS, Math.max(MIN_CACHE_TTL_MS, Math.floor(parsed)));
}

/**
 * In-memory TTL + singleflight cache with bounded LRU eviction for per-group statistics.
 * Prevents thundering herds and repeated heavy SQL aggregations across concurrent group visitors.
 */
@Injectable()
export class GroupStatisticsCacheService {
  private readonly ttlMs: number;
  private readonly refreshCooldownMs: number;
  private readonly maxEntries: number;
  private readonly entries = new Map<number, CacheEntry>();
  private readonly inFlight = new Map<number, Promise<GroupStatisticsResponseBody>>();

  constructor(@Optional() options?: GroupStatisticsCacheOptions) {
    this.ttlMs =
      options?.ttlMs !== undefined
        ? Math.max(1, Math.floor(options.ttlMs))
        : clampCacheTtlMs(process.env.GROUP_STATS_CACHE_TTL_MS);
    this.refreshCooldownMs =
      options?.refreshCooldownMs !== undefined
        ? Math.max(0, Math.floor(options.refreshCooldownMs))
        : DEFAULT_REFRESH_COOLDOWN_MS;
    this.maxEntries =
      options?.maxEntries !== undefined
        ? Math.max(1, Math.floor(options.maxEntries))
        : DEFAULT_MAX_ENTRIES;
  }

  getTtlSeconds(): number {
    return Math.max(1, Math.round(this.ttlMs / 1000));
  }

  async getOrCompute(
    internalGroupId: number,
    compute: () => Promise<GroupStatisticsResponseBody>,
    options?: { forceRefresh?: boolean; nowMs?: number },
  ): Promise<GroupStatisticsResponseBody> {
    const nowMs = options?.nowMs ?? Date.now();
    const forceRefresh = Boolean(options?.forceRefresh);
    const cached = this.entries.get(internalGroupId);

    if (cached) {
      if (!forceRefresh && nowMs < cached.expiresAtMs) {
        this.touchEntry(internalGroupId, cached);
        return cached.data;
      }
      if (forceRefresh && nowMs - cached.cachedAtMs < this.refreshCooldownMs) {
        this.touchEntry(internalGroupId, cached);
        return cached.data;
      }
    }

    const activePromise = this.inFlight.get(internalGroupId);
    if (activePromise) {
      return activePromise;
    }

    const computationPromise = (async () => {
      const freshData = await compute();
      const storedAtMs = options?.nowMs ?? Date.now();
      this.setEntry(internalGroupId, {
        data: freshData,
        cachedAtMs: storedAtMs,
        expiresAtMs: storedAtMs + this.ttlMs,
      });
      return freshData;
    })().finally(() => {
      this.inFlight.delete(internalGroupId);
    });

    this.inFlight.set(internalGroupId, computationPromise);
    return computationPromise;
  }

  invalidateGroup(internalGroupId: number): void {
    this.entries.delete(internalGroupId);
  }

  clear(): void {
    this.entries.clear();
    this.inFlight.clear();
  }

  get size(): number {
    return this.entries.size;
  }

  private touchEntry(internalGroupId: number, entry: CacheEntry): void {
    this.entries.delete(internalGroupId);
    this.entries.set(internalGroupId, entry);
  }

  private setEntry(internalGroupId: number, entry: CacheEntry): void {
    if (this.entries.has(internalGroupId)) {
      this.entries.delete(internalGroupId);
    } else if (this.entries.size >= this.maxEntries) {
      const oldestKey = this.entries.keys().next().value;
      if (oldestKey !== undefined) {
        this.entries.delete(oldestKey);
      }
    }
    this.entries.set(internalGroupId, entry);
  }
}
