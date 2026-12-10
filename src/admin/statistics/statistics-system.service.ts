import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { Request } from 'express';
import { DataSource } from 'typeorm';

import { BackupService } from '../backup/backup.service';
import { readCount, toIsoTimestamp } from './statistics-numbers';
import { readDomainStatus } from './statistics-domain';
import { STATISTICS_DATABASE_STATS_SQL } from './statistics-queries';
import { STATISTICS_MS_PER_SECOND } from '../../constants/statistics-constants';
import { LogStoreService } from '../../ops/logs/log-store.service';
import { RequestMetricsService } from '../../ops/metrics/request-metrics.service';

type DatabaseHealth = {
  ok: boolean;
  latencyMs: number | null;
  sizeBytes: number | null;
  startedAt: string | null;
  activeConnections: number | null;
  version: string | null;
};

type BackupHealth = {
  lastBackupAt: string | null;
  lastAutoBackupAt: string | null;
  lastManualBackupAt: string | null;
  isManualBackupOverdue: boolean;
  autoBackupsCount: number;
  totalStorageSizeBytes: number;
};

export type SystemResponse = {
  generatedAt: string;
  process: { startedAt: string; uptimeSeconds: number; nodeVersion: string; environment: string };
  domain: {
    expectedHost: string;
    requestHost: string;
    servedFromExpectedDomain: boolean;
    corsOrigins: string[];
  };
  database: DatabaseHealth;
  backup: BackupHealth;
  logs: { retentionDays: number; daysAvailable: number };
  collector: {
    enabled: boolean;
    since: string | null;
    lastFlushAt: string | null;
    lastFlushError: string | null;
    pendingBuckets: number;
  };
};

const MS_PER_SECOND = STATISTICS_MS_PER_SECOND;

/**
 * Process, domain, database, backup, log, and collector health.
 */
@Injectable()
export class StatisticsSystemService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly backupService: BackupService,
    private readonly logStore: LogStoreService,
    private readonly requestMetrics: RequestMetricsService,
  ) {}

  /**
   * Current health. This endpoint does not take a date range.
   */
  async getSystem(req: Request, now: Date = new Date()): Promise<SystemResponse> {
    const uptimeSeconds = Math.floor(process.uptime());
    const [database, backup, collector] = await Promise.all([
      this.readDatabase(),
      this.readBackup(),
      this.requestMetrics.getCollectorState(),
    ]);
    const domain = readDomainStatus(req.hostname ?? '');
    return {
      generatedAt: now.toISOString(),
      process: {
        startedAt: new Date(now.getTime() - uptimeSeconds * MS_PER_SECOND).toISOString(),
        uptimeSeconds,
        nodeVersion: process.version,
        environment: process.env.NODE_ENV ?? 'development',
      },
      domain: {
        expectedHost: domain.expectedHost,
        requestHost: domain.requestHost,
        servedFromExpectedDomain: domain.servedFromExpectedDomain,
        corsOrigins: domain.corsOrigins,
      },
      database,
      backup,
      logs: {
        retentionDays: this.logStore.getRetentionTtlDays(),
        daysAvailable: this.logStore.listAvailableDates().length,
      },
      collector: {
        enabled: collector.enabled,
        since: collector.since,
        lastFlushAt: collector.lastFlushAt,
        lastFlushError: collector.lastFlushError,
        pendingBuckets: collector.pendingKeys,
      },
    };
  }

  private async readDatabase(): Promise<DatabaseHealth> {
    const started = Date.now();
    try {
      const rows = await this.dataSource.query(STATISTICS_DATABASE_STATS_SQL);
      const row = rows[0] ?? {};
      return {
        ok: true,
        latencyMs: Date.now() - started,
        sizeBytes: readCount(row.db_size_bytes),
        startedAt: toIsoTimestamp(row.pg_started_at),
        activeConnections: readCount(row.db_connections),
        version: String(row.pg_version ?? ''),
      };
    } catch {
      return {
        ok: false,
        latencyMs: null,
        sizeBytes: null,
        startedAt: null,
        activeConnections: null,
        version: null,
      };
    }
  }

  private async readBackup(): Promise<BackupHealth> {
    try {
      const status = await this.backupService.getBackupStatus();
      return {
        lastBackupAt: status.lastBackupAt,
        lastAutoBackupAt: status.lastAutoBackupAt,
        lastManualBackupAt: status.lastManualBackupAt,
        isManualBackupOverdue: status.isManualBackupOverdue,
        autoBackupsCount: status.autoBackupsCount,
        totalStorageSizeBytes: status.totalStorageSizeBytes,
      };
    } catch {
      return {
        lastBackupAt: null,
        lastAutoBackupAt: null,
        lastManualBackupAt: null,
        isManualBackupOverdue: false,
        autoBackupsCount: 0,
        totalStorageSizeBytes: 0,
      };
    }
  }
}
