import { BadRequestException, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Request } from 'express';
import { DataSource, In, QueryRunner, Repository } from 'typeorm';

import { BacklogService } from '../backlog/backlog-service';
import { ActivityBacklogEntity } from '../database/entities/activity-backlog.entity';
import { ActivityEntity, EDUCATION_ACTIVITY_NAME_MAX_LENGTH } from '../database/entities/activity.entity';
import { EnrollmentEntity } from '../database/entities/enrollment.entity';
import { GroupEntity } from '../database/entities/group.entity';
import { RankEntity } from '../database/entities/rank.entity';
import { StageEntity } from '../database/entities/stage.entity';
import { RanksService } from '../gamification/ranks-service';
import { GroupAuthorizationService } from '../groups/group-authorization.service';
import { RankingEvaluationService } from '../ranking/ranking-evaluation.service';
import { applyActivityCurrencyDelta } from './student-stats-reward.helper';
import {
  buildStageTemplateCsv,
  buildUniqueStudentHeaders,
  formatStudentColumnHeader,
  isCompletionMark,
  normalizeKey,
  parseSemicolonCsv,
  resolveStudentFromHeader,
  sanitizeCsvFilenamePart,
  type StageTemplateStudent,
} from './stage-template.utils';

export interface StageTemplatePreviewActivity {
  name: string;
  activityId: number | null;
  newGrantsCount: number;
  alreadyCompletedCount: number;
}

export interface StageTemplateGrantDetail {
  activityName: string;
  isNewActivity: boolean;
  studentAccountId: number;
  studentLabel: string;
}

export interface StageTemplatePreviewResponse {
  stageId: number;
  stageName: string;
  matchedActivities: StageTemplatePreviewActivity[];
  addedActivities: StageTemplatePreviewActivity[];
  missingActivities: Array<{ activityId: number; name: string }>;
  unmatchedStudents: string[];
  duplicateActivitiesInFile: string[];
  totalNewGrantsExisting: number;
  totalNewGrantsNewActivities: number;
  alreadyCompletedCount: number;
  grantsPreview: StageTemplateGrantDetail[];
}

export interface StageTemplateApplyResponse {
  stageId: number;
  createdActivities: string[];
  grantedCompletions: number;
  skippedExisting: number;
  skippedUnknownActivities: string[];
  unmatchedStudents: string[];
}

interface ParsedTemplatePlan {
  stage: StageEntity;
  preview: StageTemplatePreviewResponse;
  grantsByExistingActivityId: Map<number, StageTemplateStudent[]>;
  grantsByNewActivityName: Map<string, StageTemplateStudent[]>;
  newActivityOrder: string[];
}

const MAX_GRANTS_PREVIEW_ITEMS = 200;

@Injectable()
export class StageTemplateService {
  private readonly logger = new Logger(StageTemplateService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly groupAuthorizationService: GroupAuthorizationService,
    private readonly ranksService: RanksService,
    private readonly backlogService: BacklogService,
    @InjectRepository(StageEntity)
    private readonly stageRepository: Repository<StageEntity>,
    @InjectRepository(ActivityEntity)
    private readonly activityRepository: Repository<ActivityEntity>,
    @InjectRepository(ActivityBacklogEntity)
    private readonly activityBacklogRepository: Repository<ActivityBacklogEntity>,
    @InjectRepository(GroupEntity)
    private readonly groupRepository: Repository<GroupEntity>,
    @InjectRepository(EnrollmentEntity)
    private readonly enrollmentRepository: Repository<EnrollmentEntity>,
    @Optional() private readonly rankingEvaluationService?: RankingEvaluationService,
  ) {}

  async exportStageTemplateCsv(
    req: Request,
    groupId: number,
    stageId: number,
  ): Promise<{ filename: string; content: string }> {
    await this.groupAuthorizationService.assertLecturerOwnsGroupFromRequest(req, groupId);
    const stage = await this.findStageOrFail(groupId, stageId);
    const [students, activities] = await Promise.all([
      this.loadEnrolledStudents(groupId),
      this.activityRepository.find({ where: { stageId: stage.id }, order: { id: 'ASC' } }),
    ]);

    const activityIds = activities.map((a) => a.id);
    const completedByActivityId = new Map<number, Set<number>>();
    if (activityIds.length > 0) {
      const backlogRows = await this.activityBacklogRepository.find({
        where: { groupId, activityId: In(activityIds) },
        select: ['activityId', 'accountId'],
      });
      for (const row of backlogRows) {
        if (row.activityId == null || row.accountId == null) {
          continue;
        }
        const set = completedByActivityId.get(row.activityId) ?? new Set<number>();
        set.add(row.accountId);
        completedByActivityId.set(row.activityId, set);
      }
    }

    const content = buildStageTemplateCsv({
      students,
      activities: activities.map((a) => ({ id: a.id, name: a.name })),
      completedByActivityId,
    });

    const filename = `szablon-${sanitizeCsvFilenamePart(stage.name)}.csv`;
    return { filename, content };
  }

