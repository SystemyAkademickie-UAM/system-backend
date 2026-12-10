import { GROUP_RESPONSE_GROUP_ID_OFFSET } from '../../constants/group-api-constants';
import { formatLecturerDisplay } from '../../utils/lecturer-display.util';
import type { AdminGroupTemplateItem, AdminGroupTemplateRawRow } from './admin-group-template.types';

function toTrimmedOrNull(value: string | null | undefined): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function toBooleanFlag(value: boolean | string | null | undefined, fallback: boolean): boolean {
  if (value === undefined || value === null) {
    return fallback;
  }
  return value === true || value === 't' || String(value) === '1';
}

function toIsoTimestamp(value: Date | string): string {
  if (value instanceof Date) {
    return value.toISOString();
  }
  return new Date(value).toISOString();
}

function toOptionalIsoTimestamp(value: Date | string | null | undefined): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  return toIsoTimestamp(value);
}

function toPublicGroupId(rawGroupId: number | string | null): number | null {
  if (rawGroupId === null || rawGroupId === undefined) {
    return null;
  }
  const parsed = Number(rawGroupId);
  return Number.isFinite(parsed) ? parsed + GROUP_RESPONSE_GROUP_ID_OFFSET : null;
}

/**
 * Maps a raw database projection row into the public administrator metadata DTO shape.
 * Uses the live source group name/subject when available, falling back to the stored template snapshot.
 */
export function mapAdminGroupTemplateRow(row: AdminGroupTemplateRawRow): AdminGroupTemplateItem {
  const firstName = String(row.creatorFirstName ?? '').trim();
  const lastName = String(row.creatorLastName ?? '').trim();
  const nickname = String(row.creatorNickname ?? '').trim();
  const legalName = [firstName, lastName].filter(Boolean).join(' ').trim();
  const showNickname = toBooleanFlag(row.creatorShowNickname, true);
  return {
    id: Number(row.id),
    name: String(row.name),
    description: row.description ?? null,
    isPublic: toBooleanFlag(row.isPublic, false),
    organizationId: Number(row.organizationId),
    baseGroupId: toPublicGroupId(row.baseGroupId),
    groupName: toTrimmedOrNull(row.liveGroupName) ?? toTrimmedOrNull(row.snapshotGroupName),
    groupSubjectName: toTrimmedOrNull(row.liveGroupSubjectName) ?? toTrimmedOrNull(row.snapshotGroupSubjectName),
    creatorAccountId: Number(row.creatorAccountId),
    creatorNickname: nickname,
    creatorLegalName: legalName,
    creatorDisplayName: formatLecturerDisplay(nickname, firstName, lastName, showNickname),
    createdAt: toIsoTimestamp(row.createdAt),
    publishedAt: toOptionalIsoTimestamp(row.publishedAt),
  };
}
