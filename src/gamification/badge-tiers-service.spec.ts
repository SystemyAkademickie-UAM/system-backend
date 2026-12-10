import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import type { Request } from 'express';
import { DataSource } from 'typeorm';

import { SessionService } from '../auth/session/session.service';
import { BADGE_TIERS_MAX_PER_GROUP, DEFAULT_BADGE_TIERS } from '../constants/badge-tiers-constants';
import { STUDENT_ROLE_NAME } from '../constants/role-name-constants';
import { BadgeEntity, BadgeRarity } from '../database/entities/badge.entity';
import { BadgeTierEntity } from '../database/entities/badge-tier.entity';
import { EnrollmentEntity } from '../database/entities/enrollment.entity';
import { GroupEntity } from '../database/entities/group.entity';
import { GroupAuthorizationService } from '../groups/group-authorization.service';
import { UserRolesService } from '../user-roles/user-roles-service';
import { BadgeTiersService } from './badge-tiers-service';

const GROUP_ID = 7;
const ORGANIZATION_ID = 3;
const STUDENT_ACCOUNT_ID = 100;

function buildTier(overrides: Partial<BadgeTierEntity> = {}): BadgeTierEntity {
  return Object.assign(new BadgeTierEntity(), {
    id: 1,
    groupId: GROUP_ID,
    name: 'Zwykła',
    color: '#00eeff',
    displayOrder: 0,
    defaultKey: BadgeRarity.COMMON,
    ...overrides,
  });
}

function buildDefaultTiers(): BadgeTierEntity[] {
  return DEFAULT_BADGE_TIERS.map((seed, index) => buildTier({
    id: index + 1,
    name: seed.name,
    color: seed.color,
    displayOrder: seed.displayOrder,
    defaultKey: seed.defaultKey,
  }));
}

