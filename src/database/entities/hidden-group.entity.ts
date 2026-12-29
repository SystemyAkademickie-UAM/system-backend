import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';

import { EDUCATION_SCHEMA } from '../../constants/database-schema-constants';

/**
 * Per-account hidden group preference (`education.hidden_groups`).
 * Allows lecturers and enrolled students to hide specific groups on their group list
 * without affecting membership or other users.
 */
@Entity({ schema: EDUCATION_SCHEMA, name: 'hidden_groups' })
export class HiddenGroupEntity {
  @PrimaryGeneratedColumn()
  id: number;

  /** FK to `auth.accounts.id` (the lecturer or student account hiding the group). */
  @Column({ name: 'account_id', type: 'integer', nullable: false })
  accountId: number;

  /** FK to `education.groups.id`. */
  @Column({ name: 'group_id', type: 'integer', nullable: false })
  groupId: number;

  @CreateDateColumn({ name: 'created_at', type: 'timestamp' })
  createdAt: Date;
}
