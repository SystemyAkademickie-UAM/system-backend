import { BadRequestException, ValidationPipe } from '@nestjs/common';

import { CreateJoinTokenDto } from './create-join-token.dto';

const validationPipe = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
});

function transform(payload: unknown): Promise<CreateJoinTokenDto> {
  return validationPipe.transform(payload, {
    type: 'body',
    metatype: CreateJoinTokenDto,
  }) as Promise<CreateJoinTokenDto>;
}

describe('CreateJoinTokenDto', () => {
  it('accepts omitted ttl, explicit null, and in-range integers', async () => {
    const omitted = await transform({});
    expect(omitted.ttlMinutes).toBeUndefined();
    await expect(transform({ ttlMinutes: null })).resolves.toMatchObject({ ttlMinutes: null });
    await expect(transform({ ttlMinutes: 5 })).resolves.toMatchObject({ ttlMinutes: 5 });
    await expect(transform({ ttlMinutes: 1440 })).resolves.toMatchObject({ ttlMinutes: 1440 });
    await expect(transform({ ttlMinutes: 4320 })).resolves.toMatchObject({ ttlMinutes: 4320 });
    await expect(transform({ ttlMinutes: 525600 })).resolves.toMatchObject({ ttlMinutes: 525600 });
    await expect(transform({ maxUses: null, label: 'Lab' })).resolves.toMatchObject({
      maxUses: null,
      label: 'Lab',
    });
  });

  it.each([0, 4, 525601, '60', 1.5])('rejects ttlMinutes %p', async (ttlMinutes) => {
    await expect(transform({ ttlMinutes })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects a non-integer maxUses', async () => {
    await expect(transform({ maxUses: 0 })).rejects.toBeInstanceOf(BadRequestException);
    await expect(transform({ maxUses: 1.5 })).rejects.toBeInstanceOf(BadRequestException);
  });
});
