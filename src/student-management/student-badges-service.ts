import { ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Request } from 'express';
import { DataSource, Repository } from 'typeorm';

import { SessionService } from '../auth/session/session.service';
import { LECTURER_ROLE_NAME, STUDENT_ROLE_NAME } from '../constants/role-name-constants';
import { BadgeEntity } from '../database/entities/badge.entity';
import { EarnedBadgeEntity } from '../database/entities/earned-badge.entity';
import { EnrollmentEntity } from '../database/entities/enrollment.entity';
import { RankEntity } from '../database/entities/rank.entity';
import { RanksService } from '../gamification/ranks-service';
import { BacklogService } from '../backlog/backlog-service';
import { GroupAuthorizationService } from '../groups/group-authorization.service';
import { UserRolesService } from '../user-roles/user-roles-service';
import { applyBadgeGrantDelta, applyBadgeRevokeDelta } from './student-stats-reward.helper';

/** Badge item returned to the frontend with an `isEarned` flag. */
export interface StudentBadgeItem {
  id: number;
  name: string;
  icon: string | null;
  educationalDescription: string | null;
  storyDescription: string | null;
  rewardAmount: number | null;
  isEarned: boolean;
  earnedAt: string | null;
}

/**
 * Part 2 – Badge listing & toggle for a specific student in a group.
 */
@Injectable()
export class StudentBadgesService {
  private readonly logger = new Logger(StudentBadgesService.name);

  constructor(
    private readonly sessionService: SessionService,
    private readonly userRolesService: UserRolesService,
    private readonly ranksService: RanksService,
    private readonly backlogService: BacklogService,
    private readonly dataSource: DataSource,
    @InjectRepository(BadgeEntity)
    private readonly badgeRepository: Repository<BadgeEntity>,
    @InjectRepository(EarnedBadgeEntity)
    private readonly earnedBadgeRepository: Repository<EarnedBadgeEntity>,
    @InjectRepository(EnrollmentEntity)
    private readonly enrollmentRepository: Repository<EnrollmentEntity>,
    private readonly groupAuthorizationService: GroupAuthorizationService) {}

  /** GET /groups/:groupId/students/:accountId/badges */
  async getStudentBadges(req: Request, groupId: number, accountId: number): Promise<{ badges: StudentBadgeItem[] }> {
    await this.assertCanReadStudentBadges(req, groupId);
    const enrollment = await this.findEnrollmentOrFail(groupId, accountId);
    const badges = await this.badgeRepository.find({ where: { groupId } });
    const earnedBadges = await this.earnedBadgeRepository.find({
      where: { enrollmentId: enrollment.id },
    });
    const earnedBadgeById = new Map<number, EarnedBadgeEntity>();
    for (const eb of earnedBadges) {
      if (eb.badgeId != null) {
        earnedBadgeById.set(eb.badgeId, eb);
      }
    }
    const result: StudentBadgeItem[] = badges.map((badge) => {
      const earned = earnedBadgeById.get(badge.id);
      return {
        id: badge.id,
        name: badge.name,
        icon: badge.icon,
        educationalDescription: badge.educationalDescription,
        storyDescription: badge.storyDescription,
        rewardAmount: badge.rewardAmount,
        isEarned: Boolean(earned),
        earnedAt: earned?.earnedAt instanceof Date ? earned.earnedAt.toISOString() : null,
      };
    });
    return { badges: result };
  }

