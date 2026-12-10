import { Column, Entity, PrimaryColumn } from 'typeorm';

import { ANALYTICS_SCHEMA } from '../../constants/database-schema-constants';

/**
 * One row per user, Warsaw day, organization, and active role.
 * Stores numeric ids only. No foreign key, so the row remains after the account is deleted.
 */
@Entity({ schema: ANALYTICS_SCHEMA, name: 'user_daily_activity' })
export class UserDailyActivityEntity {
  @PrimaryColumn({ name: 'day', type: 'date' })
  day: string;

  @PrimaryColumn({ name: 'user_id', type: 'integer' })
  userId: number;

  @PrimaryColumn({ name: 'organization_id', type: 'integer', default: 0 })
  organizationId: number;

  @PrimaryColumn({ name: 'role', type: 'varchar', length: 32, default: '' })
  role: string;

  @Column({ name: 'request_count', type: 'integer', default: 0 })
  requestCount: number;

  @Column({ name: 'first_seen_at', type: 'timestamptz', default: () => 'NOW()' })
  firstSeenAt: Date;

  @Column({ name: 'last_seen_at', type: 'timestamptz', default: () => 'NOW()' })
  lastSeenAt: Date;
}
