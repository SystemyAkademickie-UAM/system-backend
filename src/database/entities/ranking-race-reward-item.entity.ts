import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

import { GAMIFICATION_SCHEMA } from '../../constants/database-schema-constants';

/**
 * Item reward line attached to a podium place reward (`gamification.ranking_race_reward_items`).
 */
@Entity({ schema: GAMIFICATION_SCHEMA, name: 'ranking_race_reward_items' })
export class RankingRaceRewardItemEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'reward_id', type: 'integer', nullable: false })
  rewardId: number;

  @Column({ name: 'item_id', type: 'integer', nullable: true })
  itemId: number | null;

  @Column({ name: 'item_name_snapshot', type: 'varchar', length: 255, nullable: false })
  itemNameSnapshot: string;

  @Column({ name: 'quantity', type: 'integer', nullable: false, default: 1 })
  quantity: number;
}
