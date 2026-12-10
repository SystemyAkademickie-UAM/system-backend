/** Authenticated actor permitted to manage gallery templates. */
export interface AdminGroupTemplateActor {
  readonly userId: number;
  readonly isSuperAdmin: boolean;
  readonly organizationId: number | null;
}

/**
 * Metadata view of a gallery group template returned to administrators.
 * Deliberately excludes the heavy template content (`data` JSONB).
 */
export interface AdminGroupTemplateItem {
  readonly id: number;
  readonly name: string;
  readonly description: string | null;
  readonly isPublic: boolean;
  readonly organizationId: number;
  readonly baseGroupId: number | null;
  readonly groupName: string | null;
  readonly groupSubjectName: string | null;
  readonly creatorAccountId: number;
  readonly creatorNickname: string;
  readonly creatorLegalName: string;
  readonly creatorDisplayName: string;
  readonly createdAt: string;
  readonly publishedAt: string | null;
}

/** Per-organization automatic template gallery deletion settings. */
export interface AdminGroupTemplateRetentionSettings {
  readonly organizationId: number;
  readonly enabled: boolean;
  readonly retentionDays: number;
}

/** Paginated list of gallery group templates returned to administrators. */
export interface PaginatedAdminGroupTemplates {
  readonly items: readonly AdminGroupTemplateItem[];
  readonly total: number;
  readonly limit: number;
  readonly offset: number;
}

/** Raw SQL projection returned by template metadata queries. */
export interface AdminGroupTemplateRawRow {
  readonly id: number | string;
  readonly name: string;
  readonly description: string | null;
  readonly isPublic: boolean | string;
  readonly organizationId: number | string;
  readonly baseGroupId: number | string | null;
  readonly liveGroupName: string | null;
  readonly liveGroupSubjectName: string | null;
  readonly snapshotGroupName: string | null;
  readonly snapshotGroupSubjectName: string | null;
  readonly creatorAccountId: number | string;
  readonly creatorNickname: string | null;
  readonly creatorFirstName: string | null;
  readonly creatorLastName: string | null;
  readonly creatorShowNickname: boolean | string | null;
  readonly createdAt: Date | string;
  readonly publishedAt: Date | string | null;
}
