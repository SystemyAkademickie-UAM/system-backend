import { ForbiddenException } from '@nestjs/common';
import type { Request } from 'express';

import { AdminAccessService } from '../admin-access.service';
import { StatisticsController } from './statistics.controller';
import { StatisticsActivityService } from './statistics-activity.service';
import { StatisticsOrganizationsService } from './statistics-organizations.service';
import { StatisticsOverviewService } from './statistics-overview.service';
import { StatisticsPerformanceService } from './statistics-performance.service';
import { StatisticsRequirementsService } from './statistics-requirements.service';
import { StatisticsSystemService } from './statistics-system.service';
import { StatisticsTeachersService } from './statistics-teachers.service';

describe('StatisticsController', () => {
  const req = {} as Request;
  const requirements = { getRequirements: jest.fn().mockResolvedValue({ ok: true }) };
  const overview = { getOverview: jest.fn().mockResolvedValue({ ok: true }) };
  const activity = { getActivity: jest.fn().mockResolvedValue({ ok: true }) };
  const performance = { getPerformance: jest.fn().mockResolvedValue({ ok: true }) };
  const teachers = { getTeachers: jest.fn().mockResolvedValue({ ok: true }) };
  const organizations = { getOrganizations: jest.fn().mockResolvedValue({ ok: true }) };
  const system = { getSystem: jest.fn().mockResolvedValue({ ok: true }) };
  const access = { assertSelectedSuperAdmin: jest.fn() };
  const controller = new StatisticsController(
    access as unknown as AdminAccessService,
    requirements as unknown as StatisticsRequirementsService,
    overview as unknown as StatisticsOverviewService,
    activity as unknown as StatisticsActivityService,
    performance as unknown as StatisticsPerformanceService,
    teachers as unknown as StatisticsTeachersService,
    organizations as unknown as StatisticsOrganizationsService,
    system as unknown as StatisticsSystemService,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    access.assertSelectedSuperAdmin.mockResolvedValue(undefined);
    requirements.getRequirements.mockResolvedValue({ ok: true });
    overview.getOverview.mockResolvedValue({ ok: true });
    activity.getActivity.mockResolvedValue({ ok: true });
    performance.getPerformance.mockResolvedValue({ ok: true });
    teachers.getTeachers.mockResolvedValue({ ok: true });
    organizations.getOrganizations.mockResolvedValue({ ok: true });
    system.getSystem.mockResolvedValue({ ok: true });
  });

  it('delegates after the super-role check', async () => {
    const actual = await controller.getRequirements(req, {});

    expect(access.assertSelectedSuperAdmin).toHaveBeenCalledWith(req);
    expect(requirements.getRequirements).toHaveBeenCalledWith({}, req);
    expect(actual).toEqual({ ok: true });
  });

  it('checks the selected super role on every statistics route', async () => {
    await controller.getOverview(req, {});
    await controller.getActivity(req, {});
    await controller.getPerformance(req, {});
    await controller.getTeachers(req, {});
    await controller.getOrganizations(req, {});
    await controller.getSystem(req, {});

    expect(access.assertSelectedSuperAdmin).toHaveBeenCalledTimes(6);
    expect(overview.getOverview).toHaveBeenCalledWith({});
    expect(activity.getActivity).toHaveBeenCalledWith({});
    expect(performance.getPerformance).toHaveBeenCalledWith({});
    expect(teachers.getTeachers).toHaveBeenCalledWith({});
    expect(organizations.getOrganizations).toHaveBeenCalledWith({});
    expect(system.getSystem).toHaveBeenCalledWith(req);
  });

  it('propagates a forbidden response and does not read statistics', async () => {
    access.assertSelectedSuperAdmin.mockRejectedValue(new ForbiddenException('Not authorized'));

    await expect(controller.getRequirements(req, {})).rejects.toBeInstanceOf(ForbiddenException);
    expect(requirements.getRequirements).not.toHaveBeenCalled();
  });
});
