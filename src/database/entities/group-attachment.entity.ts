import { Column, Entity, Index, PrimaryColumn } from 'typeorm';

import {
  GROUP_ATTACHMENT_EXTENSION_MAX_LENGTH,
  GROUP_ATTACHMENT_FILENAME_MAX_LENGTH,
  GROUP_ATTACHMENT_MIME_TYPE_MAX_LENGTH,
} from '../../constants/group-attachment-constants';
import { SERVICES_SCHEMA } from '../../constants/database-schema-constants';

const bigintNumberTransformer = {
  to: (value: number): number => value,
  from: (value: string | number): number => Number(value),
};

/**
 * Group Markdown attachment (`services.group_attachments`).
 * The stored file name on disk is `stored_key`; `original_filename` is metadata only.
 */
@Entity({ schema: SERVICES_SCHEMA, name: 'group_attachments' })
export class GroupAttachmentEntity {
  @PrimaryColumn({ type: 'uuid' })
  id: string;

  @Index()
  @Column({ name: 'group_id', type: 'integer', nullable: false })
  groupId: number;

  @Index()
  @Column({ name: 'organization_id', type: 'integer', nullable: false })
  organizationId: number;

  @Column({ name: 'uploader_user_id', type: 'integer', nullable: true })
  uploaderUserId: number | null;

  @Column({
    name: 'original_filename',
    type: 'varchar',
    length: GROUP_ATTACHMENT_FILENAME_MAX_LENGTH,
    nullable: false,
  })
  originalFilename: string;

  @Column({ name: 'stored_key', type: 'uuid', unique: true, nullable: false })
  storedKey: string;

  @Column({
    name: 'mime_type',
    type: 'varchar',
    length: GROUP_ATTACHMENT_MIME_TYPE_MAX_LENGTH,
    nullable: false,
  })
  mimeType: string;

  @Column({
    name: 'extension',
    type: 'varchar',
    length: GROUP_ATTACHMENT_EXTENSION_MAX_LENGTH,
    nullable: false,
  })
  extension: string;

  @Column({
    name: 'size_bytes',
    type: 'bigint',
    nullable: false,
    transformer: bigintNumberTransformer,
  })
  sizeBytes: number;

  @Column({ name: 'created_at', type: 'timestamptz', nullable: false })
  createdAt: Date;
}