  async previewStageTemplate(
    req: Request,
    groupId: number,
    stageId: number,
    csvContent: string,
  ): Promise<StageTemplatePreviewResponse> {
    await this.groupAuthorizationService.assertLecturerOwnsGroupFromRequest(req, groupId);
    const plan = await this.buildTemplatePlan(groupId, stageId, csvContent);
    return plan.preview;
  }

  async applyStageTemplate(
    req: Request,
    groupId: number,
    stageId: number,
    csvContent: string,
    createMissingActivities: boolean,
  ): Promise<StageTemplateApplyResponse> {
    await this.groupAuthorizationService.assertLecturerOwnsGroupFromRequest(req, groupId);
    const plan = await this.buildTemplatePlan(groupId, stageId, csvContent);

    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    const createdActivities: string[] = [];
    let grantedCompletions = 0;
    let skippedExisting = 0;

    try {
      const enrollments = await queryRunner.manager.find(EnrollmentEntity, {
        where: { groupId },
        select: ['id', 'studentAccountId'],
      });
      const enrollmentByAccountId = new Map(enrollments.map((e) => [e.studentAccountId, e]));

      // 1. Grant completions for matched existing activities (additive only — never revoke)
      for (const [activityId, studentsToGrant] of plan.grantsByExistingActivityId.entries()) {
        const activity = await queryRunner.manager.findOne(ActivityEntity, {
          where: { id: activityId, stageId: plan.stage.id },
        });
        if (!activity) {
          continue;
        }
        const result = await this.grantStudentsForActivity(
          queryRunner,
          groupId,
          activity,
          studentsToGrant,
          enrollmentByAccountId,
        );
        grantedCompletions += result.granted;
        skippedExisting += result.skipped;
      }

      // 2. Optionally create missing activities (default 0 currency) and grant marked completions
      const skippedUnknownActivities: string[] = [];
      for (const activityName of plan.newActivityOrder) {
        const studentsToGrant = plan.grantsByNewActivityName.get(activityName) ?? [];
        if (!createMissingActivities) {
          skippedUnknownActivities.push(activityName);
          continue;
        }

        const safeName = activityName.trim().slice(0, EDUCATION_ACTIVITY_NAME_MAX_LENGTH);
        const created = queryRunner.manager.create(ActivityEntity, {
          stageId: plan.stage.id,
          name: safeName,
          currency: 0,
          storyDescription: '',
          educationalDescription: '',
          isVisible: true,
        });
        const savedActivity = await queryRunner.manager.save(ActivityEntity, created);
        createdActivities.push(savedActivity.name);

        if (studentsToGrant.length > 0) {
          const result = await this.grantStudentsForActivity(
            queryRunner,
            groupId,
            savedActivity,
            studentsToGrant,
            enrollmentByAccountId,
          );
          grantedCompletions += result.granted;
          skippedExisting += result.skipped;
        }
      }

      await queryRunner.commitTransaction();

      if (grantedCompletions > 0) {
        await this.rankingEvaluationService?.evaluateGroupActiveRaces(groupId);
      }

      this.logger.log(
        `Applied stage template (group=${groupId}, stage=${stageId}): created=${createdActivities.length}, granted=${grantedCompletions}, skippedExisting=${skippedExisting}`,
      );

      return {
        stageId: plan.stage.id,
        createdActivities,
        grantedCompletions,
        skippedExisting: skippedExisting + plan.preview.alreadyCompletedCount,
        skippedUnknownActivities,
        unmatchedStudents: plan.preview.unmatchedStudents,
      };
    } catch (err: unknown) {
      await queryRunner.rollbackTransaction();
      this.logger.error(
        `Failed applying stage template (group=${groupId}, stage=${stageId}): ${String(err)}`,
      );
      throw err;
    } finally {
      await queryRunner.release();
    }
  }

