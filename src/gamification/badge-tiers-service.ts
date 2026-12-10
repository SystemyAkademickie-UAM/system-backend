import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Request } from 'express';
import { DataSource, type EntityManager, Repository } from 'typeorm';

import { SessionService, type SessionSubject } from '../auth/session/session.service';
import { BADGE_TIERS_MAX_PER_GROUP, DEFAULT_BADGE_TIERS } from '../constants/badge-tiers-constants';
import { STUDENT_ROLE_NAME } from '../constants/role-name-constants';
import { BadgeEntity, BadgeRarity } from '../database/entities/badge.entity';
import { BadgeTierEntity } from '../database/entities/badge-tier.entity';
import { EnrollmentEntity } from '../database/entities/enrollment.entity';
import { GroupEntity } from '../database/entities/group.entity';
import { GroupAuthorizationService } from '../groups/group-authorization.service';
import { UserRolesService } from '../user-roles/user-roles-service';
import type { CreateBadgeTierDto } from './dto/create-badge-tier.dto';
import type { ReorderBadgeTiersDto } from './dto/reorder-badge-tiers.dto';
import type { UpdateBadgeTierDto } from './dto/update-badge-tier.dto';

const POSTGRES_UNIQUE_VIOLATION_CODE = '23505';

/** Badge tier list item returned by `GET /groups/:groupId/badge-tiers`. */
export interface BadgeTierListItem {
  readonly id: number;
  readonly groupId: number;
  readonly name: string;
  readonly color: string;
  readonly displayOrder: number;
  readonly defaultKey: string | null;
  readonly badgeCount: number;
}

/** Response returned after deleting a badge tier. */
export interface DeleteBadgeTierResponse {
  readonly deleted: boolean;
  readonly id: number;
  readonly reassignedBadgesCount: number;
}

/** Resolved tier and synchronized legacy rarity for badge creation/updates. */
export interface ResolvedBadgeTierSelection {
  readonly tier: BadgeTierEntity | null;
  readonly rarity: string;
}

type TierBadgeCountRow = {
  tierId: number | string;
  badgeCount: number | string;
};

/**
 * Manages per-group badge tiers (customizable rarities with name, color, and order)
 * in `gamification.badge_tiers`.
 */
@Injectable()
export class BadgeTiersService {
  private readonly logger = new Logger(BadgeTiersService.name);

  constructor(
    private readonly sessionService: SessionService,
    private readonly userRolesService: UserRolesService,
    private readonly groupAuthorizationService: GroupAuthorizationService,
    private readonly dataSource: DataSource,
    @InjectRepository(BadgeTierEntity)
    private readonly badgeTierRepository: Repository<BadgeTierEntity>,
    @InjectRepository(BadgeEntity)
    private readonly badgeRepository: Repository<BadgeEntity>,
    @InjectRepository(GroupEntity)
    private readonly groupRepository: Repository<GroupEntity>,
    @InjectRepository(EnrollmentEntity)
    private readonly enrollmentRepository: Repository<EnrollmentEntity>) {}

  /**
   * Seeds the four default badge tiers for a course group when it has no tiers yet.
   * Safe under concurrent calls thanks to the unique indexes on `gamification.badge_tiers`.
   */
  async seedDefaultTiersForGroup(groupId: number, manager?: EntityManager): Promise<BadgeTierEntity[]> {
    const repo = manager ? manager.getRepository(BadgeTierEntity) : this.badgeTierRepository;
    const existing = await repo.find({ where: { groupId }, order: { displayOrder: 'ASC', id: 'ASC' } });
    if (existing.length > 0) {
      return existing;
    }
    const entities = DEFAULT_BADGE_TIERS.map((seed) => repo.create({
      groupId,
      name: seed.name,
      color: seed.color,
      displayOrder: seed.displayOrder,
      defaultKey: seed.defaultKey,
    }));
    try {
      return await repo.save(entities);
    } catch (err: unknown) {
      if (this.isUniqueViolation(err)) {
        return repo.find({ where: { groupId }, order: { displayOrder: 'ASC', id: 'ASC' } });
      }
      throw err;
    }
  }

