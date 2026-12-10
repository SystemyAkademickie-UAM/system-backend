import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import {
  STATISTICS_ORDER_ASC,
  STATISTICS_ORGANIZATIONS_LIMIT_DEFAULT,
  STATISTICS_SORT_ACTIVE_USERS,
} from '../../constants/statistics-constants';
import { percentOf, readCount, readFlag, toIsoTimestamp } from './statistics-numbers';
import {
  buildOrganizationListSql,
  STATISTICS_ORGANIZATIONS_COUNT_SQL,
  type StatisticsOrganizationSort,
} from './statistics-queries';
import { resolveStatisticsRange, type StatisticsRangeInput } from './statistics-range';
import { toRangeBody, type StatisticsRangeBody } from './statistics-response';

type OrganizationsQuery = StatisticsRangeInput & {
  limit?: number;
  offset?: number;
  sort?: StatisticsOrganizationSort;
  order?: string;
  includeInactive?: boolean;
  includeInternal?: boolean;
};

export type OrganizationItem = {
  id: number;
  name: string;
  isActive: boolean;
  loginMethod: string;
  accounts: { students: number; lecturers: number; administrators: number; total: number; limit: number };
  groups: number;
  activeUsers: number;
  lastActivityAt: string | null;
  storage: { usedBytes: number; quotaBytes: number; usagePercent: number | null };
};

export type OrganizationsResponse = {
  generatedAt: string;
  range: StatisticsRangeBody;
  total: number;
  limit: number;
  offset: number;
  items: OrganizationItem[];
};

/**
 * Organization table for the supervising person.
 */
@Injectable()
export class StatisticsOrganizationsService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  /**
   * One row per organization, with account, group, activity, and storage figures.
   */
  async getOrganizations(query: OrganizationsQuery, now: Date = new Date()): Promise<OrganizationsResponse> {
    const range = resolveStatisticsRange(query, now);
    const limit = query.limit ?? STATISTICS_ORGANIZATIONS_LIMIT_DEFAULT;
    const offset = query.offset ?? 0;
    const sort = query.sort ?? STATISTICS_SORT_ACTIVE_USERS;
    const orderAscending = query.order === STATISTICS_ORDER_ASC;
    const includeInactive = query.includeInactive === true;
    const includeInternal = query.includeInternal === true;
    const filters = [range.organizationId, includeInactive, includeInternal];
    const [countRows, itemRows] = await Promise.all([
      this.dataSource.query(STATISTICS_ORGANIZATIONS_COUNT_SQL, filters),
      this.dataSource.query(buildOrganizationListSql(sort, orderAscending), [
        range.fromDay,
        range.toDay,
        ...filters,
        limit,
        offset,
      ]),
    ]);
    return {
      generatedAt: now.toISOString(),
      range: toRangeBody(range),
      total: readCount(countRows[0]?.total),
      limit,
      offset,
      items: (itemRows as Array<Record<string, unknown>>).map(mapOrganization),
    };
  }
}

function mapOrganization(row: Record<string, unknown>): OrganizationItem {
  const usedBytes = readCount(row.drive_bytes);
  const quotaBytes = readCount(row.storage_quota_bytes);
  const students = readCount(row.students);
  const lecturers = readCount(row.lecturers);
  const administrators = readCount(row.administrators);
  return {
    id: readCount(row.id),
    name: String(row.name ?? ''),
    isActive: readFlag(row.is_active),
    loginMethod: String(row.login_method ?? ''),
    accounts: {
      students,
      lecturers,
      administrators,
      total: readCount(row.accounts_total),
      limit: readCount(row.account_limit),
    },
    groups: readCount(row.groups),
    activeUsers: readCount(row.active_users),
    lastActivityAt: toIsoTimestamp(row.last_activity_at),
    storage: {
      usedBytes,
      quotaBytes,
      usagePercent: percentOf(usedBytes, quotaBytes),
    },
  };
}
