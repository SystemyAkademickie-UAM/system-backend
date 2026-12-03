import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Request } from 'express';
import { Repository } from 'typeorm';

import { MILLISECONDS_PER_DAY } from '../../constants/admin-group-templates-constants';
import { AccountEntity } from '../../database/entities/account.entity';
import { GroupTemplateEntity } from '../../database/entities/group-template.entity';
import { OrganizationEntity } from '../../database/entities/organization.entity';
import type {
  AdminGroupTemplateActor,
  AdminGroupTemplateRetentionSettings,
} from './admin-group-template.types';
import { AdminGroupTemplatesAccessService } from './admin-group-templates-access.service';
import type { UpdateAdminGroupTemplatesRetentionDto } from './dto/update-admin-group-templates-retention.dto';

/**
 * Manages per-organization automatic deletion settings for public gallery templates
 * and purges expired gallery templates when scheduled.
 */
@Injectable()
export class AdminGroupTemplatesRetentionService {
  private readonly logger = new Logger(AdminGroupTemplatesRetentionService.name);

  constructor(
    private readonly accessService: AdminGroupTemplatesAccessService,
    @InjectRepository(OrganizationEntity)
    private readonly organizationRepository: Repository<OrganizationEntity>,
    @InjectRepository(GroupTemplateEntity)
    private readonly templatesRepository: Repository<GroupTemplateEntity>,
  ) {}

  /** Returns auto-deletion settings for the caller's or target organization. */
  async getRetentionSettings(
    req: Request,
    requestedOrganizationId?: number,
  ): Promise<AdminGroupTemplateRetentionSettings> {
    const actor = await this.accessService.resolveActor(req);
    const organizationId = this.resolveRequiredOrganizationId(actor, requestedOrganizationId);
    const organization = await this.findActiveOrganizationOrFail(organizationId);
    return {
      organizationId: organization.id,
      enabled: organization.templateAutoDeleteEnabled,
      retentionDays: organization.templateAutoDeleteAfterDays,
    };
  }

  /** Updates auto-deletion toggle and retention days for the target organization. */
  async updateRetentionSettings(
    req: Request,
    dto: UpdateAdminGroupTemplatesRetentionDto,
  ): Promise<AdminGroupTemplateRetentionSettings> {
    const actor = await this.accessService.resolveActor(req);
    const organizationId = this.resolveRequiredOrganizationId(actor, dto.organizationId);
    const organization = await this.findActiveOrganizationOrFail(organizationId);
    await this.organizationRepository.update(
      { id: organization.id },
      {
        templateAutoDeleteEnabled: dto.enabled,
        templateAutoDeleteAfterDays: dto.retentionDays,
      },
    );
    this.logger.log(
      `Admin user ${actor.userId} updated template auto-delete for organization ${organization.id}: enabled=${dto.enabled}, retentionDays=${dto.retentionDays}`,
    );
    return {
      organizationId: organization.id,
      enabled: dto.enabled,
      retentionDays: dto.retentionDays,
    };
  }

  /**
   * Purges expired public gallery templates across all active organizations
   * where automatic deletion is enabled. Returns the total count of deleted templates.
   */
  async purgeExpiredTemplates(now: Date = new Date()): Promise<number> {
    const enabledOrganizations = await this.organizationRepository.find({
      where: { isActive: true, templateAutoDeleteEnabled: true },
      select: ['id', 'templateAutoDeleteAfterDays'],
    });
    if (enabledOrganizations.length === 0) {
      return 0;
    }
    let totalDeleted = 0;
    for (const org of enabledOrganizations) {
      const cutoff = new Date(now.getTime() - org.templateAutoDeleteAfterDays * MILLISECONDS_PER_DAY);
      const deletedCount = await this.deleteExpiredOrganizationTemplates(org.id, cutoff);
      totalDeleted += deletedCount;
    }
    if (totalDeleted > 0) {
      this.logger.log(`Auto-deleted ${totalDeleted} expired public gallery template(s).`);
    }
    return totalDeleted;
  }

  private async deleteExpiredOrganizationTemplates(organizationId: number, cutoff: Date): Promise<number> {
    const accountIdsSubquery = this.templatesRepository.manager
      .createQueryBuilder(AccountEntity, 'acc')
      .select('acc.id')
      .where('acc.organization_id = :organizationId');
    const result = await this.templatesRepository
      .createQueryBuilder()
      .delete()
      .from(GroupTemplateEntity)
      .where('is_public = :isPublic', { isPublic: true })
      .andWhere(`creator_account_id IN (${accountIdsSubquery.getQuery()})`)
      .andWhere('COALESCE(published_at, created_at) <= :cutoff', { cutoff })
      .setParameters({ organizationId })
      .execute();
    return result.affected ?? 0;
  }

  private resolveRequiredOrganizationId(
    actor: AdminGroupTemplateActor,
    requestedOrganizationId?: number,
  ): number {
    if (actor.isSuperAdmin) {
      const targetId = requestedOrganizationId ?? actor.organizationId;
      if (targetId === null || targetId === undefined) {
        throw new BadRequestException('organizationId is required');
      }
      return targetId;
    }
    if (requestedOrganizationId !== undefined && requestedOrganizationId !== actor.organizationId) {
      throw new ForbiddenException('Not authorized to manage retention settings of another organization');
    }
    if (actor.organizationId === null) {
      throw new ForbiddenException('Requires session organization');
    }
    return actor.organizationId;
  }

  private async findActiveOrganizationOrFail(organizationId: number): Promise<OrganizationEntity> {
    const organization = await this.organizationRepository.findOne({
      where: { id: organizationId, isActive: true },
    });
    if (!organization) {
      throw new NotFoundException(`Organization ${organizationId} not found`);
    }
    return organization;
  }
}