  /**
   * Lists all badge tiers of a group ordered by `displayOrder ASC, id ASC`.
   * Group owners see total badge counts; enrolled students see published badge counts only.
   */
  async getTiersForGroup(req: Request, groupId: number, queryAuth?: string): Promise<BadgeTierListItem[]> {
    const isOwner = await this.assertCanReadGroupTiers(req, groupId, queryAuth);
    const tiers = await this.seedDefaultTiersForGroup(groupId);
    const countsByTierId = await this.loadBadgeCountsByTierId(groupId, !isOwner);
    return tiers.map((tier) => ({
      id: tier.id,
      groupId: tier.groupId,
      name: tier.name,
      color: tier.color,
      displayOrder: tier.displayOrder,
      defaultKey: tier.defaultKey,
      badgeCount: countsByTierId.get(tier.id) ?? 0,
    }));
  }

  /**
   * Creates a new custom badge tier in a course group.
   */
  async createTier(req: Request, groupId: number, dto: CreateBadgeTierDto): Promise<BadgeTierEntity> {
    await this.assertGroupManager(req, groupId, dto.auth);
    const existingTiers = await this.seedDefaultTiersForGroup(groupId);
    if (existingTiers.length >= BADGE_TIERS_MAX_PER_GROUP) {
      throw new BadRequestException(`A group cannot have more than ${BADGE_TIERS_MAX_PER_GROUP} badge tiers`);
    }
    this.assertNameUniqueInList(existingTiers, dto.name);
    const displayOrder = dto.displayOrder ?? this.computeNextDisplayOrder(existingTiers);
    const tier = this.badgeTierRepository.create({
      groupId,
      name: dto.name,
      color: dto.color,
      displayOrder,
      defaultKey: null,
    });
    const saved = await this.saveTierOrThrowConflict(this.badgeTierRepository, tier);
    this.logger.log(`Badge tier "${saved.name}" (id=${saved.id}) created for group ${groupId}`);
    return saved;
  }

  /**
   * Updates an existing badge tier (both default-seeded and custom tiers are editable).
   */
  async updateTier(req: Request, groupId: number, tierId: number, dto: UpdateBadgeTierDto): Promise<BadgeTierEntity> {
    await this.assertGroupManager(req, groupId, dto.auth);
    const tier = await this.badgeTierRepository.findOne({ where: { id: tierId, groupId } });
    if (!tier) {
      throw new NotFoundException(`Badge tier with id ${tierId} not found in group ${groupId}`);
    }
    if (dto.name !== undefined && dto.name.toLowerCase() !== tier.name.toLowerCase()) {
      const groupTiers = await this.badgeTierRepository.find({ where: { groupId } });
      this.assertNameUniqueInList(groupTiers, dto.name, tierId);
    }
    if (dto.name !== undefined) {
      tier.name = dto.name;
    }
    if (dto.color !== undefined) {
      tier.color = dto.color;
    }
    if (dto.displayOrder !== undefined) {
      tier.displayOrder = dto.displayOrder;
    }
    const saved = await this.saveTierOrThrowConflict(this.badgeTierRepository, tier);
    this.logger.log(`Badge tier "${saved.name}" (id=${saved.id}) updated in group ${groupId}`);
    return saved;
  }

  /**
   * Atomically updates `displayOrder` for a batch of badge tiers in a course group.
   */
  async reorderTiers(req: Request, groupId: number, dto: ReorderBadgeTiersDto): Promise<BadgeTierEntity[]> {
    await this.assertGroupManager(req, groupId, dto.auth);
    this.assertNoDuplicateOrderIds(dto);
    return this.dataSource.transaction(async (manager) => {
      const repo = manager.getRepository(BadgeTierEntity);
      const groupTiers = await repo.find({ where: { groupId }, order: { displayOrder: 'ASC', id: 'ASC' } });
      const tiersById = new Map<number, BadgeTierEntity>(groupTiers.map((tier) => [tier.id, tier]));
      const toUpdate = dto.items.map((item) => {
        const tier = tiersById.get(item.id);
        if (!tier) {
          throw new NotFoundException(`Badge tier with id ${item.id} not found in group ${groupId}`);
        }
        tier.displayOrder = item.displayOrder;
        return tier;
      });
      await repo.save(toUpdate);
      return repo.find({ where: { groupId }, order: { displayOrder: 'ASC', id: 'ASC' } });
    });
  }

