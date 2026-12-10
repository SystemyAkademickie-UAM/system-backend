import type { NextFunction, Request, Response } from 'express';

import { HttpTrafficLoggerMiddleware } from './http-traffic-logger.middleware';

describe('HttpTrafficLoggerMiddleware', () => {
  let middleware: HttpTrafficLoggerMiddleware;
  let logStore: { appendLine: jest.Mock };
  let sessionService: { resolveSubjectFromRequest: jest.Mock };

  beforeEach(() => {
    logStore = { appendLine: jest.fn() };
    sessionService = { resolveSubjectFromRequest: jest.fn() };
    middleware = new HttpTrafficLoggerMiddleware(logStore as any, sessionService as any);
  });

  function createMockContext(url: string, statusCode = 200) {
    const finishListeners: (() => void)[] = [];
    const req = {
      url,
      originalUrl: url,
      method: 'GET',
      headers: { 'x-forwarded-for': '192.168.1.100' },
      socket: { remoteAddress: '127.0.0.1' },
    } as unknown as Request;

    const res = {
      statusCode,
      on: jest.fn((event: string, callback: () => void) => {
        if (event === 'finish') {
          finishListeners.push(callback);
        }
      }),
      once: jest.fn(),
    } as unknown as Response;

    const next: NextFunction = jest.fn();

    const triggerFinish = async () => {
      for (const listener of finishListeners) {
        listener();
      }
      // allow async microtasks inside finish handler to settle
      await new Promise((resolve) => setImmediate(resolve));
    };

    return { req, res, next, triggerFinish };
  }

  it('skips logging for static assets and client-logs', async () => {
    const { req, res, next, triggerFinish } = createMockContext('/api/assets/banners/1.png');

    middleware.use(req, res, next);
    expect(next).toHaveBeenCalled();

    await triggerFinish();
    expect(logStore.appendLine).not.toHaveBeenCalled();
  });

  it('logs regular request with organization tag and user info on finish', async () => {
    sessionService.resolveSubjectFromRequest.mockResolvedValue({
      userId: 5,
      activeRole: 'student',
      organizationId: 2,
    });

    const { req, res, next, triggerFinish } = createMockContext('/api/groups', 200);

    middleware.use(req, res, next);
    expect(next).toHaveBeenCalled();

    await triggerFinish();

    expect(logStore.appendLine).toHaveBeenCalledWith(
      'log',
      'HTTP',
      expect.stringContaining('[org:2] GET /api/groups 200'),
    );
    expect(logStore.appendLine).toHaveBeenCalledWith(
      'log',
      'HTTP',
      expect.stringContaining('user:5 role:student ip:192.168.1.100'),
    );
  });

  it('redacts sensitive query parameters in URL', async () => {
    sessionService.resolveSubjectFromRequest.mockResolvedValue(null);

    const { req, res, next, triggerFinish } = createMockContext(
      '/api/auth/magic-link?token=verysecret123&foo=bar',
      200,
    );

    middleware.use(req, res, next);
    await triggerFinish();

    expect(logStore.appendLine).toHaveBeenCalledWith(
      'log',
      'HTTP',
      expect.not.stringContaining('verysecret123'),
    );
    expect(logStore.appendLine).toHaveBeenCalledWith(
      'log',
      'HTTP',
      expect.stringContaining('token=[REDACTED]'),
    );
  });

  it('records error level for 500 status code and warn for 400', async () => {
    sessionService.resolveSubjectFromRequest.mockResolvedValue({
      userId: 1,
      activeRole: 'super',
      organizationId: null,
    });

    const context500 = createMockContext('/api/admin/error', 500);
    middleware.use(context500.req, context500.res, context500.next);
    await context500.triggerFinish();

    expect(logStore.appendLine).toHaveBeenCalledWith(
      'error',
      'HTTP',
      expect.stringContaining('[org:system] GET /api/admin/error 500'),
    );

    const context404 = createMockContext('/api/not-found', 404);
    middleware.use(context404.req, context404.res, context404.next);
    await context404.triggerFinish();

    expect(logStore.appendLine).toHaveBeenCalledWith(
      'warn',
      'HTTP',
      expect.stringContaining('404'),
    );
  });

  it('records the request in the collector and closes the in-flight count once', async () => {
    const metrics = { requestStarted: jest.fn(), requestFinished: jest.fn(), recordRequest: jest.fn() };
    const measured = new HttpTrafficLoggerMiddleware(
      logStore as never,
      sessionService as never,
      metrics as never,
    );
    sessionService.resolveSubjectFromRequest.mockResolvedValue({
      userId: 5,
      activeRole: 'student',
      organizationId: 2,
    });
    const context = createMockContext('/api/groups', 200);
    const closeListeners: Array<() => void> = [];
    (context.res.once as jest.Mock).mockImplementation((event: string, callback: () => void) => {
      if (event === 'close') {
        closeListeners.push(callback);
      }
    });

    measured.use(context.req, context.res, context.next);
    await context.triggerFinish();
    closeListeners[0]?.();

    expect(context.res.once).toHaveBeenCalledWith('close', expect.any(Function));
    expect(metrics.requestStarted).toHaveBeenCalledTimes(1);
    expect(metrics.recordRequest).toHaveBeenCalledWith(expect.objectContaining({
      userId: 5,
      organizationId: 2,
      role: 'student',
      statusCode: 200,
      requestUrl: '/api/groups',
    }));
    expect(metrics.requestFinished).toHaveBeenCalledTimes(1);
  });

  it('does not count statistics traffic as in flight', async () => {
    const metrics = { requestStarted: jest.fn(), requestFinished: jest.fn(), recordRequest: jest.fn() };
    const measured = new HttpTrafficLoggerMiddleware(
      logStore as never,
      sessionService as never,
      metrics as never,
    );
    const context = createMockContext('/api/admin/statistics/requirements?semester=2026Z', 200);

    measured.use(context.req, context.res, context.next);
    await context.triggerFinish();

    expect(metrics.requestStarted).not.toHaveBeenCalled();
    expect(context.res.once).not.toHaveBeenCalled();
    expect(metrics.recordRequest).toHaveBeenCalledWith(expect.objectContaining({
      requestUrl: '/api/admin/statistics/requirements?semester=2026Z',
    }));
  });
});
