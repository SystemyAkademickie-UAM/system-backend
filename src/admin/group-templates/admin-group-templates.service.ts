import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Request } from 'express';
import { Repository, SelectQueryBuilder } from 'typeorm';

import {
  ADMIN_GROUP_TEMPLATES_LIMIT_DEFAULT,
  ADMIN_GROUP_TEMPLATES_OFFSET_MIN,
} from '../../constants/admin-group-templates-constants';
import { AccountEntity } from '../../database/entities/account.entity';
import { GroupEntity } from '../../database/entities/group.entity';
import { GroupTemplateEntity } from '../../database/entities/group-template.entity';
import { UserEntity } from '../../database/entities/user.entity';
import type {
  AdminGroupTemplateItem,
  AdminGroupTemplateRawRow,
  PaginatedAdminGroupTemplates,
} from './admin-group-template.types';
import { AdminGroupTemplatesAccessService } from './admin-group-templates-access.service';
import { mapAdminGroupTemplateRow } from './admin-group-templates-mapper';
import type { ListAdminGroupTemplatesQueryDto } from './dto/list-admin-group-templates.query.dto';
import type { UpdateAdminGroupTemplateDto } from './dto/update-admin-group-template.dto';

interface TemplateFilterOptions {
  readonly organizationId: number | null;
  readonly search?: string;
}

function escapeIlikePattern(input: string): string {
  return input.replace(/[!%_]/g, (char) => `!${char}`);
}

/**
 * Service handling administrator inspection, metadata editing (`name`, `description`),
 * and deletion of public group templates in the template gallery.
 */
@Injectable()
export class AdminGroupTemplatesService {
  private readonly logger = new Logger(AdminGroupTemplatesService.name);

  constructor(
    private readonly accessService: AdminGroupTemplatesAccessService,
    @InjectRepository(GroupTemplateEntity)
    private readonly templatesRepository: Repository<GroupTemplateEntity>,
  ) {}

  /**
   * Lists public gallery templates with pagination and optional search.
   * Excludes the heavy `data` JSONB snapshot while including source group info.
   */
  async listTemplates(
    req: Request,
    query: ListAdminGroupTemplatesQueryDto,
  ): Promise<PaginatedAdminGroupTemplates> {
    const actor = await this.accessService.resolveActor(req);
    const organizationId = this.accessService.resolveTargetOrganizationId(actor, query.organizationId);
    const limit = query.limit ?? ADMIN_GROUP_TEMPLATES_LIMIT_DEFAULT;
    const offset = query.offset ?? ADMIN_GROUP_TEMPLATES_OFFSET_MIN;
    const filters: TemplateFilterOptions = { organizationId, search: query.search };
    const total = await this.createGalleryBaseQuery(filters).getCount();
    const rawRows = await this.selectMetadataColumns(this.createGalleryBaseQuery(filters))
      .orderBy('t.created_at', 'DESC')
      .addOrderBy('t.id', 'DESC')
      .offset(offset)
      .limit(limit)
      .getRawMany<AdminGroupTemplateRawRow>();
    const items = rawRows.map((row) => mapAdminGroupTemplateRow(row));
    return { items, total, limit, offset };
  }

  /**
   * Returns metadata for a single public gallery template (without its `data` snapshot).
   */
  async getTemplateById(req: Request, templateId: number): Promise<AdminGroupTemplateItem> {
    const actor = await this.accessService.resolveActor(req);
    const item = await this.loadGalleryTemplateOrFail(templateId);
    this.accessService.assertCanManageOrganization(actor, item.organizationId);
    return item;
  }

  /**
   * Updates only the `name` and/or `description` of a public gallery template.
   * Leaves the template content (`data`), visibility, and ownership untouched.
   */
  async updateTemplate(
    req: Request,
    templateId: number,
    dto: UpdateAdminGroupTemplateDto,
  ): Promise<AdminGroupTemplateItem> {
    if (dto.name === undefined && dto.description === undefined) {
      throw new BadRequestException('At least one of name or description must be provided');
    }
    const actor = await this.accessService.resolveActor(req);
    const existing = await this.loadGalleryTemplateOrFail(templateId);
    this.accessService.assertCanManageOrganization(actor, existing.organizationId);
    const updates: Partial<Pick<GroupTemplateEntity, 'name' | 'description'>> = {};
    if (dto.name !== undefined) {
      updates.name = dto.name;
    }
    if (dto.description !== undefined) {
      updates.description = dto.description;
    }
    const result = await this.templatesRepository.update({ id: templateId, isPublic: true }, updates);
    if (!result.affected) {
      throw new NotFoundException(`Group template ${templateId} not found in gallery`);
    }
    this.logger.log(`Admin user ${actor.userId} updated gallery template ${templateId}`);
    return this.loadGalleryTemplateOrFail(templateId);
  }