  /**
   * Deletes a badge tier from a course group.
   * Protects against deleting the last remaining tier and requires `replacementTierId`
   * when badges currently reference the tier.
   */
  async deleteTier(
    req: Request,
    groupId: number,
    tierId: number,
    options?: { readonly replacementTierId?: number; readonly auth?: string }): Promise<DeleteBadgeTierResponse> {
    await this.assertGroupManager(req, groupId, options?.auth);
    const replacementTierId = options?.replacementTierId;
    if (replacementTierId !== undefined && replacementTierId === tierId) {
      throw new BadRequestException('replacementTierId must differ from the deleted tier id');
    }
    return this.dataSource.transaction(async (manager) => {
      const groupTiers = await this.lockGroupTiers(manager, groupId);
      const target = groupTiers.find((tier) => tier.id === tierId);
      if (!target) {
        throw new NotFoundException(`Badge tier with id ${tierId} not found in group ${groupId}`);
      }
      if (groupTiers.length <= 1) {
        throw new ConflictException('Cannot delete the last remaining badge tier in the group');
      }
      const replacement = this.resolveReplacementTier(groupTiers, replacementTierId, groupId);
      const reassignedBadgesCount = await this.reassignBadgesBeforeDelete(manager, groupId, target, replacement);
      await manager.remove(BadgeTierEntity, target);
      this.logger.log(`Badge tier "${target.name}" (id=${tierId}) deleted from group ${groupId}`);
      return { deleted: true, id: tierId, reassignedBadgesCount };
    });
  }

  /**
   * Resolves the target badge tier and synchronized legacy rarity for badge creation/updates.
   */
  async resolveTierForBadge(
    groupId: number,
    input: { readonly tierId?: number; readonly rarity?: BadgeRarity }): Promise<ResolvedBadgeTierSelection> {
    if (input.tierId !== undefined) {
      const tier = await this.badgeTierRepository.findOne({ where: { id: input.tierId, groupId } });
      if (!tier) {
        throw new BadRequestException(`Badge tier with id ${input.tierId} not found in group ${groupId}`);
      }
      return { tier, rarity: tier.defaultKey ?? input.rarity ?? BadgeRarity.COMMON };
    }
    const tiers = await this.seedDefaultTiersForGroup(groupId);
    const requestedRarity = input.rarity ?? BadgeRarity.COMMON;
    const matched = tiers.find((tier) => tier.defaultKey === requestedRarity) ?? tiers[0] ?? null;
    return { tier: matched, rarity: requestedRarity };
  }

  private async assertCanReadGroupTiers(req: Request, groupId: number, queryAuth?: string): Promise<boolean> {
    const subject = await this.requireSubject(req, queryAuth);
    await this.assertGroupExists(groupId);
    const isOwner = await this.groupAuthorizationService.isLecturerOwner(
      subject.userId,
      groupId,
      subject.organizationId);
    if (isOwner) {
      return true;
    }
    await this.assertEnrolledStudent(subject, groupId);
    return false;
  }

  private async assertGroupManager(req: Request, groupId: number, queryAuth?: string): Promise<void> {
    const subject = await this.requireSubject(req, queryAuth);
    await this.assertGroupExists(groupId);
    const isOwner = await this.groupAuthorizationService.isLecturerOwner(
      subject.userId,
      groupId,
      subject.organizationId);
    if (!isOwner) {
      throw new ForbiddenException('Not authorized to manage badge tiers in this group');
    }
  }

  private async requireSubject(req: Request, queryAuth?: string): Promise<SessionSubject> {
    const subject = await this.sessionService.resolveSubjectFromRequest(req, queryAuth);
    if (!subject) {
      throw new UnauthorizedException('Not authorized');
    }
    return subject;
  }

  private async assertGroupExists(groupId: number): Promise<void> {
    const exists = await this.groupRepository.exist({ where: { id: groupId } });
    if (!exists) {
      throw new NotFoundException(`Group with id ${groupId} not found`);
    }
  }

  private async assertEnrolledStudent(subject: SessionSubject, groupId: number): Promise<void> {
    const studentAccountId = subject.organizationId != null
      ? await this.userRolesService.findAccountIdForRoleInOrganization(
        subject.userId,
        subject.organizationId,
        STUDENT_ROLE_NAME)
      : await this.userRolesService.findAccountIdForRole(subject.userId, STUDENT_ROLE_NAME);
    if (studentAccountId === null) {
      throw new ForbiddenException('Not authorized to access badge tiers in this group');
    }
    const enrolled = await this.enrollmentRepository.exist({ where: { groupId, studentAccountId } });
    if (!enrolled) {
      throw new ForbiddenException('Not authorized to access badge tiers in this group');
    }
  }

