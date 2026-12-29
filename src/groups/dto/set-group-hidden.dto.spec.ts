import { BadRequestException, ValidationPipe } from '@nestjs/common';

import { SetGroupHiddenDto } from './set-group-hidden.dto';

const validationPipe = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
});

async function transformAndValidate(payload: unknown): Promise<SetGroupHiddenDto> {
  return validationPipe.transform(payload, { type: 'body', metatype: SetGroupHiddenDto }) as Promise<SetGroupHiddenDto>;
}

describe('SetGroupHiddenDto validation', () => {
  it('accepts boolean true and false values', async () => {
    expect((await transformAndValidate({ hidden: true })).hidden).toBe(true);
    expect((await transformAndValidate({ hidden: false })).hidden).toBe(false);
    expect(await transformAndValidate({ hidden: true, auth: 'tok' })).toEqual({ hidden: true, auth: 'tok' });
  });

  it.each([
    {},
    { hidden: null },
    { hidden: 'true' },
    { hidden: 1 },
    { hidden: true, accountId: 99 },
  ])('rejects invalid payload %p', async (payload) => {
    await expect(transformAndValidate(payload)).rejects.toThrow(BadRequestException);
  });
});