  private async grantStudentsForActivity(
    queryRunner: QueryRunner,
    groupId: number,
    activity: ActivityEntity,
    students: StageTemplateStudent[],
    enrollmentByAccountId: ReadonlyMap<number, EnrollmentEntity>,
  ): Promise<{ granted: number; skipped: number }> {
    let granted = 0;
    let skipped = 0;
    const rewardAmount = activity.currency ?? 0;

    for (const student of students) {
      const enrollment = enrollmentByAccountId.get(student.accountId);
      if (!enrollment) {
        skipped += 1;
        continue;
      }

      const existing = await queryRunner.manager.findOne(ActivityBacklogEntity, {
        where: { groupId, accountId: student.accountId, activityId: activity.id },
      });
      if (existing) {
        skipped += 1;
        continue;
      }

      const entry = queryRunner.manager.create(ActivityBacklogEntity, {
        groupId,
        accountId: student.accountId,
        activityId: activity.id,
        date: new Date(),
      });
      await queryRunner.manager.save(ActivityBacklogEntity, entry);

      const rankChange = await applyActivityCurrencyDelta(
        queryRunner,
        this.ranksService,
        enrollment.id,
        groupId,
        rewardAmount,
      );

      await this.backlogService.logEvent(
        groupId,
        student.accountId,
        'ACTIVITY_COMPLETED',
        {
          message: `Zaliczono aktywność: ${activity.name} (+${rewardAmount} pkt).`,
          activityId: activity.id,
          activityName: activity.name,
          points: rewardAmount,
        },
        queryRunner.manager,
      );

      if (rankChange.previousRankId !== rankChange.newRankId && rankChange.newRankId != null) {
        const newRank = await queryRunner.manager.findOne(RankEntity, {
          where: { id: rankChange.newRankId },
        });
        await this.backlogService.logEvent(
          groupId,
          student.accountId,
          'RANK_UP',
          {
            message: newRank ? `Otrzymano wyższą rangę: ${newRank.name}.` : 'Otrzymano wyższą rangę.',
            rankId: rankChange.newRankId,
            rankName: newRank?.name,
            previousRankId: rankChange.previousRankId,
          },
          queryRunner.manager,
        );
      }

      granted += 1;
    }

    return { granted, skipped };
  }