describe('BadgeTiersService', () => {
  let service: BadgeTiersService;
  let sessionService: { resolveSubjectFromRequest: jest.Mock };
  let userRolesService: { findAccountIdForRole: jest.Mock; findAccountIdForRoleInOrganization: jest.Mock };
  let groupAuthorizationService: { isLecturerOwner: jest.Mock };
  let badgeTierRepository: { find: jest.Mock; findOne: jest.Mock; create: jest.Mock; save: jest.Mock };
  let badgeCountQueryBuilder: {
    select: jest.Mock;
    addSelect: jest.Mock;
    where: jest.Mock;
    andWhere: jest.Mock;
    groupBy: jest.Mock;
    getRawMany: jest.Mock;
  };
  let badgeRepository: { createQueryBuilder: jest.Mock };
  let groupRepository: { exist: jest.Mock };
  let enrollmentRepository: { exist: jest.Mock };
  let txTierQueryBuilder: {
    setLock: jest.Mock;
    where: jest.Mock;
    orderBy: jest.Mock;
    addOrderBy: jest.Mock;
    getMany: jest.Mock;
  };
  let txTierRepo: { find: jest.Mock; save: jest.Mock };
  let txBadgeRepo: { count: jest.Mock; update: jest.Mock };
  let txManager: {
    getRepository: jest.Mock;
    createQueryBuilder: jest.Mock;
    remove: jest.Mock;
  };
  let dataSource: { transaction: jest.Mock };
  const mockRequest = {} as Request;

  beforeEach(async () => {
    sessionService = {
      resolveSubjectFromRequest: jest.fn().mockResolvedValue({
        userId: 1,
        sessionId: 1,
        activeRole: null,
        organizationId: ORGANIZATION_ID,
      }),
    };
    userRolesService = {
      findAccountIdForRole: jest.fn().mockResolvedValue(STUDENT_ACCOUNT_ID),
      findAccountIdForRoleInOrganization: jest.fn().mockResolvedValue(STUDENT_ACCOUNT_ID),
    };
    groupAuthorizationService = { isLecturerOwner: jest.fn().mockResolvedValue(true) };
    badgeTierRepository = {
      find: jest.fn().mockResolvedValue(buildDefaultTiers()),
      findOne: jest.fn(),
      create: jest.fn((data: Partial<BadgeTierEntity>) => buildTier({ id: 50, ...data })),
      save: jest.fn(async (input: BadgeTierEntity | BadgeTierEntity[]) => input),
    };
    badgeCountQueryBuilder = {
      select: jest.fn().mockReturnThis(),
      addSelect: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      groupBy: jest.fn().mockReturnThis(),
      getRawMany: jest.fn().mockResolvedValue([
        { tierId: 1, badgeCount: '2' },
        { tierId: 4, badgeCount: '1' },
      ]),
    };
    badgeRepository = { createQueryBuilder: jest.fn().mockReturnValue(badgeCountQueryBuilder) };
    groupRepository = { exist: jest.fn().mockResolvedValue(true) };
    enrollmentRepository = { exist: jest.fn().mockResolvedValue(true) };
    txTierQueryBuilder = {
      setLock: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      addOrderBy: jest.fn().mockReturnThis(),
      getMany: jest.fn().mockResolvedValue(buildDefaultTiers()),
    };
    txTierRepo = {
      find: jest.fn().mockResolvedValue(buildDefaultTiers()),
      save: jest.fn(async (items: BadgeTierEntity[]) => items),
    };
    txBadgeRepo = {
      count: jest.fn().mockResolvedValue(0),
      update: jest.fn().mockResolvedValue({ affected: 0 }),
    };
    txManager = {
      getRepository: jest.fn((entity: unknown) => {
        if (entity === BadgeTierEntity) {
          return txTierRepo;
        }
        return txBadgeRepo;
      }),
      createQueryBuilder: jest.fn().mockReturnValue(txTierQueryBuilder),
      remove: jest.fn().mockResolvedValue(undefined),
    };
    dataSource = {
      transaction: jest.fn(async (cb: (manager: typeof txManager) => Promise<unknown>) => cb(txManager)),
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        BadgeTiersService,
        { provide: SessionService, useValue: sessionService },
        { provide: UserRolesService, useValue: userRolesService },
        { provide: GroupAuthorizationService, useValue: groupAuthorizationService },
        { provide: DataSource, useValue: dataSource },
        { provide: getRepositoryToken(BadgeTierEntity), useValue: badgeTierRepository },
        { provide: getRepositoryToken(BadgeEntity), useValue: badgeRepository },
        { provide: getRepositoryToken(GroupEntity), useValue: groupRepository },
        { provide: getRepositoryToken(EnrollmentEntity), useValue: enrollmentRepository },
      ],
    }).compile();
    service = module.get<BadgeTiersService>(BadgeTiersService);
  });

  describe('seedDefaultTiersForGroup', () => {
    it('seeds all four default tiers when the group currently has none', async () => {
      badgeTierRepository.find.mockResolvedValueOnce([]);
      const actual = await service.seedDefaultTiersForGroup(GROUP_ID);
      expect(badgeTierRepository.save).toHaveBeenCalledTimes(1);
      expect(actual).toHaveLength(4);
      expect(actual.map((tier) => tier.name)).toEqual(['Zwykła', 'Niezwykła', 'Rzadka', 'Epicka']);
      expect(actual.map((tier) => tier.color)).toEqual(['#00eeff', '#ddff00', '#ff9142', '#e486db']);
    });

    it('returns existing tiers without re-seeding when tiers already exist', async () => {
      const existing = [buildTier({ id: 9, name: 'Własna', defaultKey: null })];
      badgeTierRepository.find.mockResolvedValueOnce(existing);
      const actual = await service.seedDefaultTiersForGroup(GROUP_ID);
      expect(actual).toEqual(existing);
      expect(badgeTierRepository.save).not.toHaveBeenCalled();
    });

    it('re-reads tiers cleanly when a concurrent seed triggers a Postgres 23505 unique violation', async () => {
      const seeded = buildDefaultTiers();
      badgeTierRepository.find.mockResolvedValueOnce([]).mockResolvedValueOnce(seeded);
      badgeTierRepository.save.mockRejectedValueOnce({ driverError: { code: '23505' } });
      const actual = await service.seedDefaultTiersForGroup(GROUP_ID);
      expect(actual).toEqual(seeded);
    });
  });

  describe('getTiersForGroup', () => {
    it('rejects unauthenticated callers with 401 Unauthorized', async () => {
      sessionService.resolveSubjectFromRequest.mockResolvedValue(null);
      await expect(service.getTiersForGroup(mockRequest, GROUP_ID)).rejects.toThrow(UnauthorizedException);
    });

    it('throws 404 NotFound when the group does not exist', async () => {
      groupRepository.exist.mockResolvedValue(false);
      await expect(service.getTiersForGroup(mockRequest, GROUP_ID)).rejects.toThrow(NotFoundException);
    });

    it('rejects a student who is not enrolled in the group with 403 Forbidden', async () => {
      groupAuthorizationService.isLecturerOwner.mockResolvedValue(false);
      enrollmentRepository.exist.mockResolvedValue(false);
      await expect(service.getTiersForGroup(mockRequest, GROUP_ID)).rejects.toThrow(ForbiddenException);
    });

    it('returns ordered tiers with total badge counts for the group owner', async () => {
      const actual = await service.getTiersForGroup(mockRequest, GROUP_ID);
      expect(actual).toHaveLength(4);
      expect(actual[0]).toEqual({
        id: 1,
        groupId: GROUP_ID,
        name: 'Zwykła',
        color: '#00eeff',
        displayOrder: 0,
        defaultKey: 'common',
        badgeCount: 2,
      });
      expect(actual[1].badgeCount).toBe(0);
      expect(actual[3].badgeCount).toBe(1);
      expect(badgeCountQueryBuilder.andWhere).not.toHaveBeenCalledWith(
        'b.is_published = :isPublished',
        { isPublished: true });
    });

    it('restricts badge counts to published badges for an enrolled student', async () => {
      groupAuthorizationService.isLecturerOwner.mockResolvedValue(false);
      const actual = await service.getTiersForGroup(mockRequest, GROUP_ID);
      expect(userRolesService.findAccountIdForRoleInOrganization).toHaveBeenCalledWith(
        1,
        ORGANIZATION_ID,
        STUDENT_ROLE_NAME);
      expect(badgeCountQueryBuilder.andWhere).toHaveBeenCalledWith(
        'b.is_published = :isPublished',
        { isPublished: true });
      expect(actual).toHaveLength(4);
    });
  });

  describe('createTier', () => {
    it('rejects unauthenticated callers with 401 Unauthorized', async () => {
      sessionService.resolveSubjectFromRequest.mockResolvedValue(null);
      await expect(service.createTier(mockRequest, GROUP_ID, { name: 'Lśniąca', color: '#ffd700' })).rejects.toThrow(
        UnauthorizedException);
    });

    it('rejects non-owners with 403 Forbidden', async () => {
      groupAuthorizationService.isLecturerOwner.mockResolvedValue(false);
      await expect(service.createTier(mockRequest, GROUP_ID, { name: 'Lśniąca', color: '#ffd700' })).rejects.toThrow(
        ForbiddenException);
    });

    it('creates a custom tier with auto-incremented displayOrder and null defaultKey', async () => {
      const inputDto = { name: 'Lśniąca', color: '#ffd700' };
      const actual = await service.createTier(mockRequest, GROUP_ID, inputDto);
      expect(badgeTierRepository.create).toHaveBeenCalledWith({
        groupId: GROUP_ID,
        name: 'Lśniąca',
        color: '#ffd700',
        displayOrder: 4,
        defaultKey: null,
      });
      expect(actual).toMatchObject({ name: 'Lśniąca', color: '#ffd700', displayOrder: 4, defaultKey: null });
    });

    it('rejects duplicate tier names case-insensitively with 409 Conflict', async () => {
      await expect(service.createTier(mockRequest, GROUP_ID, { name: 'zwykła', color: '#ffffff' })).rejects.toThrow(
        ConflictException);
      expect(badgeTierRepository.save).not.toHaveBeenCalled();
    });

    it('maps database unique violations (23505) to 409 Conflict', async () => {
      badgeTierRepository.save.mockRejectedValueOnce({ driverError: { code: '23505' } });
      await expect(service.createTier(mockRequest, GROUP_ID, { name: 'Legendarna', color: '#ff0000' })).rejects.toThrow(
        ConflictException);
    });

    it('rejects creating a tier once the per-group limit is reached', async () => {
      const maxedOut = Array.from({ length: BADGE_TIERS_MAX_PER_GROUP }, (_, idx) => buildTier({
        id: idx + 1,
        name: `Tier ${idx + 1}`,
        displayOrder: idx,
      }));
      badgeTierRepository.find.mockResolvedValueOnce(maxedOut);
      await expect(service.createTier(mockRequest, GROUP_ID, { name: 'OverLimit', color: '#112233' })).rejects.toThrow(
        BadRequestException);
    });
  });

  describe('updateTier', () => {
    it('throws 404 NotFound when the tier does not belong to the group', async () => {
      badgeTierRepository.findOne.mockResolvedValue(null);
      await expect(service.updateTier(mockRequest, GROUP_ID, 999, { name: 'Nowa' })).rejects.toThrow(NotFoundException);
    });

    it('edits a default-seeded tier name, color, and displayOrder freely', async () => {
      const existingDefault = buildTier({ id: 1, name: 'Zwykła', color: '#00eeff', displayOrder: 0, defaultKey: 'common' });
      badgeTierRepository.findOne.mockResolvedValue(existingDefault);
      const actual = await service.updateTier(mockRequest, GROUP_ID, 1, {
        name: 'Pospolita',
        color: '#22c55e',
        displayOrder: 2,
      });
      expect(actual).toMatchObject({ id: 1, name: 'Pospolita', color: '#22c55e', displayOrder: 2 });
    });

    it('allows changing only the casing of the same tier name', async () => {
      const existing = buildTier({ id: 1, name: 'Zwykła' });
      badgeTierRepository.findOne.mockResolvedValue(existing);
      const actual = await service.updateTier(mockRequest, GROUP_ID, 1, { name: 'ZWYKŁA' });
      expect(actual.name).toBe('ZWYKŁA');
      expect(badgeTierRepository.find).not.toHaveBeenCalled();
    });

    it('rejects renaming to an existing tier name in the same group with 409 Conflict', async () => {
      badgeTierRepository.findOne.mockResolvedValue(buildTier({ id: 1, name: 'Zwykła' }));
      await expect(service.updateTier(mockRequest, GROUP_ID, 1, { name: 'EPICKA' })).rejects.toThrow(ConflictException);
    });
  });

  describe('reorderTiers', () => {
    it('rejects duplicate tier ids in the reorder payload with 400 BadRequest', async () => {
      await expect(service.reorderTiers(mockRequest, GROUP_ID, {
        items: [
          { id: 1, displayOrder: 0 },
          { id: 1, displayOrder: 1 },
        ],
      })).rejects.toThrow(BadRequestException);
      expect(dataSource.transaction).not.toHaveBeenCalled();
    });

    it('throws 404 NotFound when any tier id does not belong to the group', async () => {
      await expect(service.reorderTiers(mockRequest, GROUP_ID, {
        items: [{ id: 999, displayOrder: 0 }],
      })).rejects.toThrow(NotFoundException);
    });

    it('updates displayOrder for all requested tiers atomically in a transaction', async () => {
      const actual = await service.reorderTiers(mockRequest, GROUP_ID, {
        items: [
          { id: 4, displayOrder: 0 },
          { id: 1, displayOrder: 3 },
        ],
      });
      expect(txTierRepo.save).toHaveBeenCalledWith([
        expect.objectContaining({ id: 4, displayOrder: 0 }),
        expect.objectContaining({ id: 1, displayOrder: 3 }),
      ]);
      expect(actual).toHaveLength(4);
    });
  });

  describe('deleteTier', () => {
    it('throws 400 BadRequest when replacementTierId equals the deleted tier id', async () => {
      await expect(service.deleteTier(mockRequest, GROUP_ID, 1, { replacementTierId: 1 })).rejects.toThrow(
        BadRequestException);
      expect(dataSource.transaction).not.toHaveBeenCalled();
    });

    it('throws 404 NotFound when the target tier is not in the group', async () => {
      await expect(service.deleteTier(mockRequest, GROUP_ID, 999)).rejects.toThrow(NotFoundException);
    });

    it('prevents deleting the last remaining badge tier in the group with 409 Conflict', async () => {
      txTierQueryBuilder.getMany.mockResolvedValue([buildTier({ id: 1 })]);
      await expect(service.deleteTier(mockRequest, GROUP_ID, 1)).rejects.toThrow(ConflictException);
      expect(txManager.remove).not.toHaveBeenCalled();
    });

    it('deletes an unused tier cleanly without requiring replacementTierId', async () => {
      txBadgeRepo.count.mockResolvedValue(0);
      const actual = await service.deleteTier(mockRequest, GROUP_ID, 2);
      expect(txManager.remove).toHaveBeenCalledWith(BadgeTierEntity, expect.objectContaining({ id: 2 }));
      expect(actual).toEqual({ deleted: true, id: 2, reassignedBadgesCount: 0 });
    });

    it('rejects deleting an in-use tier when replacementTierId is omitted', async () => {
      txBadgeRepo.count.mockResolvedValue(3);
      await expect(service.deleteTier(mockRequest, GROUP_ID, 2)).rejects.toThrow(ConflictException);
      expect(txManager.remove).not.toHaveBeenCalled();
    });

    it('throws 404 NotFound when replacementTierId belongs to a different group', async () => {
      await expect(service.deleteTier(mockRequest, GROUP_ID, 2, { replacementTierId: 999 })).rejects.toThrow(
        NotFoundException);
      expect(txManager.remove).not.toHaveBeenCalled();
    });

    it('atomically reassigns badges to replacementTierId and deletes the tier', async () => {
      txBadgeRepo.count.mockResolvedValue(4);
      const actual = await service.deleteTier(mockRequest, GROUP_ID, 2, { replacementTierId: 4 });
      expect(txBadgeRepo.update).toHaveBeenCalledWith(
        { groupId: GROUP_ID, tierId: 2 },
        { tierId: 4, rarity: BadgeRarity.EPIC });
      expect(txManager.remove).toHaveBeenCalledWith(BadgeTierEntity, expect.objectContaining({ id: 2 }));
      expect(actual).toEqual({ deleted: true, id: 2, reassignedBadgesCount: 4 });
    });
  });

  describe('resolveTierForBadge', () => {
    it('resolves an explicit tierId belonging to the group', async () => {
      const customTier = buildTier({ id: 25, name: 'Lśniąca', color: '#ffd700', defaultKey: null });
      badgeTierRepository.findOne.mockResolvedValue(customTier);
      const actual = await service.resolveTierForBadge(GROUP_ID, { tierId: 25 });
      expect(actual).toEqual({ tier: customTier, rarity: BadgeRarity.COMMON });
    });

    it('throws 400 BadRequest when tierId does not belong to the group', async () => {
      badgeTierRepository.findOne.mockResolvedValue(null);
      await expect(service.resolveTierForBadge(GROUP_ID, { tierId: 999 })).rejects.toThrow(BadRequestException);
    });

    it('maps legacy rarity to the matching default tier when tierId is omitted', async () => {
      const actual = await service.resolveTierForBadge(GROUP_ID, { rarity: BadgeRarity.RARE });
      expect(actual.tier?.id).toBe(3);
      expect(actual.rarity).toBe(BadgeRarity.RARE);
    });

    it('falls back to the first available tier when the requested default rarity tier was deleted', async () => {
      const remaining = [buildTier({ id: 10, name: 'Własna', defaultKey: null })];
      badgeTierRepository.find.mockResolvedValueOnce(remaining);
      const actual = await service.resolveTierForBadge(GROUP_ID, { rarity: BadgeRarity.EPIC });
      expect(actual.tier?.id).toBe(10);
      expect(actual.rarity).toBe(BadgeRarity.EPIC);
    });
  });
});
