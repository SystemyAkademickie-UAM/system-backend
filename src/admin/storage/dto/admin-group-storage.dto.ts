import { ApiProperty } from '@nestjs/swagger';

export class AdminGroupStorageOrganizationDto {
  @ApiProperty()
  quotaBytes: number;

  @ApiProperty()
  usedBytes: number;
}

export class AdminGroupStorageSummaryDto {
  @ApiProperty()
  groupId: number;

  @ApiProperty()
  name: string;

  @ApiProperty()
  lecturerName: string;

  @ApiProperty()
  attachmentBytes: number;

  @ApiProperty()
  attachmentCount: number;

  @ApiProperty()
  groupQuotaBytes: number;
}

export class AdminOrganizationGroupStorageDto {
  @ApiProperty({ type: AdminGroupStorageOrganizationDto })
  organization: AdminGroupStorageOrganizationDto;

  @ApiProperty({ type: [AdminGroupStorageSummaryDto] })
  groups: AdminGroupStorageSummaryDto[];
}

export class AdminGroupStorageFileDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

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

  @ApiProperty()
  uploaderName: string;
}

export class AdminGroupStorageDetailDto {
  @ApiProperty()
  groupId: number;

  @ApiProperty()
  name: string;

  @ApiProperty()
  lecturerName: string;

  @ApiProperty()
  attachmentBytes: number;

  @ApiProperty()
  attachmentCount: number;

  @ApiProperty()
  groupQuotaBytes: number;

  @ApiProperty({ type: [AdminGroupStorageFileDto] })
  files: AdminGroupStorageFileDto[];
}

export class AdminGroupStorageDeleteFileDto {
  @ApiProperty()
  releasedBytes: number;

  @ApiProperty()
  usedBytes: number;
}

export class AdminGroupStorageCleanDto {
  @ApiProperty()
  deletedCount: number;

  @ApiProperty()
  releasedBytes: number;
}
