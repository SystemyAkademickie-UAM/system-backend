import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import type { Request } from 'express';

import { mockGroupAccessPolicy } from '../auth/access/group-access-policy.test-utils';
import { GroupAccessPolicy } from '../auth/access/group-access-policy.service';
import { SessionService, type SessionSubject } from '../auth/session/session.service';
import { GROUP_RESPONSE_GROUP_ID_OFFSET } from '../constants/group-api-constants';
import {
  ADMINISTRATOR_ROLE_NAME,
  LECTURER_ROLE_NAME,
  STUDENT_ROLE_NAME,
  SUPER_ROLE_NAME,
} from '../constants/role-name-constants';
import { EnrollmentEntity } from '../database/entities/enrollment.entity';
import { GroupEntity } from '../database/entities/group.entity';
import { HiddenGroupEntity } from '../database/entities/hidden-group.entity';
import { HiddenGroupsService } from './hidden-groups.service';

const INTERNAL_GROUP_ID = 7;
const PUBLIC_GROUP_ID = GROUP_RESPONSE_GROUP_ID_OFFSET + INTERNAL_GROUP_ID;
const LECTURER_ACCOUNT_ID = 10;
const STUDENT_ACCOUNT_ID = 20;

function mockSubject(overrides: Partial<SessionSubject> = {}): SessionSubject {
  return {
    userId: 1,
    sessionId: 1,
    activeRole: STUDENT_ROLE_NAME,
    organizationId: 2,
    ...overrides,
  };
}

