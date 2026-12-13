import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';

import {
  EDUCATION_GROUP_JOIN_TOKEN_LABEL_MAX_LENGTH,
  EDUCATION_GROUP_JOIN_TOKEN_MAX_LENGTH,
} from '../../constants/database-entity-constants';
import { EDUCATION_SCHEMA } from '../../constants/database-schema-constants';

/**
 * Opaque QR join token for a course group (`education.group_join_tokens`).
 * `expiresAt` NULL means the token never expires (still revocable, still capped by `maxUses`).
 */
@Entity({ schema: EDUCATION_SCHEMA, name: 'group_join_tokens' })
export class GroupJoinTokenEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'group_id', type: 'integer', nullable: false })
  groupId: number;

  @Column({
    name: 'token',
    type: 'varchar',
    length: EDUCATION_GROUP_JOIN_TOKEN_MAX_LENGTH,
    nullable: false,
    unique: true,
  })
  token: string;

  @Column({
    name: 'label',
    type: 'varchar',
    length: EDUCATION_GROUP_JOIN_TOKEN_LABEL_MAX_LENGTH,
    nullable: true,
  })
  label: string | null;

  @Column({ name: 'created_by_account_id', type: 'integer', nullable: true })
  createdByAccountId: number | null;

  /** NULL means the token never expires. Readers must not treat NULL as expired. */
  @Column({ name: 'expires_at', type: 'timestamptz', nullable: true })
  expiresAt: Date | null;

  /** Maximum successful enrollments; `null` means unlimited. */
  @Column({ name: 'max_uses', type: 'integer', nullable: true })
  maxUses: number | null;

  @Column({ name: 'use_count', type: 'integer', nullable: false, default: 0 })
  useCount: number;

  @Column({ name: 'revoked_at', type: 'timestamptz', nullable: true })
  revokedAt: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
