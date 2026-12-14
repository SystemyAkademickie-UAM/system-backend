import { HttpException } from '@nestjs/common';
import sharp from 'sharp';

import {
  ENTRY_IMAGE_MAX_DIMENSION,
  ENTRY_IMAGE_MAX_FRAMES,
  IMAGE_DIMENSIONS_TOO_LARGE_CODE,
  IMAGE_TOO_MANY_FRAMES_CODE,
  UNSUPPORTED_IMAGE_TYPE_CODE,
} from '../constants/image-optimizer-constants';
import { ImageOptimizerService } from './image-optimizer.service';

jest.setTimeout(30_000);

describe('ImageOptimizerService', () => {
  const optimizer = new ImageOptimizerService();

  it('re-encodes a PNG to a smaller WebP', async () => {
    const width = 320;
    const height = 240;
    const raw = Buffer.alloc(width * height * 3);
    for (let index = 0; index < width * height; index += 1) {
      raw[index * 3] = index % 256;
      raw[index * 3 + 1] = (index * 3) % 256;
      raw[index * 3 + 2] = (index * 7) % 256;
    }
    const png = await sharp(raw, { raw: { width, height, channels: 3 } })
      .png({ compressionLevel: 0 })
      .toBuffer();

    const optimized = await optimizer.optimize(png);
    const metadata = await sharp(optimized.buffer).metadata();

    expect(metadata.format).toBe('webp');
    expect(optimized.buffer.length).toBeLessThan(png.length);
    expect(optimized.width).toBe(width);
    expect(optimized.height).toBe(height);
  });

  it('shrinks a 4000×3000 image so the long side is at most 1600', async () => {
    const png = await sharp({
      create: { width: 4000, height: 3000, channels: 3, background: { r: 20, g: 40, b: 60 } },
    }).png().toBuffer();

    const optimized = await optimizer.optimize(png);

    expect(Math.max(optimized.width, optimized.height)).toBeLessThanOrEqual(ENTRY_IMAGE_MAX_DIMENSION);
    expect(optimized.width).toBe(ENTRY_IMAGE_MAX_DIMENSION);
    expect(optimized.height).toBe(1200);
  });

  it('applies EXIF orientation and strips metadata', async () => {
    const jpeg = await sharp({
      create: { width: 30, height: 10, channels: 3, background: 'red' },
    }).jpeg().withMetadata({ orientation: 6 }).toBuffer();
    const before = await sharp(jpeg).metadata();
    expect(before.orientation).toBe(6);
    expect(before.exif).toBeDefined();

    const optimized = await optimizer.optimize(jpeg);
    const after = await sharp(optimized.buffer).metadata();

    expect(optimized.width).toBe(10);
    expect(optimized.height).toBe(30);
    expect(after.orientation).toBeUndefined();
    expect(after.exif).toBeUndefined();
    expect(after.icc).toBeUndefined();
  });

  it('keeps an animated GIF animated as WebP', async () => {
    const gif = await animatedGif(2, 8, 6);
    const optimized = await optimizer.optimize(gif);
    const metadata = await sharp(optimized.buffer, { animated: true }).metadata();

    expect(metadata.format).toBe('webp');
    expect(metadata.pages).toBe(2);
    expect(optimized.width).toBe(8);
    expect(optimized.height).toBe(6);
  });

  it.each([
    ['svg', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>')],
    ['pdf', Buffer.from('%PDF-1.4\n%not-an-image')],
    ['garbage', Buffer.from('this is not an image')],
  ])('rejects %s bytes even when a client would name them .png', async (_label, bytes) => {
    await expectRejected(optimizer.optimize(bytes), 415, UNSUPPORTED_IMAGE_TYPE_CODE);
  });

  it('rejects an image over the pixel limit', async () => {
    const bomb = await sharp({
      create: { width: 7000, height: 6000, channels: 3, background: 'white' },
    }).png({ compressionLevel: 9 }).toBuffer();

    await expectRejected(optimizer.optimize(bomb), 422, IMAGE_DIMENSIONS_TOO_LARGE_CODE);
  });

  it('rejects an animation with more than 200 frames', async () => {
    const gif = await animatedGif(ENTRY_IMAGE_MAX_FRAMES + 1, 2, 2);
    const probed = await sharp(gif, { animated: true }).metadata();
    expect(probed.pages).toBe(ENTRY_IMAGE_MAX_FRAMES + 1);

    await expectRejected(optimizer.optimize(gif), 422, IMAGE_TOO_MANY_FRAMES_CODE);
  });
});

async function animatedGif(frames: number, width: number, height: number): Promise<Buffer> {
  const channels = 3;
  const raw = Buffer.alloc(width * height * channels * frames);
  for (let frame = 0; frame < frames; frame += 1) {
    const start = frame * width * height * channels;
    raw.fill(0, start, start + width * height * channels);
    for (let pixel = 0; pixel < width * height; pixel += 1) {
      const offset = start + pixel * channels;
      raw[offset] = (frame * 40) % 256;
      raw[offset + 1] = (255 - frame * 15) % 256;
      raw[offset + 2] = (frame * 90) % 256;
    }
  }
  return sharp(raw, {
    raw: { width, height: height * frames, channels, pageHeight: height },
  }).gif({ delay: Array(frames).fill(20), keepDuplicateFrames: true }).toBuffer();
}

async function expectRejected(pending: Promise<unknown>, status: number, code: string): Promise<void> {
  try {
    await pending;
    throw new Error(`expected HTTP ${status}`);
  } catch (error) {
    expect(error).toBeInstanceOf(HttpException);
    const httpError = error as HttpException;
    expect(httpError.getStatus()).toBe(status);
    expect(httpError.getResponse()).toMatchObject({ statusCode: status, code });
  }
}
