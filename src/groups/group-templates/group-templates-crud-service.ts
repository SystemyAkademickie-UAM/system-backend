import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';

import { EDUCATION_SCHEMA } from '../../constants/database-schema-constants';
import { AccountEntity } from '../../database/entities/account.entity';
import { GroupTemplateFavoriteEntity } from '../../database/entities/group-template-favorite.entity';
import { GroupTemplateEntity } from '../../database/entities/group-template.entity';
import { UserEntity } from '../../database/entities/user.entity';
import { formatLecturerDisplay } from '../../utils/lecturer-display.util';
import {
  ImportGroupTemplateDuplicateStrategy,
  ImportGroupTemplateVisibilityMode,
  type ImportGroupTemplatesDto,
} from '../dto/group-templates-json.dto';
import {
  buildUniqueTemplateName,
  GROUP_TEMPLATE_JSON_FORMAT,
  GROUP_TEMPLATE_JSON_FORMAT_VERSION,
  validateAndSanitizeTemplateData,
  type GroupTemplatesExportPayload,
  type ImportedTemplateSummary,
  type ImportGroupTemplatesResult,
  type SkippedTemplateSummary,
} from './group-templates-json.validator';

export interface PaginatedGroupTemplates {
  items: GroupTemplateListItem[];
  total: number;
  limit: number;
  offset: number;
}

export interface GroupTemplateListItem {
  id: number;
  name: string;
  description: string | null;
  isPublic: boolean;
  creatorAccountId: number;
  baseGroupId: number | null;
  createdAt: string;
  publishedAt: string | null;
  isFavorite: boolean;
  isOwn?: boolean;
  creatorNickname?: string;
  creatorLegalName?: string;
  creatorDisplayName?: string;
}

@Injectable()
export class GroupTemplatesCrudService {
  constructor(
    @InjectRepository(GroupTemplateEntity)
    private readonly templatesRepository: Repository<GroupTemplateEntity>,
    @InjectRepository(GroupTemplateFavoriteEntity)
    private readonly favoritesRepository: Repository<GroupTemplateFavoriteEntity>) {}

  async getTemplates(
    lecturerAccountId: number,
    scope: 'my' | 'public',
    limit: number,
    offset: number,
    favoritesOnly: boolean = false): Promise<PaginatedGroupTemplates> {
    const query = this.templatesRepository.createQueryBuilder('t')
      .select([
        't.id',
        't.name',
        't.description',
        't.isPublic',
        't.publishedAt',
        't.creatorAccountId',
        't.baseGroupId',
        't.createdAt',
      ]);

    if (scope === 'my') {
      query.where('t.creator_account_id = :accountId', { accountId: lecturerAccountId });
      query.orderBy('t.created_at', 'DESC');
    } else {
      query.where('t.is_public = :isPublic', { isPublic: true });

      if (favoritesOnly) {
        query.andWhere(
          `EXISTS (
            SELECT 1 FROM ${EDUCATION_SCHEMA}.group_template_favorites fav
            WHERE fav.template_id = t.id AND fav.account_id = :accountId
          )`,
          { accountId: lecturerAccountId },
        );
      }

      query.orderBy('t.created_at', 'DESC');
    }

    query.skip(offset).take(limit);

    const [entities, total] = await query.getManyAndCount();
    const favoriteIds = scope === 'public'
      ? (favoritesOnly
        ? new Set(entities.map((template) => template.id))
        : await this.loadFavoriteTemplateIds(lecturerAccountId, entities.map((template) => template.id)))
      : new Set<number>();

    const orderedEntities = scope === 'public' && !favoritesOnly
      ? [...entities].sort((left, right) => {
        const leftFavorite = favoriteIds.has(left.id);
        const rightFavorite = favoriteIds.has(right.id);
        if (leftFavorite !== rightFavorite) {
          return leftFavorite ? -1 : 1;
        }
        return right.createdAt.getTime() - left.createdAt.getTime();
      })
      : entities;

    const creatorProfiles = await this.loadCreatorProfilesByAccountIds(
      orderedEntities.map((template) => template.creatorAccountId),
    );

    const items = orderedEntities.map((template) => {
      const creator = creatorProfiles.get(template.creatorAccountId);
      return {
        id: template.id,
        name: template.name,
        description: template.description,
        isPublic: template.isPublic,
        creatorAccountId: template.creatorAccountId,
        baseGroupId: template.baseGroupId,
        createdAt: template.createdAt.toISOString(),
        publishedAt: template.publishedAt ? template.publishedAt.toISOString() : null,
        isFavorite: favoriteIds.has(template.id),
        isOwn: template.creatorAccountId === lecturerAccountId,
        creatorNickname: creator?.nickname ?? '',
        creatorLegalName: creator?.legalName ?? '',
        creatorDisplayName: formatLecturerDisplay(
          creator?.nickname,
          creator?.name,
          creator?.surname,
          creator?.showNickname ?? true,
        ),
      };
    });

    return {
      items,
      total,
      limit,
      offset,
    };
  }

