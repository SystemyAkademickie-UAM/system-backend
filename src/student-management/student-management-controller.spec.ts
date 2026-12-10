import { Test, TestingModule } from '@nestjs/testing';
import type { Request, Response } from 'express';

import { GroupGamificationReportService } from './group-gamification-report.service';
import { GroupReportFormat, ShopReportDetailFlag } from './group-report-format';
import { ReportsService } from './reports-service';
import { ShopStudentService } from '../gamification/shop-student-service';
import { StudentBadgesService } from './student-badges-service';
import { StudentManagementController } from './student-management-controller';
import { StudentManagementService } from './student-management-service';
import { StudentProgressService } from './student-progress-service';

describe('StudentManagementController gamification reports', () => {
  let controller: StudentManagementController;
  let reports: { getGroupGamificationReport: jest.Mock; renderGamificationCsv: jest.Mock; getGroupShopReport: jest.Mock; renderShopCsv: jest.Mock };
  const request = {} as Request;

  beforeEach(async () => {
    reports = {
      getGroupGamificationReport: jest.fn().mockResolvedValue({ students: [] }),
      renderGamificationCsv: jest.fn().mockReturnValue('csv'),
      getGroupShopReport: jest.fn().mockResolvedValue({ items: [] }),
      renderShopCsv: jest.fn().mockReturnValue('shop-csv'),
    };
    const module: TestingModule = await Test.createTestingModule({
      controllers: [StudentManagementController],
      providers: [
        { provide: StudentManagementService, useValue: {} },
        { provide: StudentBadgesService, useValue: {} },
        { provide: StudentProgressService, useValue: {} },
        { provide: ReportsService, useValue: {} },
        { provide: GroupGamificationReportService, useValue: reports },
        { provide: ShopStudentService, useValue: {} },
      ],
    }).compile();
    controller = module.get(StudentManagementController);
  });

  it('returns JSON by default and sets CSV headers for format=csv', async () => {
    const response = { setHeader: jest.fn() } as unknown as Response;
    const json = await controller.getGamificationReport(100007, undefined, request, response);
    expect(json).toEqual({ students: [] });
    expect(reports.getGroupGamificationReport).toHaveBeenCalledWith(request, 7);
    expect(response.setHeader).not.toHaveBeenCalled();
    const csv = await controller.getGamificationReport(100007, GroupReportFormat.Csv, request, response);
    expect(csv).toBe('csv');
    expect(response.setHeader).toHaveBeenCalledWith('Content-Type', 'text/csv; charset=utf-8');
    expect(response.setHeader).toHaveBeenCalledWith(
      'Content-Disposition',
      'attachment; filename="report-gamification-100007.csv"',
    );
  });

  it('passes detail=1 through to the shop report', async () => {
    const response = { setHeader: jest.fn() } as unknown as Response;
    await controller.getShopReport(100007, GroupReportFormat.Json, ShopReportDetailFlag.On, request, response);
    expect(reports.getGroupShopReport).toHaveBeenCalledWith(request, 7, true);
  });
});
