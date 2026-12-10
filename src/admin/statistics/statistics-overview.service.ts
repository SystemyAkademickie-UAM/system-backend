import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { BackupService } from '../backup/backup.service';
import {
  ADMINISTRATOR_ROLE_NAME,
  LECTURER_ROLE_NAME,
  STUDENT_ROLE_NAME,
  SUPER_ROLE_NAME,
} from '../../constants/role-name-constants';
import { resolveServerStoragePoolBytes } from '../../constants/organization-storage-constants';
import { averageMs, percentOf, readCount } from './statistics-numbers';
import {
  STATISTICS_ACTIVE_SNAPSHOT_SQL,
  STATISTICS_GAMIFICATION_SQL,
  STATISTICS_OVERVIEW_ACCOUNTS_SQL,
  STATISTICS_OVERVIEW_ENROLLMENTS_SQL,
  STATISTICS_OVERVIEW_GROUPS_SQL,
  STATISTICS_OVERVIEW_ORGANIZATIONS_SQL,
  STATISTICS_OVERVIEW_STORAGE_SQL,
  STATISTICS_OVERVIEW_USERS_SQL,
  STATISTICS_REQUEST_TOTALS_SQL,
  STATISTICS_SIGN_INS_SQL,
} from './statistics-queries';
import { resolveStatisticsRange, type StatisticsRangeInput } from './statistics-range';
import { readGamification, toRangeBody, type GamificationCounts, type StatisticsRangeBody } from './statistics-response';

type AccountCounts = {
  student: number;
  lecturer: number;
  administrator: number;
  super: number;
};

type OverviewBackup = {
  lastBackupAt: string | null;
  lastManualBackupAt: string | null;
  isManualBackupOverdue: boolean;
  autoBackupsCount: number;
};

export type OverviewResponse = {
  generatedAt: string;
  range: StatisticsRangeBody;
  totals: {
    organizations: { total: number; active: number };
    users: { total: number; registrationCompleted: number };
    accountsByRole: AccountCounts;
    groups: { total: number; withStudents: number };
    enrollments: number;
  };
  activeUsers: { asOf: string; dau: number; wau: number; mau: number };
  signIns: { inRange: number; uniqueUsersInRange: number };
  gamification: GamificationCounts;
  requests: {
    organizationId: null;
    total: number;
    averageResponseMs: number | null;
    errors4xx: number;
    errors5xx: number;
    errorRatePercent: number;
  };
  storage: { driveUsedBytes: number; serverPoolBytes: number; usagePercent: number };
  backup: OverviewBackup;
};

/**
 * Summary cards for the statistics screen.
 */
@Injectable()
export class StatisticsOverviewService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly backupService: BackupService,
  ) {}

  /**
   * Totals, activity snapshot, gamification, request health, storage, and backup.
   */
  async getOverview(query: StatisticsRangeInput, now: Date = new Date()): Promise<OverviewResponse> {
    const range = resolveStatisticsRange(query, now);
    const orgId = range.organizationId;
    const instants = [range.fromTs.toISOString(), range.toTs.toISOString(), orgId];
    const [organizations, users, accounts, groups, enrollments, storage, signIns, activity, gamification, requests, backup] = await Promise.all([
      this.dataSource.query(STATISTICS_OVERVIEW_ORGANIZATIONS_SQL, [orgId]),
      this.dataSource.query(STATISTICS_OVERVIEW_USERS_SQL, [orgId]),
      this.dataSource.query(STATISTICS_OVERVIEW_ACCOUNTS_SQL, [orgId]),
      this.dataSource.query(STATISTICS_OVERVIEW_GROUPS_SQL, [orgId]),
      this.dataSource.query(STATISTICS_OVERVIEW_ENROLLMENTS_SQL, [orgId]),
      this.dataSource.query(STATISTICS_OVERVIEW_STORAGE_SQL, [orgId]),
      this.dataSource.query(STATISTICS_SIGN_INS_SQL, instants),
      this.dataSource.query(STATISTICS_ACTIVE_SNAPSHOT_SQL, [range.toDay, orgId]),
      this.dataSource.query(STATISTICS_GAMIFICATION_SQL, instants),
      this.dataSource.query(STATISTICS_REQUEST_TOTALS_SQL, [range.fromTs.toISOString(), range.toTs.toISOString()]),
      this.readBackup(),
    ]);
    return buildOverview({
      now,
      range,
      organizations,
      users,
      accounts,
      groups,
      enrollments,
      storage,
      signIns,
      activity,
      gamification,
      requests,
      backup,
    });
  }

  private async readBackup(): Promise<OverviewBackup> {
    try {
      const status = await this.backupService.getBackupStatus();
      return {
        lastBackupAt: status.lastBackupAt,
        lastManualBackupAt: status.lastManualBackupAt,
        isManualBackupOverdue: status.isManualBackupOverdue,
        autoBackupsCount: status.autoBackupsCount,
      };
    } catch {
      return {
        lastBackupAt: null,
        lastManualBackupAt: null,
        isManualBackupOverdue: false,
        autoBackupsCount: 0,
      };
    }
  }
}