  async getTemplateDetails(
    templateId: number,
    lecturerAccountId: number): Promise<GroupTemplateEntity> {
    const template = await this.templatesRepository.findOne({ where: { id: templateId } });
    if (!template) {
      throw new NotFoundException(`Group template ${templateId} not found`);
    }

    if (!template.isPublic && template.creatorAccountId !== lecturerAccountId) {
      throw new ForbiddenException(`Cannot access private template ${templateId}`);
    }

    return template;
  }

  async setTemplateFavorite(
    templateId: number,
    lecturerAccountId: number,
    favorite: boolean): Promise<void> {
    const template = await this.templatesRepository.findOne({ where: { id: templateId } });
    if (!template) {
      throw new NotFoundException(`Group template ${templateId} not found`);
    }

    if (!template.isPublic) {
      throw new ForbiddenException('Favorites are only supported for public templates');
    }

    if (favorite) {
      const existing = await this.favoritesRepository.findOne({
        where: { accountId: lecturerAccountId, templateId },
      });
      if (!existing) {
        await this.favoritesRepository.save(
          this.favoritesRepository.create({ accountId: lecturerAccountId, templateId }),
        );
      }
      return;
    }

    await this.favoritesRepository.delete({ accountId: lecturerAccountId, templateId });
  }

  async updateTemplate(
    templateId: number,
    lecturerAccountId: number,
    updates: { name?: string; description?: string; isPublic?: boolean }): Promise<GroupTemplateEntity> {
    const template = await this.templatesRepository.findOne({ where: { id: templateId } });
    if (!template) {
      throw new NotFoundException(`Group template ${templateId} not found`);
    }

    if (template.creatorAccountId !== lecturerAccountId) {
      throw new ForbiddenException(`Only the creator can modify template ${templateId}`);
    }

    if (updates.name !== undefined) template.name = updates.name;
    if (updates.description !== undefined) template.description = updates.description;
    if (updates.isPublic !== undefined) {
      if (updates.isPublic && !template.isPublic) {
        template.publishedAt = new Date();
      } else if (!updates.isPublic) {
        template.publishedAt = null;
      }
      template.isPublic = updates.isPublic;
    }

    return this.templatesRepository.save(template);
  }

  async deleteTemplate(templateId: number, lecturerAccountId: number): Promise<void> {
    const template = await this.templatesRepository.findOne({ where: { id: templateId } });
    if (!template) {
      throw new NotFoundException(`Group template ${templateId} not found`);
    }

    if (template.creatorAccountId !== lecturerAccountId) {
      throw new ForbiddenException(`Only the creator can delete template ${templateId}`);
    }

    // Hard delete - does not affect groups created from it, and does not remove images.
    await this.templatesRepository.delete(templateId);
  }

