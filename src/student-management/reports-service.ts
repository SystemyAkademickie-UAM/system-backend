import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Request } from 'express';
import { DataSource, Repository } from 'typeorm';

import { GROUP_RESPONSE_GROUP_ID_OFFSET } from '../constants/group-api-constants';
import { GROUP_AUTHORIZATION_MISSING_GROUP_MESSAGE } from '../constants/group-report-constants';
import { EnrollmentEntity } from '../database/entities/enrollment.entity';
import { GroupEntity } from '../database/entities/group.entity';
import { StageEntity } from '../database/entities/stage.entity';
import { GroupAuthorizationService } from '../groups/group-authorization.service';
import { GroupGamificationReportService } from './group-gamification-report.service';
import { buildCompletionReport } from './reports/completion-report.model';
import type { CompletionSourceActivity, CompletionSourceStudent } from './reports/completion-report.model';
import { renderCompletionsCsv } from './reports/completion-report-csv';
import type { CompletionMatrixReport } from './reports/completion-report.types';
import { participantSummaryFromGamification } from './reports/participant-report-summary';
import {
  REPORT_TYPE_COMPLETIONS,
  REPORT_TYPE_PARTICIPANT,
  REPORT_TYPE_STAGE,
} from './reports/report-types';

/**
 * Loads the completions, stage, and participant reports and renders their historical CSV.
 * Authorization matches the gamification report: owner lecturer, administrator, or super.
 */
@Injectable()
export class ReportsService {
  constructor(
    private readonly groupAuthorization: GroupAuthorizationService,
    private readonly gamificationReports: GroupGamificationReportService,
    private readonly dataSource: DataSource,
    @InjectRepository(StageEntity)
    private readonly stageRepository: Repository<StageEntity>,
    @InjectRepository(EnrollmentEntity)
    private readonly enrollmentRepository: Repository<EnrollmentEntity>,
    @InjectRepository(GroupEntity)
    private readonly groupRepository: Repository<GroupEntity>) {}

  /** CSV for the entire group. Bytes match the pre-rework matrix. */
  async generateGroupReport(req: Request, groupId: number): Promise<string> {
    const model = await this.loadGroupReport(req, groupId);
    return renderCompletionsCsv(model);
  }

  /** CSV for one stage. Bytes match the pre-rework matrix. */
  async generateStageReport(req: Request, groupId: number, stageId: number): Promise<string> {
    const model = await this.loadStageReport(req, groupId, stageId);
    return renderCompletionsCsv(model);
  }

  /** CSV for one participant, including the labeled summary block. */
  async generateStudentReport(req: Request, groupId: number, accountId: number): Promise<string> {
    const model = await this.loadParticipantReport(req, groupId, accountId);
    return renderCompletionsCsv(model);
  }

  /** Group completions model (all students × all activities). */
  async loadGroupReport(req: Request, groupId: number): Promise<CompletionMatrixReport> {
    await this.authorize(req, groupId);
    const [groupName, students, stageActivities, completions] = await Promise.all([
      this.loadGroupName(groupId),
      this.fetchStudents(groupId),
      this.fetchStageActivities(groupId),
      this.fetchCompletions(groupId),
    ]);
    return buildCompletionReport({
      generatedAt: new Date().toISOString(),
      publicGroupId: this.toPublicGroupId(groupId),
      groupName,
      scope: { type: REPORT_TYPE_COMPLETIONS },
      students,
      stageActivities,
      completions,
    });
  }

  /** Stage completions model (all students × activities of one stage). */
  async loadStageReport(req: Request, groupId: number, stageId: number): Promise<CompletionMatrixReport> {
    await this.authorize(req, groupId);
    const stage = await this.requireStage(groupId, stageId);
    const [groupName, students, stageActivities, completions] = await Promise.all([
      this.loadGroupName(groupId),
      this.fetchStudents(groupId),
      this.fetchStageActivities(groupId, stageId),
      this.fetchCompletions(groupId),
    ]);
    return buildCompletionReport({
      generatedAt: new Date().toISOString(),
      publicGroupId: this.toPublicGroupId(groupId),
      groupName,
      scope: { type: REPORT_TYPE_STAGE, stage: { id: stage.id, name: stage.name } },
      students,
      stageActivities,
      completions,
    });
  }

