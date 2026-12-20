import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

import { GAMIFICATION_SCHEMA } from '../../constants/database-schema-constants';
import type {
  RankingCriterionType,
  RankingFinishReason,
  RankingRaceStatus,
} from '../../constants/ranking-constants';

/**
 * Group ranking / race definition (`gamification.ranking_races`).
 */
@Entity({ schema: GAMIFICATION_SCHEMA, name: 'ranking_races' })
@Index('idx_ranking_races_group_status_finished', ['groupId', 'status', 'finishedAt'])
@Index('idx_ranking_races_status_scheduled_start', ['status', 'scheduledStartAt'])
@Index('idx_ranking_races_status_ends_at', ['status', 'endsAt'])
export class RankingRaceEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'group_id', type: 'integer', nullable: false })
  groupId: number;

  @Column({ name: 'created_by_account_id', type: 'integer', nullable: true })
  createdByAccountId: number | null;

  @Column({ name: 'title', type: 'varchar', length: 120, nullable: false })
  title: string;

  @Column({ name: 'description', type: 'text', nullable: true })
  description: string | null;

  @Column({ name: 'criterion_type', type: 'varchar', length: 40, nullable: false })
  criterionType: RankingCriterionType;

  @Column({ name: 'target_value', type: 'integer', nullable: true })
  targetValue: number | null;

  @Column({ name: 'target_rank_id', type: 'integer', nullable: true })
  targetRankId: number | null;

  @Column({ name: 'target_rank_name_snapshot', type: 'varchar', length: 255, nullable: true })
  targetRankNameSnapshot: string | null;

  @Column({ name: 'target_rank_points_snapshot', type: 'integer', nullable: true })
  targetRankPointsSnapshot: number | null;

  @Column({ name: 'winner_count', type: 'integer', nullable: false, default: 1 })
  winnerCount: number;

  @Column({ name: 'status', type: 'varchar', length: 32, nullable: false, default: 'scheduled' })
  status: RankingRaceStatus;

  @Column({ name: 'scheduled_start_at', type: 'timestamptz', nullable: true })
  scheduledStartAt: Date | null;

  @Column({ name: 'started_at', type: 'timestamptz', nullable: true })
  startedAt: Date | null;

  @Column({ name: 'ends_at', type: 'timestamptz', nullable: true })
  endsAt: Date | null;

  @Column({ name: 'finished_at', type: 'timestamptz', nullable: true })
  finishedAt: Date | null;

  @Column({ name: 'finish_reason', type: 'varchar', length: 40, nullable: true })
  finishReason: RankingFinishReason | null;

  @Column({ name: 'start_reminder_sent', type: 'boolean', nullable: false, default: false })
  startReminderSent: boolean;

  @Column({ name: 'end_reminder_sent', type: 'boolean', nullable: false, default: false })
  endReminderSent: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
