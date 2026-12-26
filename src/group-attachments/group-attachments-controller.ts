import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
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
import { MAQ_SESSION_COOKIE_NAME } from '../constants/session-constants';
import {
  GroupAttachmentDeleteDto,
  GroupAttachmentDto,
  GroupAttachmentListDto,
} from './dto/group-attachment.dto';
import { isInlineAttachmentMime } from './group-attachment-file-validation';
import { GroupAttachmentSizeInterceptor } from './group-attachment-size.interceptor';
import { GroupAttachmentsService } from './group-attachments-service';

@ApiTags('Group attachments')
@ApiCookieAuth(MAQ_SESSION_COOKIE_NAME)
@Controller('groups/:groupId/attachments')
export class GroupAttachmentsController {
  constructor(private readonly attachmentsService: GroupAttachmentsService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(
    FileInterceptor(GROUP_ATTACHMENT_UPLOAD_FIELD, {
      limits: {
        fileSize: GROUP_ATTACHMENT_MAX_FILE_BYTES,
        files: GROUP_ATTACHMENT_UPLOAD_FILE_COUNT,
      },
    }),
    GroupAttachmentSizeInterceptor,
  )
  @ApiOperation({ summary: 'Upload a Markdown attachment for a group' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  @ApiCreatedResponse({ type: GroupAttachmentDto })
  @ApiBadRequestResponse({ description: 'Missing file or unsupported_file_type' })
  @ApiForbiddenResponse({ description: 'Caller cannot manage this group' })
  @ApiPayloadTooLargeResponse({
    description: 'file_too_large, group_storage_quota_exceeded, or storage_quota_exceeded',
  })
  upload(
    @Req() req: Request,
    @Param('groupId', ParseIntPipe) groupId: number,
    @UploadedFile() file: Express.Multer.File | undefined,
  ): Promise<GroupAttachmentDto> {
    return this.attachmentsService.upload(req, toInternalGroupId(groupId), file);
  }

  @Get()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'List group attachments and quota usage' })
  @ApiOkResponse({ type: GroupAttachmentListDto })
  @ApiForbiddenResponse({ description: 'Caller cannot manage this group' })
  list(
    @Req() req: Request,
    @Param('groupId', ParseIntPipe) groupId: number,
  ): Promise<GroupAttachmentListDto> {
    return this.attachmentsService.list(req, toInternalGroupId(groupId));
  }

  @Get(':attachmentId')
  @ApiOperation({ summary: 'Download a group attachment' })
  @ApiOkResponse({ description: 'File bytes' })
  @ApiForbiddenResponse({ description: 'Caller cannot read this group' })
  @ApiNotFoundResponse({ description: 'Attachment missing, belongs to another group, or file is gone' })
  async download(
    @Req() req: Request,
    @Param('groupId', ParseIntPipe) groupId: number,
    @Param('attachmentId', ParseUUIDPipe) attachmentId: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const opened = await this.attachmentsService.openForDownload(req, toInternalGroupId(groupId), attachmentId);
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
  @ApiNotFoundResponse({ description: 'Attachment not found in this group' })
  remove(
    @Req() req: Request,
    @Param('groupId', ParseIntPipe) groupId: number,
    @Param('attachmentId', ParseUUIDPipe) attachmentId: string,
  ): Promise<GroupAttachmentDeleteDto> {
    return this.attachmentsService.deleteForManager(req, toInternalGroupId(groupId), attachmentId);
  }
}