function buildOverview(input: {
  now: Date;
  range: ReturnType<typeof resolveStatisticsRange>;
  organizations: Array<{ total?: unknown; active?: unknown }>;
  users: Array<{ total?: unknown; registration_completed?: unknown }>;
  accounts: Array<{ role?: string; accounts?: unknown }>;
  groups: Array<{ total?: unknown; with_students?: unknown }>;
  enrollments: Array<{ total?: unknown }>;
  storage: Array<{ drive_bytes?: unknown }>;
  signIns: Array<{ sign_in_events?: unknown; unique_logged_in_users?: unknown }>;
  activity: Array<{ dau?: unknown; wau?: unknown; mau?: unknown }>;
  gamification: Parameters<typeof readGamification>[0];
  requests: Array<Record<string, unknown>>;
  backup: OverviewBackup;
}): OverviewResponse {
  const requestRow = input.requests[0] ?? {};
  const requestTotal = readCount(requestRow.requests);
  const driveUsedBytes = readCount(input.storage[0]?.drive_bytes);
  const serverPoolBytes = resolveServerStoragePoolBytes();
  return {
    generatedAt: input.now.toISOString(),
    range: toRangeBody(input.range),
    totals: {
      organizations: { total: readCount(input.organizations[0]?.total), active: readCount(input.organizations[0]?.active) },
      users: {
        total: readCount(input.users[0]?.total),
        registrationCompleted: readCount(input.users[0]?.registration_completed),
      },
      accountsByRole: readAccounts(input.accounts),
      groups: { total: readCount(input.groups[0]?.total), withStudents: readCount(input.groups[0]?.with_students) },
      enrollments: readCount(input.enrollments[0]?.total),
    },
    activeUsers: {
      asOf: input.range.toDay,
      dau: readCount(input.activity[0]?.dau),
      wau: readCount(input.activity[0]?.wau),
      mau: readCount(input.activity[0]?.mau),
    },
    signIns: {
      inRange: readCount(input.signIns[0]?.sign_in_events),
      uniqueUsersInRange: readCount(input.signIns[0]?.unique_logged_in_users),
    },
    gamification: readGamification(input.gamification),
    requests: {
      organizationId: null,
      total: requestTotal,
      averageResponseMs: averageMs(readCount(requestRow.total_duration_ms), requestTotal),
      errors4xx: readCount(requestRow.errors_4xx),
      errors5xx: readCount(requestRow.errors_5xx),
      errorRatePercent: percentOf(readCount(requestRow.errors_5xx), requestTotal),
    },
    storage: {
      driveUsedBytes,
      serverPoolBytes,
      usagePercent: percentOf(driveUsedBytes, serverPoolBytes),
    },
    backup: input.backup,
  };
}

function readAccounts(rows: Array<{ role?: string; accounts?: unknown }>): AccountCounts {
  const counts: AccountCounts = { student: 0, lecturer: 0, administrator: 0, super: 0 };
  for (const row of rows) {
    const accounts = readCount(row.accounts);
    if (row.role === STUDENT_ROLE_NAME) {
      counts.student = accounts;
    }
    if (row.role === LECTURER_ROLE_NAME) {
      counts.lecturer = accounts;
    }
    if (row.role === ADMINISTRATOR_ROLE_NAME) {
      counts.administrator = accounts;
    }
    if (row.role === SUPER_ROLE_NAME) {
      counts.super = accounts;
    }
  }
  return counts;
}
