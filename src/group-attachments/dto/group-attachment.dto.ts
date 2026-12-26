import { ApiProperty } from '@nestjs/swagger';

export class GroupAttachmentDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty()
  groupId: number;

  @ApiProperty()
  originalFilename: string;

  @ApiProperty()
  mimeType: string;

  @ApiProperty()
  sizeBytes: number;

  @ApiProperty()
  createdAt: string;

  @ApiProperty({ nullable: true })
  uploaderUserId: number | null;

  @ApiProperty({ example: '/api/groups/100012/attachments/3f0c0c0c-0000-4000-8000-000000000000' })
  url: string;

  @ApiProperty({ example: '[Sylabus.pdf](/api/groups/100012/attachments/3f0c0c0c-0000-4000-8000-000000000000)' })
  markdown: string;
}

export class GroupAttachmentListDto {
  @ApiProperty({ type: [GroupAttachmentDto] })
  items: GroupAttachmentDto[];

  @ApiProperty()
  usedBytes: number;

  @ApiProperty()
  quotaBytes: number;

  @ApiProperty()
  fileCount: number;

  @ApiProperty()
  maxFileBytes: number;
}

export class GroupAttachmentDeleteDto {
  @ApiProperty()
  releasedBytes: number;

  @ApiProperty()
  usedBytes: number;
}
