import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';

import { GAMIFICATION_SCHEMA } from '../../constants/database-schema-constants';

/**
 * Tracks items gifted by a lecturer to a student (`gamification.item_gifts`).
 * Claiming a gift atomically sets `claimedAt` and adds the item to `gamification.earned_items`.
 */
@Entity({ schema: GAMIFICATION_SCHEMA, name: 'item_gifts' })
export class ItemGiftEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'group_id', type: 'integer', nullable: false })
  groupId: number;

  @Column({ name: 'enrollment_id', type: 'integer', nullable: false })
  enrollmentId: number;

  @Column({ name: 'item_id', type: 'integer', nullable: false })
  itemId: number;

  @Column({ name: 'sender_account_id', type: 'integer', nullable: true })
  senderAccountId: number | null;

  @Column({ name: 'quantity', type: 'integer', nullable: false, default: 1 })
  quantity: number;

  @Column({ name: 'message', type: 'text', nullable: true })
  message: string | null;

  @Column({ name: 'item_name_snapshot', type: 'varchar', length: 255, nullable: false })
  itemNameSnapshot: string;

  @Column({ name: 'item_image_ref_snapshot', type: 'varchar', length: 255, nullable: true })
  itemImageRefSnapshot: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @Column({ name: 'claimed_at', type: 'timestamptz', nullable: true })
  claimedAt: Date | null;
}