  private async loadBadgeCountsByTierId(groupId: number, publishedOnly: boolean): Promise<Map<number, number>> {
    const qb = this.badgeRepository
      .createQueryBuilder('b')
      .select('b.tier_id', 'tierId')
      .addSelect('COUNT(*)', 'badgeCount')
      .where('b.group_id = :groupId', { groupId })
      .andWhere('b.tier_id IS NOT NULL');
    if (publishedOnly) {
      qb.andWhere('b.is_published = :isPublished', { isPublished: true });
    }
    const rows = await qb.groupBy('b.tier_id').getRawMany<TierBadgeCountRow>();
    const map = new Map<number, number>();
    for (const row of rows) {
      map.set(Number(row.tierId), Number(row.badgeCount));
    }
    return map;
  }

  private assertNameUniqueInList(tiers: readonly BadgeTierEntity[], candidateName: string, excludeTierId?: number): void {
    const normalized = candidateName.toLowerCase();
    const conflict = tiers.find((tier) => tier.id !== excludeTierId && tier.name.toLowerCase() === normalized);
    if (conflict) {
      throw new ConflictException(`Badge tier "${candidateName}" already exists in this group`);
    }
  }

  private computeNextDisplayOrder(tiers: readonly BadgeTierEntity[]): number {
    if (tiers.length === 0) {
      return 0;
    }
    const maxOrder = Math.max(...tiers.map((tier) => tier.displayOrder));
    return maxOrder + 1;
  }

  private assertNoDuplicateOrderIds(dto: ReorderBadgeTiersDto): void {
    const uniqueIds = new Set(dto.items.map((item) => item.id));
    if (uniqueIds.size !== dto.items.length) {
      throw new BadRequestException('Reorder payload contains duplicate badge tier ids');
    }
  }

  private lockGroupTiers(manager: EntityManager, groupId: number): Promise<BadgeTierEntity[]> {
    return manager
      .createQueryBuilder(BadgeTierEntity, 'bt')
      .setLock('pessimistic_write')
      .where('bt.group_id = :groupId', { groupId })
      .orderBy('bt.display_order', 'ASC')
      .addOrderBy('bt.id', 'ASC')
      .getMany();
  }

  private resolveReplacementTier(
    groupTiers: readonly BadgeTierEntity[],
    replacementTierId: number | undefined,
    groupId: number): BadgeTierEntity | null {
    if (replacementTierId === undefined) {
      return null;
    }
    const replacement = groupTiers.find((tier) => tier.id === replacementTierId);
    if (!replacement) {
      throw new NotFoundException(`Replacement badge tier with id ${replacementTierId} not found in group ${groupId}`);
    }
    return replacement;
  }

  private async reassignBadgesBeforeDelete(
    manager: EntityManager,
    groupId: number,
    target: BadgeTierEntity,
    replacement: BadgeTierEntity | null): Promise<number> {
    const badgeRepo = manager.getRepository(BadgeEntity);
    const assignedCount = await badgeRepo.count({ where: { groupId, tierId: target.id } });
    if (assignedCount === 0) {
      return 0;
    }
    if (!replacement) {
      throw new ConflictException(
        `Badge tier is used by ${assignedCount} badge(s); provide replacementTierId to reassign them before deleting`);
    }
    const updateValues: Partial<BadgeEntity> = replacement.defaultKey
      ? { tierId: replacement.id, rarity: replacement.defaultKey }
      : { tierId: replacement.id };
    await badgeRepo.update({ groupId, tierId: target.id }, updateValues);
    return assignedCount;
  }

  private async saveTierOrThrowConflict(
    repo: Repository<BadgeTierEntity>,
    tier: BadgeTierEntity): Promise<BadgeTierEntity> {
    try {
      return await repo.save(tier);
    } catch (err: unknown) {
      if (this.isUniqueViolation(err)) {
        throw new ConflictException(`Badge tier "${tier.name}" already exists in this group`);
      }
      throw err;
    }
  }

  private isUniqueViolation(err: unknown): boolean {
    if (typeof err !== 'object' || err === null) {
      return false;
    }
    const record = err as { code?: unknown; driverError?: { code?: unknown } };
    return record.code === POSTGRES_UNIQUE_VIOLATION_CODE
      || record.driverError?.code === POSTGRES_UNIQUE_VIOLATION_CODE;
  }
}