  /**
   * Permanently deletes a public template from the gallery.
   * Associated favorite rows cascade-delete; groups previously created from the template remain intact.
   */
  async deleteTemplate(req: Request, templateId: number): Promise<void> {
    const actor = await this.accessService.resolveActor(req);
    const existing = await this.loadGalleryTemplateOrFail(templateId);
    this.accessService.assertCanManageOrganization(actor, existing.organizationId);
    const result = await this.templatesRepository.delete({ id: templateId, isPublic: true });
    if (!result.affected) {
      throw new NotFoundException(`Group template ${templateId} not found in gallery`);
    }
    this.logger.log(`Admin user ${actor.userId} deleted gallery template ${templateId}`);
  }

  private async loadGalleryTemplateOrFail(templateId: number): Promise<AdminGroupTemplateItem> {
    const query = this.selectMetadataColumns(this.createJoinedQuery())
      .where('t.id = :templateId', { templateId })
      .andWhere('t.is_public = :isPublic', { isPublic: true });
    const row = await query.getRawOne<AdminGroupTemplateRawRow>();
    if (!row) {
      throw new NotFoundException(`Group template ${templateId} not found in gallery`);
    }
    return mapAdminGroupTemplateRow(row);
  }

  private createGalleryBaseQuery(filters: TemplateFilterOptions): SelectQueryBuilder<GroupTemplateEntity> {
    const query = this.createJoinedQuery().where('t.is_public = :isPublic', { isPublic: true });
    if (filters.organizationId !== null) {
      query.andWhere('acc.organization_id = :organizationId', { organizationId: filters.organizationId });
    }
    if (filters.search !== undefined) {
      const pattern = `%${escapeIlikePattern(filters.search)}%`;
      query.andWhere(
        `(t.name ILIKE :search ESCAPE '!' OR COALESCE(t.description, '') ILIKE :search ESCAPE '!' OR COALESCE(grp.name, t.data->'group'->>'name', '') ILIKE :search ESCAPE '!')`,
        { search: pattern },
      );
    }
    return query;
  }

  private createJoinedQuery(): SelectQueryBuilder<GroupTemplateEntity> {
    return this.templatesRepository
      .createQueryBuilder('t')
      .innerJoin(AccountEntity, 'acc', 'acc.id = t.creator_account_id')
      .innerJoin(UserEntity, 'usr', 'usr.id = acc.user_id')
      .leftJoin(GroupEntity, 'grp', 'grp.id = t.base_group_id');
  }

  private selectMetadataColumns(
    query: SelectQueryBuilder<GroupTemplateEntity>,
  ): SelectQueryBuilder<GroupTemplateEntity> {
    return query
      .select('t.id', 'id')
      .addSelect('t.name', 'name')
      .addSelect('t.description', 'description')
      .addSelect('t.is_public', 'isPublic')
      .addSelect('acc.organization_id', 'organizationId')
      .addSelect('t.base_group_id', 'baseGroupId')
      .addSelect('grp.name', 'liveGroupName')
      .addSelect('grp.subject_name', 'liveGroupSubjectName')
      .addSelect("t.data->'group'->>'name'", 'snapshotGroupName')
      .addSelect("t.data->'group'->>'subjectName'", 'snapshotGroupSubjectName')
      .addSelect('t.creator_account_id', 'creatorAccountId')
      .addSelect('usr.nickname', 'creatorNickname')
      .addSelect('usr.name', 'creatorFirstName')
      .addSelect('usr.surname', 'creatorLastName')
      .addSelect('usr.show_nickname', 'creatorShowNickname')
      .addSelect('t.created_at', 'createdAt')
      .addSelect('t.published_at', 'publishedAt');
  }
}
