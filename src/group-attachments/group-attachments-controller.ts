import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiConsumes,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiPayloadTooLargeResponse,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';

import { buildContentDisposition } from '../common/content-disposition.util';
import { toInternalGroupId } from '../constants/group-api-constants';
import {
  GROUP_ATTACHMENT_CONTENT_DISPOSITION_ATTACHMENT,
  GROUP_ATTACHMENT_CONTENT_DISPOSITION_INLINE,
  GROUP_ATTACHMENT_DOWNLOAD_CACHE_CONTROL,
  GROUP_ATTACHMENT_DOWNLOAD_CSP,
  GROUP_ATTACHMENT_MAX_FILE_BYTES,
  GROUP_ATTACHMENT_NOSNIFF,
  GROUP_ATTACHMENT_UPLOAD_FIELD,
  GROUP_ATTACHMENT_UPLOAD_FILE_COUNT,
} from '../constants/group-attachment-constants';
import { MULTER_FILENAME_CHARSET } from '../constants/multer-constants';
import { MAQ_SESSION_COOKIE_NAME } from '../constants/session-constants';
import {
  GroupAttachmentDeleteDto,
  GroupAttachmentDto,
  GroupAttachmentListDto,
} from './dto/group-attachment.dto';
import { isInlineAttachmentMime } from './group-attachment-file-validation';
import { GroupAttachmentSizeInterceptor } from './group-attachment-size.interceptor';
import { GroupAttachmentsService } from './group-attachments-service';

const GROUP_ID_FIELD = 'groupId';
const MISSING_GROUP_ID_MESSAGE = 'groupId is required';

@ApiTags('Group attachments')
@ApiCookieAuth(MAQ_SESSION_COOKIE_NAME)
@Controller('attachments')
export class GroupAttachmentsController {
  constructor(private readonly attachmentsService: GroupAttachmentsService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(
    FileInterceptor(GROUP_ATTACHMENT_UPLOAD_FIELD, {
      defParamCharset: MULTER_FILENAME_CHARSET,
      limits: {
        fileSize: GROUP_ATTACHMENT_MAX_FILE_BYTES,
        files: GROUP_ATTACHMENT_UPLOAD_FILE_COUNT,
      },
    }),
    GroupAttachmentSizeInterceptor,
  )
  @ApiOperation({ summary: 'Upload a Markdown attachment for a group' })
  @ApiConsumes('multipart/form-data')
  @ApiQuery({ name: GROUP_ID_FIELD, required: false, description: 'Public group id when the multipart field is omitted' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: { type: 'string', format: 'binary' },
        groupId: { type: 'integer' },
      },
    },
  })
  @ApiCreatedResponse({ type: GroupAttachmentDto })
  @ApiBadRequestResponse({ description: 'Missing file, missing groupId, or unsupported_file_type' })
  @ApiForbiddenResponse({ description: 'Caller cannot manage this group' })
  @ApiPayloadTooLargeResponse({
    description: 'file_too_large, group_storage_quota_exceeded, or storage_quota_exceeded',
  })
  upload(
    @Req() req: Request,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body(GROUP_ID_FIELD) bodyGroupId: unknown,
    @Query(GROUP_ID_FIELD) queryGroupId: unknown,
  ): Promise<GroupAttachmentDto> {
    return this.attachmentsService.upload(req, readInternalGroupId(bodyGroupId ?? queryGroupId), file);
  }

  @Get()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'List group attachments and quota usage' })
  @ApiQuery({ name: GROUP_ID_FIELD, required: true, description: 'Public group id' })
  @ApiOkResponse({ type: GroupAttachmentListDto })
  @ApiForbiddenResponse({ description: 'Caller cannot manage this group' })
  list(
    @Req() req: Request,
    @Query(GROUP_ID_FIELD) groupId: unknown,
  ): Promise<GroupAttachmentListDto> {
    return this.attachmentsService.list(req, readInternalGroupId(groupId));
  }

  @Get(':attachmentId')
  @ApiOperation({ summary: 'Download a group attachment' })
  @ApiOkResponse({ description: 'File bytes' })
  @ApiForbiddenResponse({ description: 'Caller cannot read this group' })
  @ApiNotFoundResponse({ description: 'Attachment missing or file is gone' })
  async download(
    @Req() req: Request,
    @Param('attachmentId', ParseUUIDPipe) attachmentId: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const opened = await this.attachmentsService.openForDownload(req, attachmentId);
    const disposition = isInlineAttachmentMime(opened.mimeType)
      ? GROUP_ATTACHMENT_CONTENT_DISPOSITION_INLINE
      : GROUP_ATTACHMENT_CONTENT_DISPOSITION_ATTACHMENT;
    res.setHeader('Content-Type', opened.mimeType);
    res.setHeader('X-Content-Type-Options', GROUP_ATTACHMENT_NOSNIFF);
    res.setHeader('Cache-Control', GROUP_ATTACHMENT_DOWNLOAD_CACHE_CONTROL);
    res.setHeader('Content-Security-Policy', GROUP_ATTACHMENT_DOWNLOAD_CSP);
    res.setHeader('Content-Disposition', buildContentDisposition(opened.originalFilename, disposition));
    res.setHeader('Content-Length', String(opened.sizeBytes));
    return new StreamableFile(opened.stream);
  }

  @Delete(':attachmentId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete a group attachment' })
  @ApiOkResponse({ type: GroupAttachmentDeleteDto })
  @ApiForbiddenResponse({ description: 'Caller cannot manage this group' })
  @ApiNotFoundResponse({ description: 'Attachment not found' })
  remove(
    @Req() req: Request,
    @Param('attachmentId', ParseUUIDPipe) attachmentId: string,
  ): Promise<GroupAttachmentDeleteDto> {
    return this.attachmentsService.deleteForManager(req, attachmentId);
  }
}

function readInternalGroupId(raw: unknown): number {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (value === undefined || value === null || value === '') {
    throw new BadRequestException(MISSING_GROUP_ID_MESSAGE);
  }
  const parsed = Number.parseInt(String(value), 10);
  if (!Number.isInteger(parsed) || String(parsed) !== String(value).trim()) {
    throw new BadRequestException(MISSING_GROUP_ID_MESSAGE);
  }
  return toInternalGroupId(parsed);
}