  private async buildTemplatePlan(
    groupId: number,
    stageId: number,
    csvContent: string,
  ): Promise<ParsedTemplatePlan> {
    const stage = await this.findStageOrFail(groupId, stageId);
    const rows = parseSemicolonCsv(csvContent);
    if (rows.length === 0) {
      throw new BadRequestException('Plik CSV jest pusty.');
    }

    const headerRow = rows[0];
    if (headerRow.length < 2) {
      throw new BadRequestException(
        'Nieprawidłowy format pliku CSV. Pierwszy wiersz powinien zawierać nagłówek „nazwy aktywności” i kolumny uczestników rozdzielone średnikiem (;).',
      );
    }

    const [students, activities] = await Promise.all([
      this.loadEnrolledStudents(groupId),
      this.activityRepository.find({ where: { stageId: stage.id }, order: { id: 'ASC' } }),
    ]);

    const uniqueHeaders = buildUniqueStudentHeaders(students);
    const matchedStudentCols: Array<{ colIndex: number; student: StageTemplateStudent }> = [];
    const unmatchedStudents: string[] = [];

    for (let colIdx = 1; colIdx < headerRow.length; colIdx += 1) {
      const rawHeader = (headerRow[colIdx] ?? '').trim();
      if (!rawHeader) {
        continue;
      }
      const matched = resolveStudentFromHeader(rawHeader, students, uniqueHeaders);
      if (matched) {
        matchedStudentCols.push({ colIndex: colIdx, student: matched });
      } else {
        unmatchedStudents.push(rawHeader);
      }
    }

    const activityByKey = new Map<string, ActivityEntity>();
    for (const act of activities) {
      activityByKey.set(normalizeKey(act.name), act);
    }

    const activityIds = activities.map((a) => a.id);
    const completedByActivityId = new Map<number, Set<number>>();
    if (activityIds.length > 0) {
      const backlogRows = await this.activityBacklogRepository.find({
        where: { groupId, activityId: In(activityIds) },
        select: ['activityId', 'accountId'],
      });
      for (const row of backlogRows) {
        if (row.activityId == null || row.accountId == null) {
          continue;
        }
        const set = completedByActivityId.get(row.activityId) ?? new Set<number>();
        set.add(row.accountId);
        completedByActivityId.set(row.activityId, set);
      }
    }

    const seenActivityKeys = new Set<string>();
    const duplicateActivitiesInFile: string[] = [];
    const matchedActivities: StageTemplatePreviewActivity[] = [];
    const addedActivities: StageTemplatePreviewActivity[] = [];
    const grantsByExistingActivityId = new Map<number, StageTemplateStudent[]>();
    const grantsByNewActivityName = new Map<string, StageTemplateStudent[]>();
    const newActivityOrder: string[] = [];
    const grantsPreview: StageTemplateGrantDetail[] = [];

    let totalNewGrantsExisting = 0;
    let totalNewGrantsNewActivities = 0;
    let alreadyCompletedCount = 0;

    for (let rowIdx = 1; rowIdx < rows.length; rowIdx += 1) {
      const row = rows[rowIdx];
      const rawActivityName = (row[0] ?? '').trim();
      if (!rawActivityName) {
        continue;
      }
      const key = normalizeKey(rawActivityName);
      if (seenActivityKeys.has(key)) {
        duplicateActivitiesInFile.push(rawActivityName);
        continue;
      }
      seenActivityKeys.add(key);

      const markedStudentsMap = new Map<number, StageTemplateStudent>();
      for (const col of matchedStudentCols) {
        if (isCompletionMark(row[col.colIndex])) {
          markedStudentsMap.set(col.student.accountId, col.student);
        }
      }
      const markedStudents = Array.from(markedStudentsMap.values());

      const existingActivity = activityByKey.get(key);
      if (existingActivity) {
        const completedSet = completedByActivityId.get(existingActivity.id) ?? new Set<number>();
        const newStudents = markedStudents.filter((s) => !completedSet.has(s.accountId));
        const existingDoneCount = markedStudents.length - newStudents.length;

        totalNewGrantsExisting += newStudents.length;
        alreadyCompletedCount += existingDoneCount;
        matchedActivities.push({
          name: existingActivity.name,
          activityId: existingActivity.id,
          newGrantsCount: newStudents.length,
          alreadyCompletedCount: existingDoneCount,
        });

        if (newStudents.length > 0) {
          grantsByExistingActivityId.set(existingActivity.id, newStudents);
          for (const student of newStudents) {
            if (grantsPreview.length < MAX_GRANTS_PREVIEW_ITEMS) {
              grantsPreview.push({
                activityName: existingActivity.name,
                isNewActivity: false,
                studentAccountId: student.accountId,
                studentLabel: formatStudentColumnHeader(student),
              });
            }
          }
        }
      } else {
        totalNewGrantsNewActivities += markedStudents.length;
        addedActivities.push({
          name: rawActivityName,
          activityId: null,
          newGrantsCount: markedStudents.length,
          alreadyCompletedCount: 0,
        });
        newActivityOrder.push(rawActivityName);
        grantsByNewActivityName.set(rawActivityName, markedStudents);
        for (const student of markedStudents) {
          if (grantsPreview.length < MAX_GRANTS_PREVIEW_ITEMS) {
            grantsPreview.push({
              activityName: rawActivityName,
              isNewActivity: true,
              studentAccountId: student.accountId,
              studentLabel: formatStudentColumnHeader(student),
            });
          }
        }
      }
    }

    const missingActivities = activities
      .filter((act) => !seenActivityKeys.has(normalizeKey(act.name)))
      .map((act) => ({ activityId: act.id, name: act.name }));

    return {
      stage,
      preview: {
        stageId: stage.id,
        stageName: stage.name,
        matchedActivities,
        addedActivities,
        missingActivities,
        unmatchedStudents,
        duplicateActivitiesInFile,
        totalNewGrantsExisting,
        totalNewGrantsNewActivities,
        alreadyCompletedCount,
        grantsPreview,
      },
      grantsByExistingActivityId,
      grantsByNewActivityName,
      newActivityOrder,
    };
  }

  private async loadEnrolledStudents(groupId: number): Promise<StageTemplateStudent[]> {
    const rows = await this.dataSource.query<Array<Record<string, unknown>>>(
      `SELECT
         e.student_account_id AS "accountId",
         COALESCE(u.name, '') AS "name",
         COALESCE(u.surname, '') AS "surname",
         COALESCE(u.nickname, '') AS "nickname"
       FROM gamification.enrollments e
       JOIN education.groups g ON g.id = e.group_id
       JOIN auth.accounts a ON a.id = e.student_account_id
       JOIN auth.users u ON u.id = a.user_id
       WHERE e.group_id = $1
         AND e.student_account_id <> g.teacher_account_id
       ORDER BY u.surname ASC, u.name ASC, e.student_account_id ASC`,
      [groupId],
    );

    return rows.map((row) => ({
      accountId: Number(row.accountId),
      name: String(row.name ?? ''),
      surname: String(row.surname ?? ''),
      nickname: String(row.nickname ?? ''),
    }));
  }

  private async findStageOrFail(groupId: number, stageId: number): Promise<StageEntity> {
    const exists = await this.groupRepository.exist({ where: { id: groupId } });
    if (!exists) {
      throw new NotFoundException(`Group with id ${groupId} not found`);
    }
    const stage = await this.stageRepository.findOne({ where: { id: stageId, groupId } });
    if (!stage) {
      throw new NotFoundException(`Stage ${stageId} not found in group ${groupId}`);
    }
    return stage;
  }
}