describe('HiddenGroupsService', () => {
  let service: HiddenGroupsService;
  let sessionService: { resolveSubjectFromRequest: jest.Mock };
  let groupAccessPolicy: ReturnType<typeof mockGroupAccessPolicy>;
  let groupRepository: { findOne: jest.Mock };
  let enrollmentRepository: { exist: jest.Mock };
  let hiddenGroupRepository: { findOne: jest.Mock; create: jest.Mock; save: jest.Mock; delete: jest.Mock };
  const mockRequest = {} as Request;

  beforeEach(async () => {
    sessionService = { resolveSubjectFromRequest: jest.fn().mockResolvedValue(mockSubject()) };
    groupAccessPolicy = mockGroupAccessPolicy();
    groupRepository = {
      findOne: jest.fn().mockResolvedValue({ id: INTERNAL_GROUP_ID, teacherAccountId: LECTURER_ACCOUNT_ID }),
    };
    enrollmentRepository = { exist: jest.fn().mockResolvedValue(false) };
    hiddenGroupRepository = {
      findOne: jest.fn().mockResolvedValue(null),
      create: jest.fn((data: Partial<HiddenGroupEntity>) => Object.assign(new HiddenGroupEntity(), { id: 1, ...data })),
      save: jest.fn(async (entity: HiddenGroupEntity) => entity),
      delete: jest.fn().mockResolvedValue({ affected: 1 }),
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        HiddenGroupsService,
        { provide: SessionService, useValue: sessionService },
        { provide: GroupAccessPolicy, useValue: groupAccessPolicy },
        { provide: getRepositoryToken(GroupEntity), useValue: groupRepository },
        { provide: getRepositoryToken(EnrollmentEntity), useValue: enrollmentRepository },
        { provide: getRepositoryToken(HiddenGroupEntity), useValue: hiddenGroupRepository },
      ],
    }).compile();
    service = module.get<HiddenGroupsService>(HiddenGroupsService);
  });

  it('rejects unauthenticated callers with 401 Unauthorized', async () => {
    sessionService.resolveSubjectFromRequest.mockResolvedValue(null);
    await expect(service.setGroupHidden(mockRequest, PUBLIC_GROUP_ID, { hidden: true })).rejects.toThrow(
      UnauthorizedException);
    expect(groupRepository.findOne).not.toHaveBeenCalled();
  });

  it('rejects invalid group IDs with 400 BadRequest', async () => {
    await expect(service.setGroupHidden(mockRequest, 0, { hidden: true })).rejects.toThrow(BadRequestException);
    await expect(service.setGroupHidden(mockRequest, -5, { hidden: true })).rejects.toThrow(BadRequestException);
  });

  it('throws 404 NotFound when the target group does not exist', async () => {
    groupRepository.findOne.mockResolvedValue(null);
    await expect(service.setGroupHidden(mockRequest, PUBLIC_GROUP_ID, { hidden: true })).rejects.toThrow(
      NotFoundException);
  });

  it('allows the owning lecturer to hide and unhide their own group', async () => {
    sessionService.resolveSubjectFromRequest.mockResolvedValue(mockSubject({ activeRole: LECTURER_ROLE_NAME }));
    groupAccessPolicy.lecturerAccountId.mockResolvedValue(LECTURER_ACCOUNT_ID);
    const actualHide = await service.setGroupHidden(mockRequest, PUBLIC_GROUP_ID, { hidden: true });
    expect(actualHide).toEqual({ groupId: PUBLIC_GROUP_ID, isHidden: true });
    expect(hiddenGroupRepository.create).toHaveBeenCalledWith({
      accountId: LECTURER_ACCOUNT_ID,
      groupId: INTERNAL_GROUP_ID,
    });
    expect(hiddenGroupRepository.save).toHaveBeenCalledTimes(1);
    const actualUnhide = await service.setGroupHidden(mockRequest, PUBLIC_GROUP_ID, { hidden: false });
    expect(actualUnhide).toEqual({ groupId: PUBLIC_GROUP_ID, isHidden: false });
    expect(hiddenGroupRepository.delete).toHaveBeenCalledWith({
      accountId: LECTURER_ACCOUNT_ID,
      groupId: INTERNAL_GROUP_ID,
    });
  });

  it('allows an enrolled student to hide and unhide a group they belong to', async () => {
    groupAccessPolicy.studentAccountId.mockResolvedValue(STUDENT_ACCOUNT_ID);
    enrollmentRepository.exist.mockResolvedValue(true);
    const actualHide = await service.setGroupHidden(mockRequest, PUBLIC_GROUP_ID, { hidden: true });
    expect(actualHide).toEqual({ groupId: PUBLIC_GROUP_ID, isHidden: true });
    expect(hiddenGroupRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({ accountId: STUDENT_ACCOUNT_ID, groupId: INTERNAL_GROUP_ID }));
    const actualUnhide = await service.setGroupHidden(mockRequest, PUBLIC_GROUP_ID, { hidden: false });
    expect(actualUnhide).toEqual({ groupId: PUBLIC_GROUP_ID, isHidden: false });
    expect(hiddenGroupRepository.delete).toHaveBeenCalledWith({
      accountId: STUDENT_ACCOUNT_ID,
      groupId: INTERNAL_GROUP_ID,
    });
  });

  it('rejects a lecturer who does not own the group with 403 Forbidden', async () => {
    sessionService.resolveSubjectFromRequest.mockResolvedValue(mockSubject({ activeRole: LECTURER_ROLE_NAME }));
    groupAccessPolicy.lecturerAccountId.mockResolvedValue(999);
    await expect(service.setGroupHidden(mockRequest, PUBLIC_GROUP_ID, { hidden: true })).rejects.toThrow(
      ForbiddenException);
    expect(hiddenGroupRepository.save).not.toHaveBeenCalled();
  });

  it('rejects a student who is not enrolled in the group with 403 Forbidden', async () => {
    groupAccessPolicy.studentAccountId.mockResolvedValue(STUDENT_ACCOUNT_ID);
    enrollmentRepository.exist.mockResolvedValue(false);
    await expect(service.setGroupHidden(mockRequest, PUBLIC_GROUP_ID, { hidden: true })).rejects.toThrow(
      ForbiddenException);
    expect(hiddenGroupRepository.save).not.toHaveBeenCalled();
  });

  it('rejects active administrator and super roles with 403 Forbidden', async () => {
    sessionService.resolveSubjectFromRequest.mockResolvedValue(mockSubject({ activeRole: ADMINISTRATOR_ROLE_NAME }));
    await expect(service.setGroupHidden(mockRequest, PUBLIC_GROUP_ID, { hidden: true })).rejects.toThrow(
      ForbiddenException);
    sessionService.resolveSubjectFromRequest.mockResolvedValue(mockSubject({ activeRole: SUPER_ROLE_NAME }));
    await expect(service.setGroupHidden(mockRequest, PUBLIC_GROUP_ID, { hidden: true })).rejects.toThrow(
      ForbiddenException);
  });

  it('handles already-hidden groups and concurrent 23505 unique violations idempotently', async () => {
    groupAccessPolicy.studentAccountId.mockResolvedValue(STUDENT_ACCOUNT_ID);
    enrollmentRepository.exist.mockResolvedValue(true);
    hiddenGroupRepository.findOne.mockResolvedValueOnce({ id: 5, accountId: STUDENT_ACCOUNT_ID, groupId: INTERNAL_GROUP_ID });
    const actualExisting = await service.setGroupHidden(mockRequest, PUBLIC_GROUP_ID, { hidden: true });
    expect(actualExisting).toEqual({ groupId: PUBLIC_GROUP_ID, isHidden: true });
    expect(hiddenGroupRepository.save).not.toHaveBeenCalled();
    hiddenGroupRepository.findOne.mockResolvedValueOnce(null);
    hiddenGroupRepository.save.mockRejectedValueOnce({ driverError: { code: '23505' } });
    const actualConcurrent = await service.setGroupHidden(mockRequest, PUBLIC_GROUP_ID, { hidden: true });
    expect(actualConcurrent).toEqual({ groupId: PUBLIC_GROUP_ID, isHidden: true });
  });
});