  /** Participant model (one student × all activities). */
  async loadParticipantReport(
    req: Request,
    groupId: number,
    accountId: number,
  ): Promise<CompletionMatrixReport> {
    await this.authorize(req, groupId);
    await this.assertEnrollmentExists(groupId, accountId);
    const [groupName, student, stageActivities, completions, gamification] = await Promise.all([
      this.loadGroupName(groupId),
      this.fetchSingleStudent(groupId, accountId),
      this.fetchStageActivities(groupId),
      this.fetchCompletions(groupId, accountId),
      this.gamificationReports.loadGamificationReportModel(groupId),
    ]);
    const model = buildCompletionReport({
      generatedAt: new Date().toISOString(),
      publicGroupId: this.toPublicGroupId(groupId),
      groupName,
      scope: {
        type: REPORT_TYPE_PARTICIPANT,
        participant: {
          accountId: student.accountId,
          name: student.name,
          surname: student.surname,
          nickname: student.nickname,
        },
      },
      students: [student],
      stageActivities,
      completions,
    });
    const row = model.students[0];
    return {
      ...model,
      summary: participantSummaryFromGamification(
        gamification.students.find((entry) => entry.accountId === accountId),
        row?.completed ?? 0,
        row?.total ?? 0,
      ),
    };
  }

  private toPublicGroupId(groupId: number): number {
    return groupId + GROUP_RESPONSE_GROUP_ID_OFFSET;
  }

  private async authorize(req: Request, groupId: number): Promise<void> {
    try {
      await this.groupAuthorization.assertLecturerOwnsGroupFromRequest(req, groupId);
    } catch (err: unknown) {
      if (err instanceof ForbiddenException && err.message === GROUP_AUTHORIZATION_MISSING_GROUP_MESSAGE) {
        throw new NotFoundException(`Group ${groupId} not found`);
      }
      throw err;
    }
  }

  private async loadGroupName(groupId: number): Promise<string> {
    const group = await this.groupRepository.findOne({ where: { id: groupId } });
    if (!group) {
      throw new NotFoundException(`Group ${groupId} not found`);
    }
    return group.name;
  }

  private async fetchStudents(groupId: number): Promise<CompletionSourceStudent[]> {
    return this.dataSource.query<CompletionSourceStudent[]>(
      `SELECT
         a.id        AS "accountId",
         u.name      AS "name",
         u.surname   AS "surname",
         u.nickname  AS "nickname"
       FROM gamification.enrollments e
       JOIN auth.accounts a ON a.id = e.student_account_id
       JOIN auth.users u    ON u.id = a.user_id
       WHERE e.group_id = $1
       ORDER BY u.surname, u.name`,
      [groupId]);
  }

  private async fetchSingleStudent(groupId: number, accountId: number): Promise<CompletionSourceStudent> {
    const rows = await this.dataSource.query<CompletionSourceStudent[]>(
      `SELECT
         a.id        AS "accountId",
         u.name      AS "name",
         u.surname   AS "surname",
         u.nickname  AS "nickname"
       FROM gamification.enrollments e
       JOIN auth.accounts a ON a.id = e.student_account_id
       JOIN auth.users u    ON u.id = a.user_id
       WHERE e.group_id = $1 AND a.id = $2
       LIMIT 1`,
      [groupId, accountId]);
    if (rows.length === 0) {
      throw new NotFoundException(
        `Student with accountId ${accountId} is not enrolled in group ${groupId}`);
    }
    return rows[0];
  }

  private async fetchStageActivities(
    groupId: number,
    stageId?: number,
  ): Promise<CompletionSourceActivity[]> {
    const params: number[] = [groupId];
    let stageFilter = '';
    if (stageId !== undefined) {
      stageFilter = ' AND s.id = $2';
      params.push(stageId);
    }
    return this.dataSource.query<CompletionSourceActivity[]>(
      `SELECT
         s.id   AS "stageId",
         s.name AS "stageName",
         a.id   AS "activityId",
         a.name AS "activityName"
       FROM education.stages s
       JOIN education.activities a ON a.stage_id = s.id
       WHERE s.group_id = $1${stageFilter}
       ORDER BY s.id ASC, a.id ASC`,
      params);
  }

  private async fetchCompletions(groupId: number, accountId?: number): Promise<Set<string>> {
    const params: number[] = [groupId];
    let accountFilter = '';
    if (accountId !== undefined) {
      accountFilter = ' AND account_id = $2';
      params.push(accountId);
    }
    const rows = await this.dataSource.query<Array<{ account_id: number; activity_id: number }>>(
      `SELECT account_id, activity_id
       FROM analytics.activity_backlog
       WHERE group_id = $1${accountFilter}`,
      params);
    const set = new Set<string>();
    for (const row of rows) {
      set.add(`${row.account_id}:${row.activity_id}`);
    }
    return set;
  }

  private async requireStage(groupId: number, stageId: number): Promise<StageEntity> {
    const stage = await this.stageRepository.findOne({ where: { id: stageId, groupId } });
    if (!stage) {
      throw new NotFoundException(`Stage ${stageId} not found in group ${groupId}`);
    }
    return stage;
  }

  private async assertEnrollmentExists(groupId: number, accountId: number): Promise<void> {
    const exists = await this.enrollmentRepository.exist({
      where: { groupId, studentAccountId: accountId },
    });
    if (!exists) {
      throw new NotFoundException(
        `Student with accountId ${accountId} is not enrolled in group ${groupId}`);
    }
  }
}
