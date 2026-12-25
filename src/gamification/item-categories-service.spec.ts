import { ForbiddenException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';

import { mockGroupAccessPolicy } from '../auth/access/group-access-policy.test-utils';
import { GroupAccessPolicy } from '../auth/access/group-access-policy.service';
import { SessionService } from '../auth/session/session.service';
import { GroupAuthorizationService } from '../groups/group-authorization.service';
import { EnrollmentEntity } from '../database/entities/enrollment.entity';
import { GroupEntity } from '../database/entities/group.entity';
import { ItemCategoryEntity } from '../database/entities/item-category.entity';
import { UserRolesService } from '../user-roles/user-roles-service';
import { ItemCategoriesService } from './item-categories-service';

describe('ItemCategoriesService', () => {
  let service: ItemCategoriesService;
  let sessionService: { resolveSubjectFromRequest: jest.Mock };
  let userRolesService: {
    userHasRole: jest.Mock;
    userHasRoleInOrganization?: jest.Mock;
    findAccountIdForRole: jest.Mock;
  };
  let groupRepository: { findOne: jest.Mock; exist: jest.Mock };
  let itemCategoryRepository: {
    create: jest.Mock;
    save: jest.Mock;
    findOne: jest.Mock;
    find: jest.Mock;
  };
  let enrollmentRepository: { exist: jest.Mock };
  let groupAuthorizationService: { assertLecturerOwnsGroupFromRequest: jest.Mock };
  let groupAccessPolicy: ReturnType<typeof mockGroupAccessPolicy>;

  const mockRequest = {} as import('express').Request;

  beforeEach(async () => {
    sessionService = {
      resolveSubjectFromRequest: jest.fn().mockResolvedValue({ userId: 1 }),
    };
    userRolesService = {
      userHasRole: jest.fn().mockImplementation((_userId: number, role: string) => {
        if (role === 'lecturer') {
          return Promise.resolve(true);
        }
        return Promise.resolve(false);
      }),
      userHasRoleInOrganization: jest.fn().mockResolvedValue(false),
      findAccountIdForRole: jest.fn().mockImplementation((_userId: number, role: string) => {
        if (role === 'lecturer') {
          return Promise.resolve(10);
        }
        return Promise.resolve(null);
      }),
    };
    groupRepository = {
      findOne: jest.fn().mockResolvedValue({ id: 1, teacherAccountId: 99 }),
      exist: jest.fn().mockResolvedValue(true),
    };
    itemCategoryRepository = {
      create: jest.fn((payload) => payload),
      save: jest.fn(async (payload) => ({ id: 5, ...payload })),
      findOne: jest.fn(),
      find: jest.fn().mockResolvedValue([]),
    };
    enrollmentRepository = {
      exist: jest.fn().mockResolvedValue(false),
    };
    groupAuthorizationService = {
      assertLecturerOwnsGroupFromRequest: jest.fn().mockRejectedValue(new ForbiddenException('Not authorized')),
    };
    groupAccessPolicy = mockGroupAccessPolicy({
      assertCanReadGroup: jest.fn().mockRejectedValue(new ForbiddenException('Not authorized')),
    });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ItemCategoriesService,
        { provide: SessionService, useValue: sessionService },
        { provide: UserRolesService, useValue: userRolesService },
        { provide: getRepositoryToken(ItemCategoryEntity), useValue: itemCategoryRepository },
        { provide: getRepositoryToken(GroupEntity), useValue: groupRepository },
        { provide: getRepositoryToken(EnrollmentEntity), useValue: enrollmentRepository },
        { provide: GroupAuthorizationService, useValue: groupAuthorizationService },
        { provide: GroupAccessPolicy, useValue: groupAccessPolicy },
      ],
    }).compile();

    service = module.get(ItemCategoriesService);
  });

  it('createCategory rejects lecturer who does not own the group', async () => {
    await expect(
      service.createCategory(mockRequest, 1, { name: 'Boosts' }),
    ).rejects.toThrow(ForbiddenException);
    expect(itemCategoryRepository.save).not.toHaveBeenCalled();
  });

  it('createCategory persists when lecturer owns the group', async () => {
    groupAuthorizationService.assertLecturerOwnsGroupFromRequest.mockResolvedValue(10);
    groupRepository.findOne.mockResolvedValue({ id: 1, teacherAccountId: 10 });

    const actualCategory = await service.createCategory(mockRequest, 1, { name: ' Boosts ' });

    expect(itemCategoryRepository.create).toHaveBeenCalledWith({
      groupId: 1,
      name: 'Boosts',
      description: null,
      displayOrder: null,
      color: null,
    });
    expect(actualCategory.id).toBe(5);
  });

  it('getCategoriesForGroup allows enrolled students', async () => {
    groupAccessPolicy.assertCanReadGroup.mockResolvedValue(undefined);

    await service.getCategoriesForGroup(mockRequest, 1);

    expect(groupAccessPolicy.assertCanReadGroup).toHaveBeenCalled();
    expect(itemCategoryRepository.find).toHaveBeenCalled();
  });

  it('getCategoriesForGroup rejects users who are not owner or enrolled', async () => {
    userRolesService.findAccountIdForRole.mockResolvedValue(null);

    await expect(service.getCategoriesForGroup(mockRequest, 1)).rejects.toThrow(ForbiddenException);
  });
});
