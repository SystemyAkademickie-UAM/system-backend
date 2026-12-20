import { Column, Entity, PrimaryGeneratedColumn, Unique } from 'typeorm';

import { GAMIFICATION_SCHEMA } from '../../constants/database-schema-constants';

/**
 * Reward definition for a podium place in a ranking race (`gamification.ranking_race_rewards`).
 */
@Entity({ schema: GAMIFICATION_SCHEMA, name: 'ranking_race_rewards' })
@Unique('ranking_race_rewards_race_place_unique', ['raceId', 'place'])
export class RankingRaceRewardEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'race_id', type: 'integer', nullable: false })
  raceId: number;

  @Column({ name: 'place', type: 'integer', nullable: false })
  place: number;

  @Column({ name: 'currency_amount', type: 'integer', nullable: false, default: 0 })
  currencyAmount: number;
}
