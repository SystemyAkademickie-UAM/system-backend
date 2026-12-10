import { DataSource } from 'typeorm';

import { REQUEST_METRICS_BUCKET_MS, REQUEST_METRICS_MAX_PENDING_KEYS } from '../../constants/statistics-constants';
import { RequestMetricsService } from './request-metrics.service';

describe('RequestMetricsService', () => {
  const at = Date.parse('2026-12-02T10:00:10.000Z');

  function createService(transaction: jest.Mock): RequestMetricsService {
    const dataSource = { transaction, query: jest.fn() };
    return new RequestMetricsService(dataSource as unknown as DataSource);
  }

  function record(service: RequestMetricsService, durationMs: number, userId: number): void {
    service.recordRequest({
      method: 'GET',
      route: '/api/groups/:groupId',
      statusCode: 200,
      durationMs,
      userId,
      organizationId: 11,
      role: 'student',
      at,
    });
  }

  it('counts histogram edges and skips statistics and preflight traffic', async () => {
    const queries: Array<{ sql: string; params: unknown[] }> = [];
    const service = createService(jest.fn(async (work: (manager: { query: jest.Mock }) => Promise<void>) => {
      await work({
        query: jest.fn(async (sql: string, params: unknown[]) => {
          queries.push({ sql, params });
        }),
      });
    }));
    for (const durationMs of [50, 100, 250, 500, 1000, 2000, 2001]) {
      record(service, durationMs, 1);
    }
    service.recordRequest({
      method: 'OPTIONS',
      route: '/api/groups',
      statusCode: 204,
      durationMs: 1,
      userId: 1,
      organizationId: 11,
      role: 'student',
      at,
    });
    service.recordRequest({
      method: 'GET',
      route: '/api/admin/statistics/requirements',
      statusCode: 200,
      durationMs: 1,
      userId: 1,
      organizationId: 11,
      role: 'super',
      at,
    });
    service.requestStarted(at);
    service.requestStarted(at);

    await service.flush();

    const httpInsert = queries.find((query) => query.sql.includes('http_request_stats'));
    expect(httpInsert).toBeDefined();
    const row = httpInsert?.params ?? [];
    expect(row[4]).toBe(7);
    expect(row[9]).toBe(1);
    expect(row[10]).toBe(1);
    expect(row[11]).toBe(1);
    expect(row[12]).toBe(1);
    expect(row[13]).toBe(1);
    expect(row[14]).toBe(1);
    expect(row[15]).toBe(1);
    expect(row[7]).toBe(2);
    expect(row[8]).toBe(1);
    expect(row[0]).toBe(new Date(Math.floor(at / REQUEST_METRICS_BUCKET_MS) * REQUEST_METRICS_BUCKET_MS).toISOString());
  });

  it('puts the snapshot back when the flush fails and writes it once on the next flush', async () => {
    let shouldFail = true;
    const written: unknown[][] = [];
    const service = createService(jest.fn(async (work: (manager: { query: jest.Mock }) => Promise<void>) => {
      if (shouldFail) {
        throw new Error('database down');
      }
      await work({
        query: jest.fn(async (_sql: string, params: unknown[]) => {
          written.push(params);
        }),
      });
    }));
    record(service, 10, 4);

    await service.flush();
    shouldFail = false;
    await service.flush();

    const httpRow = written.find((params) => params.length > 10);
    expect(httpRow?.[4]).toBe(1);
  });

  it('refuses a new route when the pending cap is full and still counts an existing route', async () => {
    const written: unknown[][] = [];
    const service = createService(jest.fn(async (work: (manager: { query: jest.Mock }) => Promise<void>) => {
      await work({
        query: jest.fn(async (_sql: string, params: unknown[]) => {
          written.push(params);
        }),
      });
    }));
    for (let index = 0; index < REQUEST_METRICS_MAX_PENDING_KEYS; index += 1) {
      service.recordRequest({
        method: 'GET',
        route: `/api/item/${index}`,
        statusCode: 200,
        durationMs: 1,
        userId: null,
        organizationId: null,
        role: null,
        at,
      });
    }
    service.recordRequest({
      method: 'GET',
      route: '/api/item/0',
      statusCode: 200,
      durationMs: 1,
      userId: null,
      organizationId: null,
      role: null,
      at,
    });
    service.recordRequest({
      method: 'GET',
      route: '/api/item/extra',
      statusCode: 200,
      durationMs: 1,
      userId: null,
      organizationId: null,
      role: null,
      at,
    });

    await service.flush();

    const flat = written.flat();
    const firstRouteIndex = flat.indexOf('/api/item/0');
    expect(flat[firstRouteIndex + 2]).toBe(2);
    expect(flat).not.toContain('/api/item/extra');
  });

  it('skips a statistics URL even when the stored route label is unmatched', async () => {
    const transaction = jest.fn();
    const service = createService(transaction);
    service.recordRequest({
      method: 'GET',
      route: 'unmatched',
      requestUrl: '/api/admin/statistics/requirements?semester=2026Z',
      statusCode: 200,
      durationMs: 4,
      userId: 1,
      organizationId: 1,
      role: 'super',
      at,
    });

    await service.flush();

    expect(transaction).not.toHaveBeenCalled();
  });

  it('keeps the highest in-flight count and does not go below zero', async () => {
    const written: unknown[][] = [];
    const service = createService(jest.fn(async (work: (manager: { query: jest.Mock }) => Promise<void>) => {
      await work({
        query: jest.fn(async (_sql: string, params: unknown[]) => {
          written.push(params);
        }),
      });
    }));

    service.requestStarted(at);
    service.requestFinished();
    service.requestFinished();
    record(service, 10, 4);
    await service.flush();

    expect(written[0]?.[7]).toBe(1);
  });
});
