import type { Request } from 'express';
import type { DataSource, Repository } from 'typeorm';

import type { GroupAccessPolicy } from '../auth/access/group-access-policy.service';
import type { SessionService } from '../auth/session/session.service';
import type { BacklogService } from '../backlog/backlog-service';
import type { GroupEntity } from '../database/entities/group.entity';
import type { RankEntity } from '../database/entities/rank.entity';
import type { GroupAuthorizationService } from '../groups/group-authorization.service';
import type { UserRolesService } from '../user-roles/user-roles-service';
import type { CreateRankDto } from './dto/create-rank.dto';
import type { UpdateRankDto } from './dto/update-rank.dto';
import { RanksService } from './ranks-service';

describe('RanksService optional descriptions', () => {
  const mockReq = {} as Request;
  let rankRepository: {
    create: jest.Mock;
    save: jest.Mock;
    findOne: jest.Mock;
    find: jest.Mock;
  };
  let groupRepository: { exist: jest.Mock };
  let backlogService: { notifyEnrolledStudents: jest.Mock };
  let dataSource: { query: jest.Mock };
  let groupAuthorizationService: { assertLecturerOwnsGroupFromRequest: jest.Mock };
  let service: RanksService;

  beforeEach(() => {
    rankRepository = {
      create: jest.fn((data: Partial<RankEntity>) => ({ id: 11, ...data })),
      save: jest.fn(async (entity: RankEntity) => entity),
      findOne: jest.fn(),
      find: jest.fn().mockResolvedValue([]),
    };
    groupRepository = { exist: jest.fn().mockResolvedValue(true) };
    backlogService = { notifyEnrolledStudents: jest.fn().mockResolvedValue(undefined) };
    dataSource = { query: jest.fn().mockResolvedValue([]) };
    groupAuthorizationService = {
      assertLecturerOwnsGroupFromRequest: jest.fn().mockResolvedValue(1),
    };
    service = new RanksService(
      {} as SessionService,
      {} as UserRolesService,
      rankRepository as unknown as Repository<RankEntity>,
      groupRepository as unknown as Repository<GroupEntity>,
      backlogService as unknown as BacklogService,
      dataSource as unknown as DataSource,
      groupAuthorizationService as unknown as GroupAuthorizationService,
      {} as GroupAccessPolicy,
    );
  });

  it('creates a rank without storyDescription and educationalDescription', async () => {
    const dto: CreateRankDto = { name: 'Nowicjusz', icon: '⭐', requiredPoints: 0 };
    const result = await service.createRank(mockReq, 5, dto);
    expect(rankRepository.create).toHaveBeenCalledWith(expect.objectContaining({
      groupId: 5,
      name: 'Nowicjusz',
      storyDescription: null,
      educationalDescription: null,
    }));
    expect(result.storyDescription).toBeNull();
    expect(result.educationalDescription).toBeNull();
  });

  it('creates and updates a rank with educationalDescription', async () => {
    const createDto: CreateRankDto = {
      name: 'Adept',
      icon: '🛡️',
      requiredPoints: 100,
      storyDescription: 'Fabuła rangi',
      educationalDescription: 'Opanowane podstawy przedmiotu',
    };
    const created = await service.createRank(mockReq, 5, createDto);
    expect(created.storyDescription).toBe('Fabuła rangi');
    expect(created.educationalDescription).toBe('Opanowane podstawy przedmiotu');

    rankRepository.findOne.mockResolvedValue({ ...created });
    const updateDto: UpdateRankDto = {
      educationalDescription: 'Zaktualizowany opis dydaktyczny',
    };
    const updated = await service.updateRank(mockReq, 5, created.id, updateDto);
    expect(updated.educationalDescription).toBe('Zaktualizowany opis dydaktyczny');
    expect(updated.storyDescription).toBe('Fabuła rangi');
  });

  it('allows clearing educationalDescription on rank update', async () => {
    rankRepository.findOne.mockResolvedValue({
      id: 11,
      groupId: 5,
      name: 'Adept',
      icon: '🛡️',
      requiredPoints: 100,
      storyDescription: 'Fabuła',
      educationalDescription: 'Stary opis',
    });
    const updated = await service.updateRank(mockReq, 5, 11, { educationalDescription: '' });
    expect(updated.educationalDescription).toBe('');
  });
});
