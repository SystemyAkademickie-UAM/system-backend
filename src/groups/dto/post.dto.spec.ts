import { BadRequestException, ValidationPipe } from '@nestjs/common';

import { POST_CONTENT_MAX_LENGTH, POST_TITLE_MAX_LENGTH } from '../../constants/post-constants';
import { CreatePostDto } from './create-post.dto';
import { UpdatePostDto } from './update-post.dto';

const validationPipe = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
});

function transformCreate(payload: unknown): Promise<CreatePostDto> {
  return validationPipe.transform(payload, {
    type: 'body',
    metatype: CreatePostDto,
  }) as Promise<CreatePostDto>;
}

function transformUpdate(payload: unknown): Promise<UpdatePostDto> {
  return validationPipe.transform(payload, {
    type: 'body',
    metatype: UpdatePostDto,
  }) as Promise<UpdatePostDto>;
}

describe('CreatePostDto', () => {
  it('accepts title and content at the maximum length', async () => {
    const dto = await transformCreate({
      title: 'a'.repeat(POST_TITLE_MAX_LENGTH),
      content: 'b'.repeat(POST_CONTENT_MAX_LENGTH),
    });

    expect(dto.title).toHaveLength(POST_TITLE_MAX_LENGTH);
    expect(dto.content).toHaveLength(POST_CONTENT_MAX_LENGTH);
  });

  it('rejects title and content that exceed the maximum length', async () => {
    await expect(
      transformCreate({
        title: 'a'.repeat(POST_TITLE_MAX_LENGTH + 1),
        content: 'ok',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    await expect(
      transformCreate({
        title: 'ok',
        content: 'b'.repeat(POST_CONTENT_MAX_LENGTH + 1),
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('strips NUL characters from content before the length check', async () => {
    const dto = await transformCreate({
      title: 'Title',
      content: `${'a'.repeat(POST_CONTENT_MAX_LENGTH - 1)}\u0000b`,
    });

    expect(dto.content).toBe(`${'a'.repeat(POST_CONTENT_MAX_LENGTH - 1)}b`);
    expect(dto.content.includes('\u0000')).toBe(false);
  });

  it('rejects whitespace-only title and content', async () => {
    await expect(transformCreate({ title: '   \t', content: 'hello' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(
      transformCreate({ title: 'hello', content: ' \u0000 \n\t ' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('UpdatePostDto', () => {
  it('rejects title and content that exceed the maximum length', async () => {
    await expect(
      transformUpdate({ title: 'a'.repeat(POST_TITLE_MAX_LENGTH + 1) }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      transformUpdate({ content: 'b'.repeat(POST_CONTENT_MAX_LENGTH + 1) }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('strips NUL characters from content and leaves omitted fields unset', async () => {
    const omitted = await transformUpdate({});
    expect(omitted.title).toBeUndefined();
    expect(omitted.content).toBeUndefined();

    const stripped = await transformUpdate({ content: 'hel\u0000lo' });
    expect(stripped.content).toBe('hello');
  });
});
