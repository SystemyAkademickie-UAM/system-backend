import { ValidationPipe } from '@nestjs/common';

import { StatisticsOrganizationsQueryDto, StatisticsRequirementsQueryDto } from './statistics-query.dto';

describe('StatisticsRequirementsQueryDto', () => {
  const pipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    expectedType: StatisticsRequirementsQueryDto,
  });

  async function transform(query: Record<string, unknown>): Promise<unknown> {
    return pipe.transform(query, { type: 'query', metatype: StatisticsRequirementsQueryDto });
  }

  it('rejects an unknown query parameter', async () => {
    try {
      await transform({ foo: '1' });
      throw new Error('expected a bad request');
    } catch (err) {
      const body = (err as { getResponse?: () => { message?: string[] } }).getResponse?.();
      expect(JSON.stringify(body)).toContain('should not exist');
    }
  });

  it('rejects organization id 0', async () => {
    await expect(transform({ organizationId: '0' })).rejects.toThrow();
  });

  it('accepts a semester on its own', async () => {
    const actual = await transform({ semester: '2026Z' });

    expect(actual).toMatchObject({ semester: '2026Z' });
  });
});

describe('StatisticsOrganizationsQueryDto', () => {
  const pipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    expectedType: StatisticsOrganizationsQueryDto,
  });

  async function transform(query: Record<string, unknown>): Promise<StatisticsOrganizationsQueryDto> {
    return pipe.transform(query, { type: 'query', metatype: StatisticsOrganizationsQueryDto });
  }

  it('accepts 1 and 0 as booleans', async () => {
    const actual = await transform({ includeInactive: '1', includeInternal: '0' });

    expect(actual.includeInactive).toBe(true);
    expect(actual.includeInternal).toBe(false);
  });
});
