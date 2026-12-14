import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import sharp from 'sharp';

import {
  ENTRY_IMAGE_MAX_DIMENSION,
  ENTRY_IMAGE_MAX_FRAMES,
  ENTRY_IMAGE_MAX_INPUT_PIXELS,
  ENTRY_IMAGE_OPTIMIZER_CONCURRENCY,
  ENTRY_IMAGE_SHARP_CONCURRENCY,
  ENTRY_IMAGE_WEBP_EFFORT,
  ENTRY_IMAGE_WEBP_QUALITY,
  IMAGE_DIMENSIONS_TOO_LARGE_CODE,
  IMAGE_TOO_MANY_FRAMES_CODE,
  UNSUPPORTED_IMAGE_TYPE_CODE,
} from '../constants/image-optimizer-constants';

export type OptimizedEntryImage = {
  buffer: Buffer;
  width: number;
  height: number;
};

/**
 * Re-encodes lecturer entry images to a metadata-free WebP.
 * Banner bytes never pass through this encoder.
 */
@Injectable()
export class ImageOptimizerService {
  private activeOptimizations = 0;

  private readonly waitQueue: Array<() => void> = [];

  constructor() {
    sharp.concurrency(ENTRY_IMAGE_SHARP_CONCURRENCY);
  }

  /**
   * Reads width and height without rewriting the buffer.
   * Returns nulls when the buffer is not a decodable image.
   */
  async readDimensions(buffer: Buffer): Promise<{ width: number | null; height: number | null }> {
    try {
      const metadata = await sharp(buffer, {
        limitInputPixels: ENTRY_IMAGE_MAX_INPUT_PIXELS,
        pages: 1,
      }).metadata();
      return {
        width: metadata.width ?? null,
        height: metadata.height ?? null,
      };
    } catch {
      return { width: null, height: null };
    }
  }

  /**
   * Always re-encodes a PNG, JPEG, GIF, or WebP. The returned buffer is the stored file.
   */
  async optimize(buffer: Buffer): Promise<OptimizedEntryImage> {
    if (!isSupportedImage(buffer)) {
      throw unsupportedImageType();
    }
    await this.acquireSlot();
    try {
      return await this.encode(buffer);
    } finally {
      this.releaseSlot();
    }
  }

  private async encode(buffer: Buffer): Promise<OptimizedEntryImage> {
    const pages = await this.readFrameCount(buffer);
    if (pages > ENTRY_IMAGE_MAX_FRAMES) {
      throw tooManyFrames();
    }
    try {
      const encoded = await sharp(buffer, {
        animated: pages > 1,
        pages: pages > 1 ? pages : undefined,
        limitInputPixels: ENTRY_IMAGE_MAX_INPUT_PIXELS,
      })
        .rotate()
        .resize({
          width: ENTRY_IMAGE_MAX_DIMENSION,
          height: ENTRY_IMAGE_MAX_DIMENSION,
          fit: 'inside',
          withoutEnlargement: true,
        })
        .webp({ quality: ENTRY_IMAGE_WEBP_QUALITY, effort: ENTRY_IMAGE_WEBP_EFFORT })
        .toBuffer({ resolveWithObject: true });
      const height = pages > 1
        ? (encoded.info.pageHeight ?? Math.round(encoded.info.height / pages))
        : encoded.info.height;
      return {
        buffer: encoded.data,
        width: encoded.info.width,
        height,
      };
    } catch (error) {
      throw mapSharpFailure(error);
    }
  }

  private async readFrameCount(buffer: Buffer): Promise<number> {
    try {
      const metadata = await sharp(buffer, {
        animated: true,
        limitInputPixels: ENTRY_IMAGE_MAX_INPUT_PIXELS,
      }).metadata();
      return metadata.pages ?? 1;
    } catch (error) {
      throw mapSharpFailure(error);
    }
  }

  private async acquireSlot(): Promise<void> {
    if (this.activeOptimizations < ENTRY_IMAGE_OPTIMIZER_CONCURRENCY) {
      this.activeOptimizations += 1;
      return;
    }
    await new Promise<void>((resolve) => {
      this.waitQueue.push(resolve);
    });
  }

  private releaseSlot(): void {
    this.activeOptimizations -= 1;
    const next = this.waitQueue.shift();
    if (next) {
      this.activeOptimizations += 1;
      next();
    }
  }
}

function isSupportedImage(buffer: Buffer): boolean {
  if (buffer.length >= 8 && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
    return true;
  }
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return true;
  }
  if (buffer.length >= 6 && buffer[0] === 0x47 && buffer[1] === 0x49 && buffer[2] === 0x46) {
    return true;
  }
  return buffer.length >= 12
    && buffer[0] === 0x52
    && buffer[1] === 0x49
    && buffer[2] === 0x46
    && buffer[3] === 0x46
    && buffer[8] === 0x57
    && buffer[9] === 0x45
    && buffer[10] === 0x42
    && buffer[11] === 0x50;
}

function unsupportedImageType(): HttpException {
  return new HttpException(
    { statusCode: HttpStatus.UNSUPPORTED_MEDIA_TYPE, code: UNSUPPORTED_IMAGE_TYPE_CODE },
    HttpStatus.UNSUPPORTED_MEDIA_TYPE,
  );
}

function tooManyFrames(): HttpException {
  return new HttpException(
    { statusCode: HttpStatus.UNPROCESSABLE_ENTITY, code: IMAGE_TOO_MANY_FRAMES_CODE },
    HttpStatus.UNPROCESSABLE_ENTITY,
  );
}

function imageDimensionsTooLarge(): HttpException {
  return new HttpException(
    { statusCode: HttpStatus.UNPROCESSABLE_ENTITY, code: IMAGE_DIMENSIONS_TOO_LARGE_CODE },
    HttpStatus.UNPROCESSABLE_ENTITY,
  );
}

function mapSharpFailure(error: unknown): HttpException {
  const message = error instanceof Error ? error.message : '';
  if (message.includes('pixel limit')) {
    return imageDimensionsTooLarge();
  }
  if (
    message.includes('unsupported image')
    || message.includes('corrupt header')
    || message.includes('bad page number')
  ) {
    return unsupportedImageType();
  }
  if (error instanceof HttpException) {
    return error;
  }
  throw error;
}
