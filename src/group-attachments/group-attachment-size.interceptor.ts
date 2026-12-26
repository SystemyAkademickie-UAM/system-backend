import {
  CallHandler,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  NestInterceptor,
  PayloadTooLargeException,
} from '@nestjs/common';
import { Observable, catchError, throwError } from 'rxjs';

import {
  GROUP_ATTACHMENT_FILE_TOO_LARGE_CODE,
  GROUP_ATTACHMENT_FILE_TOO_LARGE_MESSAGE,
} from '../constants/group-attachment-constants';

const MULTER_FILE_TOO_LARGE = 'LIMIT_FILE_SIZE';

/**
 * Maps Multer's file-size rejection to 413 `file_too_large`.
 */
@Injectable()
export class GroupAttachmentSizeInterceptor implements NestInterceptor {
  intercept(_context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(
      catchError((error: unknown) => throwError(() => mapUploadError(error))),
    );
  }
}

function mapUploadError(error: unknown): unknown {
  if (error instanceof PayloadTooLargeException || isMulterFileTooLarge(error)) {
    return new HttpException(
      {
        statusCode: HttpStatus.PAYLOAD_TOO_LARGE,
        code: GROUP_ATTACHMENT_FILE_TOO_LARGE_CODE,
        message: GROUP_ATTACHMENT_FILE_TOO_LARGE_MESSAGE,
      },
      HttpStatus.PAYLOAD_TOO_LARGE,
    );
  }
  return error;
}

function isMulterFileTooLarge(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) {
    return false;
  }
  const code = (error as { code?: unknown }).code;
  return code === MULTER_FILE_TOO_LARGE;
}
