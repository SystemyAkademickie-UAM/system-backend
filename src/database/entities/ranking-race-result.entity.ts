import { Column, Entity, Index, PrimaryGeneratedColumn, Unique } from 'typeorm';

import { GAMIFICATION_SCHEMA } from '../../constants/database-schema-constants';

export interface GrantedRewardItemSnapshot {
  itemId: number | null;
  itemName: string;
  quantity: number;
}

/**
 * Locked podium finishes (during active target races) and immutable final leaderboard
 * snapshots (after a race finishes) (`gamification.ranking_race_results`).
 */
@Entity({ schema: GAMIFICATION_SCHEMA, name: 'ranking_race_results' })
@Unique('ranking_race_results_race_student_unique', ['raceId', 'studentAccountId'])
@Index('idx_ranking_race_results_race_position', ['raceId', 'rankPosition'])
export class RankingRaceResultEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'race_id', type: 'integer', nullable: false })
  raceId: number;

  @Column({ name: 'enrollment_id', type: 'integer', nullable: true })
  enrollmentId: number | null;

  @Column({ name: 'student_account_id', type: 'integer', nullable: false })
  studentAccountId: number;

  @Column({ name: 'nickname_snapshot', type: 'varchar', length: 255, nullable: true })
  nicknameSnapshot: string | null;

  @Column({ name: 'student_name_snapshot', type: 'varchar', length: 255, nullable: true })
  studentNameSnapshot: string | null;

  @Column({ name: 'student_surname_snapshot', type: 'varchar', length: 255, nullable: true })
  studentSurnameSnapshot: string | null;

  @Column({ name: 'avatar_url_snapshot', type: 'text', nullable: true })
  avatarUrlSnapshot: string | null;

  @Column({ name: 'rank_position', type: 'integer', nullable: false })
  rankPosition: number;

  @Column({ name: 'score_value', type: 'integer', nullable: false, default: 0 })
  scoreValue: number;

  @Column({ name: 'rank_id_snapshot', type: 'integer', nullable: true })
  rankIdSnapshot: number | null;

  @Column({ name: 'rank_name_snapshot', type: 'varchar', length: 255, nullable: true })
  rankNameSnapshot: string | null;

  @Column({ name: 'is_winner', type: 'boolean', nullable: false, default: false })
  isWinner: boolean;

  @Column({ name: 'winner_place', type: 'integer', nullable: true })
  winnerPlace: number | null;

  @Column({ name: 'achieved_at', type: 'timestamptz', nullable: true })
  achievedAt: Date | null;

  @Column({ name: 'reward_currency_granted', type: 'integer', nullable: false, default: 0 })
  rewardCurrencyGranted: number;

  @Column({ name: 'reward_items_granted_json', type: 'jsonb', nullable: false, default: () => "'[]'::jsonb" })
  rewardItemsGrantedJson: GrantedRewardItemSnapshot[];

  @Column({ name: 'recorded_at', type: 'timestamptz', nullable: false, default: () => 'NOW()' })
  recordedAt: Date;
}