  async cloneTemplate(
    templateId: number,
    lecturerAccountId: number,
    newName: string): Promise<GroupTemplateEntity> {
    const template = await this.templatesRepository.findOne({ where: { id: templateId } });
    if (!template) {
      throw new NotFoundException(`Group template ${templateId} not found`);
    }

    if (!template.isPublic && template.creatorAccountId !== lecturerAccountId) {
      throw new ForbiddenException(`Cannot clone private template ${templateId}`);
    }

    const clonedTemplate = this.templatesRepository.create({
      name: newName,
      description: template.description,
      isPublic: false,
      publishedAt: null,
      creatorAccountId: lecturerAccountId,
      baseGroupId: template.baseGroupId,
      data: template.data,
    });

    return this.templatesRepository.save(clonedTemplate);
  }

  async exportTemplatesAsJson(
    lecturerAccountId: number,
    options: { scope: 'my' | 'public'; favoritesOnly?: boolean; ids?: number[] },
  ): Promise<GroupTemplatesExportPayload> {
    let entities: GroupTemplateEntity[];
    let resolvedScope: 'public' | 'my' | 'selection';

    if (options.ids && options.ids.length > 0) {
      const uniqueIds = [...new Set(options.ids)];
      entities = await this.templatesRepository.find({
        where: { id: In(uniqueIds) },
        order: { createdAt: 'DESC' },
      });
      if (entities.length === 0) {
        throw new NotFoundException('No matching templates found for export');
      }
      for (const template of entities) {
        if (!template.isPublic && template.creatorAccountId !== lecturerAccountId) {
          throw new ForbiddenException(`Cannot export private template ${template.id}`);
        }
      }
      resolvedScope = 'selection';
    } else if (options.scope === 'my') {
      entities = await this.templatesRepository.find({
        where: { creatorAccountId: lecturerAccountId },
        order: { createdAt: 'DESC' },
      });
      resolvedScope = 'my';
    } else {
      const query = this.templatesRepository
        .createQueryBuilder('t')
        .where('t.is_public = :isPublic', { isPublic: true });

      if (options.favoritesOnly) {
        query.andWhere(
          `EXISTS (
            SELECT 1 FROM ${EDUCATION_SCHEMA}.group_template_favorites fav
            WHERE fav.template_id = t.id AND fav.account_id = :accountId
          )`,
          { accountId: lecturerAccountId },
        );
      }

      entities = await query.orderBy('t.created_at', 'DESC').getMany();
      resolvedScope = 'public';
    }

    const exportedTemplates = entities.map((template) => ({
      name: template.name,
      description: template.description ?? null,
      isPublic: Boolean(template.isPublic),
      data: template.data,
    }));

    return {
      format: GROUP_TEMPLATE_JSON_FORMAT,
      formatVersion: GROUP_TEMPLATE_JSON_FORMAT_VERSION,
      exportedAt: new Date().toISOString(),
      scope: resolvedScope,
      count: exportedTemplates.length,
      templates: exportedTemplates,
    };
  }

