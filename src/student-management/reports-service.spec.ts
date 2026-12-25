import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import type { Request } from 'express';

import { DataSource } from 'typeorm';
import { GROUP_RESPONSE_GROUP_ID_OFFSET } from '../constants/group-api-constants';
import { GROUP_AUTHORIZATION_MISSING_GROUP_MESSAGE } from '../constants/group-report-constants';
import { EnrollmentEntity } from '../database/entities/enrollment.entity';
import { GroupEntity } from '../database/entities/group.entity';
import { StageEntity } from '../database/entities/stage.entity';
import { GroupAuthorizationService } from '../groups/group-authorization.service';
import { GroupGamificationReportService } from './group-gamification-report.service';
import { ReportsService } from './reports-service';

describe('ReportsService', () => {
  let service: ReportsService;
  let authorize: jest.Mock;
  let dataSourceQueryMock: jest.Mock;
  let groupRepository: { findOne: jest.Mock };
  let stageRepository: { findOne: jest.Mock };
  let enrollmentRepository: { exist: jest.Mock };

  const mockRequest = {} as Request;

  beforeEach(async () => {
    dataSourceQueryMock = jest.fn();
    authorize = jest.fn().mockRejectedValue(new ForbiddenException('Not authorized'));
    groupRepository = { findOne: jest.fn().mockResolvedValue({ id: 1, name: 'Quest Group' }) };
    stageRepository = { findOne: jest.fn() };
    enrollmentRepository = { exist: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ReportsService,
        { provide: GroupAuthorizationService, useValue: { assertLecturerOwnsGroupFromRequest: authorize } },
        {
          provide: GroupGamificationReportService,
          useValue: { loadGamificationReportModel: jest.fn().mockResolvedValue({ students: [] }) },
        },
        {
          provide: DataSource,
          useValue: { query: dataSourceQueryMock },
        },
        { provide: getRepositoryToken(GroupEntity), useValue: groupRepository },
        { provide: getRepositoryToken(StageEntity), useValue: stageRepository },
        { provide: getRepositoryToken(EnrollmentEntity), useValue: enrollmentRepository },
      ],
    }).compile();

    service = module.get<ReportsService>(ReportsService);
  });

  describe('Authorization checks', () => {
    it('should throw ForbiddenException when group authorization rejects the caller', async () => {
      authorize.mockRejectedValue(new ForbiddenException('Not authorized'));
      await expect(service.generateGroupReport(mockRequest, 1)).rejects.toThrow(ForbiddenException);
    });

    it('should throw ForbiddenException if lecturer is not group owner', async () => {
      authorize.mockRejectedValue(new ForbiddenException('Not authorized to manage this group'));
      await expect(service.generateGroupReport(mockRequest, 1)).rejects.toThrow(
        'Not authorized to manage this group',
      );
    });

    it('returns 404 when the group row is missing', async () => {
      authorize.mockRejectedValue(new ForbiddenException(GROUP_AUTHORIZATION_MISSING_GROUP_MESSAGE));
      await expect(service.generateGroupReport(mockRequest, 1)).rejects.toBeInstanceOf(NotFoundException);
    });

    it('allows an administrator or super when group authorization succeeds', async () => {
      authorize.mockResolvedValue(99);
      stageRepository.findOne.mockResolvedValue({ id: 2, name: 'Stage 2', groupId: 1 });
      enrollmentRepository.exist.mockResolvedValue(true);
      dataSourceQueryMock.mockImplementation(async (sql: string) => {
        if (sql.includes('gamification.enrollments')) {
          return [{ accountId: 101, name: 'Jan', surname: 'Kowalski', nickname: '' }];
        }
        if (sql.includes('education.activities')) {
          return [{ stageId: 2, stageName: 'Stage 2', activityId: 30, activityName: 'Act 3' }];
        }
        return [];
      });
      await service.generateGroupReport(mockRequest, 1);
      await service.generateStageReport(mockRequest, 1, 2);
      await service.generateStudentReport(mockRequest, 1, 101);
      expect(authorize).toHaveBeenCalledTimes(3);
      expect(authorize).toHaveBeenCalledWith(mockRequest, 1);
    });
  });

  describe('generateGroupReport', () => {
    beforeEach(() => {
      authorize.mockResolvedValue(10);
    });

    it('should build CSV with matrix of all students and activities', async () => {
      dataSourceQueryMock.mockImplementation(async (sql) => {
        if (sql.includes('gamification.enrollments')) {
          return [
            { accountId: 101, name: 'Jan', surname: 'Kowalski', nickname: 'jkowal' },
            { accountId: 102, name: 'Anna', surname: 'Nowak', nickname: '' },
          ];
        }
        if (sql.includes('education.activities')) {
          return [
            { stageId: 1, stageName: 'Stage 1', activityId: 10, activityName: 'Act 1' },
            { stageId: 1, stageName: 'Stage 1', activityId: 20, activityName: 'Act 2' },
          ];
        }
        if (sql.includes('analytics.activity_backlog')) {
          return [
            { account_id: 101, activity_id: 10 },
            { account_id: 102, activity_id: 20 },
          ];
        }
        return [];
      });

      const csv = await service.generateGroupReport(mockRequest, 1);
      
      expect(csv).toContain('First name;Last name;Nickname;Stage 1 > Act 1;Stage 1 > Act 2');
      expect(csv).toContain('Jan;Kowalski;jkowal;1;0');
      expect(csv).toContain('Anna;Nowak;;0;1');
    });

    it('returns a model and a header-only CSV when the group has no students or activities', async () => {
      dataSourceQueryMock.mockResolvedValue([]);
      const model = await service.loadGroupReport(mockRequest, 1);
      expect(model.schemaVersion).toBe(1);
      expect(model.students).toEqual([]);
      expect(model.activities).toEqual([]);
      expect(model.group).toEqual({ id: 1 + GROUP_RESPONSE_GROUP_ID_OFFSET, name: 'Quest Group' });
      expect(model.scope).toEqual({ type: 'completions' });
      const csv = await service.generateGroupReport(mockRequest, 1);
      expect(csv).toBe('\uFEFFFirst name;Last name;Nickname\r\n');
    });

    it('counts zero completions for a student with no backlog rows', async () => {
      dataSourceQueryMock.mockImplementation(async (sql: string) => {
        if (sql.includes('gamification.enrollments')) {
          return [{ accountId: 101, name: 'Jan', surname: 'Kowalski', nickname: '' }];
        }
        if (sql.includes('education.activities')) {
          return [{ stageId: 1, stageName: 'Stage 1', activityId: 10, activityName: 'Act 1' }];
        }
        return [];
      });
      const model = await service.loadGroupReport(mockRequest, 1);
      expect(model.students[0]).toMatchObject({
        completed: 0,
        total: 1,
        activities: [{ activityId: 10, status: 'not_completed' }],
      });
      const csv = await service.generateGroupReport(mockRequest, 1);
      expect(csv).toContain('Jan;Kowalski;;0');
    });
  });

  describe('generateStageReport', () => {
    beforeEach(() => {
      authorize.mockResolvedValue(10);
      stageRepository.findOne.mockResolvedValue({ id: 2, name: 'Stage 2', groupId: 1 });
    });

    it('should throw NotFoundException if stage is not in group', async () => {
      stageRepository.findOne.mockResolvedValue(null);
      await expect(service.generateStageReport(mockRequest, 1, 99)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should build CSV restricted to one stage', async () => {
      dataSourceQueryMock.mockImplementation(async (sql) => {
        if (sql.includes('gamification.enrollments')) {
          return [{ accountId: 101, name: 'Jan', surname: 'Kowalski', nickname: '' }];
        }
        if (sql.includes('education.activities')) {
          return [{ stageId: 2, stageName: 'Stage 2', activityId: 30, activityName: 'Act 3' }];
        }
        if (sql.includes('analytics.activity_backlog')) {
          return [{ account_id: 101, activity_id: 30 }];
        }
        return [];
      });

      const csv = await service.generateStageReport(mockRequest, 1, 2);
      
      expect(csv).toContain('First name;Last name;Nickname;Stage 2 > Act 3');
      expect(csv).toContain('Jan;Kowalski;;1');
    });
  });

  describe('generateStudentReport', () => {
    beforeEach(() => {
      authorize.mockResolvedValue(10);
      enrollmentRepository.exist.mockResolvedValue(true);
    });

    it('should throw NotFoundException if student is not enrolled', async () => {
      enrollmentRepository.exist.mockResolvedValue(false);
      await expect(service.generateStudentReport(mockRequest, 1, 99)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should throw NotFoundException if query returns 0 students', async () => {
      dataSourceQueryMock.mockResolvedValue([]);
      await expect(service.generateStudentReport(mockRequest, 1, 99)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should build flat CSV for single student', async () => {
      dataSourceQueryMock.mockImplementation(async (sql) => {
        if (sql.includes('gamification.enrollments')) {
          return [{ accountId: 101, name: 'Jan', surname: 'Kowalski', nickname: '' }];
        }
        if (sql.includes('education.activities')) {
          return [
            { stageId: 1, stageName: 'Stage 1', activityId: 10, activityName: 'Act 1' },
            { stageId: 2, stageName: 'Stage 2', activityId: 20, activityName: 'Act 2' },
          ];
        }
        if (sql.includes('analytics.activity_backlog')) {
          return [{ account_id: 101, activity_id: 10 }];
        }
        return [];
      });

      const csv = await service.generateStudentReport(mockRequest, 1, 101);
      
      expect(csv).toContain('Rank;none');
      expect(csv).toContain('Balance;0');
      expect(csv).toContain('Activities;1/2 (50%)');
      expect(csv).toContain('First name;Last name;Nickname;Stage;Activity;Completed');
      expect(csv).toContain('Jan;Kowalski;;Stage 1;Act 1;1');
      expect(csv).toContain('Jan;Kowalski;;Stage 2;Act 2;0');
    });
  });
});