  /** POST /groups/:groupId/students/:accountId/badges/:badgeId/toggle */
  async toggleBadge(
    req: Request,
    groupId: number,
    accountId: number,
    badgeId: number): Promise<{ isEarned: boolean }> {
    await this.groupAuthorizationService.assertLecturerOwnsGroupFromRequest(req, groupId);
    const enrollment = await this.findEnrollmentOrFail(groupId, accountId);
    const badge = await this.badgeRepository.findOne({ where: { id: badgeId, groupId } });
    if (!badge) {
      throw new NotFoundException(`Badge ${badgeId} not found in group ${groupId}`);
    }
    const rewardAmount = badge.rewardAmount ?? 0;
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();
    try {
      const existing = await queryRunner.manager.findOne(EarnedBadgeEntity, {
        where: { enrollmentId: enrollment.id, badgeId },
      });
      let isEarned: boolean;
      if (existing) {
        await queryRunner.manager.remove(EarnedBadgeEntity, existing);
        await applyBadgeRevokeDelta(
          queryRunner,
          this.ranksService,
          enrollment.id,
          groupId,
          rewardAmount);
        await this.backlogService.logEvent(groupId, accountId, 'STUDENT_BADGE_REVOKED', {
          message: `Odebrano odznakę: ${badge.name}.`,
          badgeId: badge.id,
          badgeName: badge.name,
        }, queryRunner.manager);
        isEarned = false;
        this.logger.log(`Badge ${badgeId} revoked from enrollment ${enrollment.id}`);
      } else {
        const earned = queryRunner.manager.create(EarnedBadgeEntity, {
          enrollmentId: enrollment.id,
          badgeId,
        });
        await queryRunner.manager.save(EarnedBadgeEntity, earned);
        const rankChange = await applyBadgeGrantDelta(
          queryRunner,
          this.ranksService,
          enrollment.id,
          groupId,
          rewardAmount);
        await this.backlogService.logEvent(groupId, accountId, 'BADGE_EARNED', {
          message: `Otrzymano odznakę: ${badge.name}.`,
          badgeId: badge.id,
          badgeName: badge.name,
          rewardAmount,
        }, queryRunner.manager);
        await this.backlogService.logEvent(groupId, accountId, 'STUDENT_BADGE_GRANTED', {
          message: `Przyznano odznakę: ${badge.name}.`,
          badgeId: badge.id,
          badgeName: badge.name,
          ...(rewardAmount > 0 ? { rewardAmount } : {}),
        }, queryRunner.manager);
        if (
          rankChange.previousRankId !== rankChange.newRankId
          && rankChange.newRankId != null
        ) {
          const newRank = await queryRunner.manager.findOne(RankEntity, { where: { id: rankChange.newRankId } });
          await this.backlogService.logEvent(groupId, accountId, 'RANK_UP', {
            message: newRank ? `Otrzymano wyższą rangę: ${newRank.name}.` : 'Otrzymano wyższą rangę.',
            rankId: rankChange.newRankId,
            rankName: newRank?.name,
            previousRankId: rankChange.previousRankId,
          }, queryRunner.manager);
        }
        isEarned = true;
        this.logger.log(`Badge ${badgeId} granted to enrollment ${enrollment.id}`);
      }
      await queryRunner.commitTransaction();
      return { isEarned };
    } catch (err: unknown) {
      await queryRunner.rollbackTransaction();
      this.logger.error(`Toggle badge failed (badge=${badgeId}, enrollment=${enrollment.id}): ${String(err)}`);
      throw err;
    } finally {
      await queryRunner.release();
    }
  }

  private async findEnrollmentOrFail(groupId: number, accountId: number): Promise<EnrollmentEntity> {
    const enrollment = await this.enrollmentRepository.findOne({
      where: { groupId, studentAccountId: accountId },
    });
    if (!enrollment) {
      throw new NotFoundException(
        `Student with accountId ${accountId} is not enrolled in group ${groupId}`);
    }
    return enrollment;
  }

  private async assertCanReadStudentBadges(req: Request, groupId: number): Promise<void> {
    const subject = await this.sessionService.resolveSubjectFromRequest(req);
    if (!subject) {
      throw new ForbiddenException('Not authorized');
    }
    const isOwner = await this.groupAuthorizationService.isLecturerOwner(
      subject.userId,
      groupId,
      subject.organizationId
    );
    if (isOwner) {
      return;
    }

    const studentAccountId =
      subject.organizationId != null
        ? await this.userRolesService.findAccountIdForRoleInOrganization(
            subject.userId,
            subject.organizationId,
            STUDENT_ROLE_NAME
          )
        : await this.userRolesService.findAccountIdForRole(subject.userId, STUDENT_ROLE_NAME);

    if (studentAccountId !== null) {
      const isEnrolled = await this.enrollmentRepository.exist({
        where: { groupId, studentAccountId },
      });
      if (isEnrolled) {
        return;
      }
    }

    throw new ForbiddenException('Not authorized to access badges in this group');
  }
}