  async importTemplatesFromJson(
    lecturerAccountId: number,
    dto: ImportGroupTemplatesDto,
  ): Promise<ImportGroupTemplatesResult> {
    if (dto.format !== undefined && dto.format !== GROUP_TEMPLATE_JSON_FORMAT) {
      throw new BadRequestException(`Unsupported template JSON format: ${dto.format}`);
    }
    if (
      dto.formatVersion !== undefined &&
      dto.formatVersion !== GROUP_TEMPLATE_JSON_FORMAT_VERSION
    ) {
      throw new BadRequestException(
        `Unsupported template JSON formatVersion: ${dto.formatVersion}`,
      );
    }

    const sanitizedEntries = dto.templates.map((entry, index) => ({
      name: entry.name.trim(),
      description: entry.description ?? null,
      isPublicFromFile: Boolean(entry.isPublic),
      data: validateAndSanitizeTemplateData(entry.data, index),
    }));

    const visibilityMode =
      dto.visibilityMode ?? ImportGroupTemplateVisibilityMode.PRIVATE;
    const duplicateStrategy =
      dto.duplicateStrategy ?? ImportGroupTemplateDuplicateStrategy.RENAME;

    return this.templatesRepository.manager.transaction(async (manager) => {
      const existingOwned = await manager.find(GroupTemplateEntity, {
        where: { creatorAccountId: lecturerAccountId },
        select: ['name'],
      });
      const existingNamesLower = new Set(
        existingOwned.map((row) => row.name.trim().toLowerCase()),
      );

      const imported: ImportedTemplateSummary[] = [];
      const skipped: SkippedTemplateSummary[] = [];
      const now = new Date();

      for (const entry of sanitizedEntries) {
        const lowerName = entry.name.toLowerCase();
        if (
          duplicateStrategy === ImportGroupTemplateDuplicateStrategy.SKIP &&
          existingNamesLower.has(lowerName)
        ) {
          skipped.push({ name: entry.name, reason: 'duplicate' });
          continue;
        }

        const resolvedName = buildUniqueTemplateName(entry.name, existingNamesLower);
        const isPublic =
          visibilityMode === ImportGroupTemplateVisibilityMode.PUBLIC
            ? true
            : visibilityMode === ImportGroupTemplateVisibilityMode.PRESERVE
              ? entry.isPublicFromFile
              : false;

        const entity = manager.create(GroupTemplateEntity, {
          name: resolvedName,
          description: entry.description,
          isPublic,
          publishedAt: isPublic ? now : null,
          creatorAccountId: lecturerAccountId,
          baseGroupId: null,
          data: entry.data,
        });
        const saved = await manager.save(GroupTemplateEntity, entity);
        imported.push({
          id: saved.id,
          name: saved.name,
          isPublic: saved.isPublic,
        });
      }

      return {
        importedCount: imported.length,
        skippedCount: skipped.length,
        imported,
        skipped,
      };
    });
  }

  private async loadFavoriteTemplateIds(
    lecturerAccountId: number,
    templateIds: number[]): Promise<Set<number>> {
    if (templateIds.length === 0) {
      return new Set();
    }

    const favorites = await this.favoritesRepository
      .createQueryBuilder('f')
      .select('f.templateId', 'templateId')
      .where('f.account_id = :accountId', { accountId: lecturerAccountId })
      .andWhere('f.template_id IN (:...templateIds)', { templateIds })
      .getRawMany<{ templateId: number }>();

    return new Set(favorites.map((row) => Number(row.templateId)));
  }

  private async loadCreatorProfilesByAccountIds(
    accountIds: number[]): Promise<Map<number, {
      nickname: string;
      name: string;
      surname: string;
      legalName: string;
      showNickname: boolean;
    }>> {
    const uniqueIds = [...new Set(accountIds)];
    if (uniqueIds.length === 0) {
      return new Map();
    }

    const rows = await this.templatesRepository.manager
      .getRepository(AccountEntity)
      .createQueryBuilder('account')
      .innerJoin(UserEntity, 'user', 'user.id = account.user_id')
      .select('account.id', 'accountId')
      .addSelect('user.nickname', 'nickname')
      .addSelect('user.name', 'name')
      .addSelect('user.surname', 'surname')
      .addSelect('user.show_nickname', 'showNickname')
      .where('account.id IN (:...uniqueIds)', { uniqueIds })
      .getRawMany<{
        accountId: number | string;
        nickname: string;
        name: string;
        surname: string;
        showNickname: boolean | string;
      }>();

    const profiles = new Map<number, {
      nickname: string;
      name: string;
      surname: string;
      legalName: string;
      showNickname: boolean;
    }>();
    rows.forEach((row) => {
      const name = String(row.name ?? '').trim();
      const surname = String(row.surname ?? '').trim();
      const legalName = [name, surname].filter(Boolean).join(' ').trim();
      const showNickname = row.showNickname === true
        || row.showNickname === 't'
        || String(row.showNickname) === '1';
      profiles.set(Number(row.accountId), {
        nickname: String(row.nickname ?? '').trim(),
        name,
        surname,
        legalName,
        showNickname,
      });
    });

    return profiles;
  }
}
