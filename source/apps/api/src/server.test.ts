// Error-handler, health and plugin-skeleton tests. No Mongo/Redis/MinIO — a stub context
// exercises the HTTP surface with the real Fastify instance (`app.inject()`).
import { AppError, TemplateSchema } from '@ugc/core';
import type { FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAdminRoutes } from './routes/admin/index.js';
import { createInternalRoutes } from './routes/internal/index.js';
import { createServer, isServiceTokenValid, type ApiContext } from './server.js';
import { createSseRoutes } from './sse/index.js';

function makeContext(overrides: Partial<ApiContext> = {}): ApiContext {
  return {
    config: {
      WEB_ORIGIN: 'http://localhost:3000',
      SERVICE_TOKEN: 'test-token',
    },
    logger: {
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
      debug: vi.fn(),
      fatal: vi.fn(),
      child: vi.fn(),
    },
    db: {
      command: vi.fn().mockResolvedValue({ ok: 1 }),
    },
    redis: {
      ping: vi.fn().mockResolvedValue('PONG'),
    },
    ...overrides,
  } as unknown as ApiContext;
}

const openApps: FastifyInstance[] = [];

/** Build the real server, optionally adding a probe route *before* it becomes ready. */
async function makeApp(
  ctx: ApiContext = makeContext(),
  addRoutes?: (app: FastifyInstance) => void,
): Promise<FastifyInstance> {
  const app = createServer(ctx);
  addRoutes?.(app);
  await app.ready();
  openApps.push(app);
  return app;
}

afterEach(async () => {
  await Promise.all(openApps.splice(0).map((app) => app.close()));
});

describe('GET /health', () => {
  it('returns 200 ok when mongo and redis respond', async () => {
    const app = await makeApp();
    const res = await app.inject({ method: 'GET', url: '/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ status: 'ok', checks: { mongo: 'ok', redis: 'ok' } });
  });

  it('returns 503 degraded when a dependency is down', async () => {
    const ctx = makeContext();
    (ctx.db.command as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('mongo down'));
    const res = await (await makeApp(ctx)).inject({ method: 'GET', url: '/health' });
    expect(res.statusCode).toBe(503);
    expect(res.json()).toMatchObject({ status: 'degraded', checks: { mongo: 'error', redis: 'ok' } });
  });
});

describe('error handler', () => {
  it('maps AppError to the standard body and status', async () => {
    const app = await makeApp(makeContext(), (instance) => {
      instance.get('/boom-apperror', async () => {
        throw new AppError('RATE_LIMITED', 'Từ từ thôi.', { retryAfterSec: 30, errors: ['r1'] });
      });
    });
    const res = await app.inject({ method: 'GET', url: '/boom-apperror' });
    expect(res.statusCode).toBe(429);
    expect(res.headers['retry-after']).toBe('30');
    expect(res.json()).toEqual({
      error: { code: 'RATE_LIMITED', message: 'Từ từ thôi.', retryAfterSec: 30, errors: ['r1'] },
    });
  });

  it('maps a ZodError thrown by a @ugc/core schema to 400 INVALID_PARAMS', async () => {
    const app = await makeApp(makeContext(), (instance) => {
      instance.get('/boom-zod', async () => {
        const parsed = TemplateSchema.safeParse({});
        if (!parsed.success) throw parsed.error;
        return parsed.data;
      });
    });
    const res = await app.inject({ method: 'GET', url: '/boom-zod' });
    expect(res.statusCode).toBe(400);
    const body = res.json();
    expect(body.error.code).toBe('INVALID_PARAMS');
    expect(body.error.errors.some((issue: string) => issue.includes('slug'))).toBe(true);
  });

  it('hides unknown errors behind a generic 500 INTERNAL', async () => {
    const app = await makeApp(makeContext(), (instance) => {
      instance.get('/boom-secret', async () => {
        throw new Error('SECRET_DB_PASSWORD=hunter2');
      });
    });
    const res = await app.inject({ method: 'GET', url: '/boom-secret' });
    expect(res.statusCode).toBe(500);
    const body = res.json();
    expect(body.error).toEqual({ code: 'INTERNAL', message: 'Có lỗi xảy ra, vui lòng thử lại sau.' });
    expect(res.body).not.toContain('hunter2');
    expect(res.body).not.toContain('stack');
  });

  it('maps Fastify built-in 4xx (JSON parse, not found) to the standard body', async () => {
    const app = await makeApp(makeContext(), (instance) => {
      instance.post('/echo', async (req) => req.body);
    });

    const badJson = await app.inject({
      method: 'POST',
      url: '/echo',
      payload: '{invalid',
      headers: { 'content-type': 'application/json' },
    });
    expect(badJson.statusCode).toBe(400);
    expect(badJson.json().error.code).toBe('INVALID_PARAMS');

    const missing = await app.inject({ method: 'GET', url: '/definitely-not-a-route' });
    expect(missing.statusCode).toBe(404);
    expect(missing.json().error.code).toBe('NOT_FOUND');
  });
});

describe('route plugin skeletons', () => {
  it('admin/sse plugins mount without touching server.ts', async () => {
    const ctx = makeContext();
    const app = await makeApp(ctx, (instance) => {
      // Same registration createServer performs — a route task only edits its own folder.
      // Public already has real routes from createServer (T-012), so it is not re-registered.
      instance.register(createSseRoutes(ctx), { prefix: '/api' });
      instance.register(createAdminRoutes(ctx), { prefix: '/api/admin' });
    });
    // Empty plugins: unknown paths under each prefix answer with the standard 404 body.
    for (const url of ['/api/nothing-yet', '/api/admin/nothing-yet']) {
      const res = await app.inject({ method: 'GET', url });
      expect(res.statusCode).toBe(404);
      expect(res.json().error.code).toBe('NOT_FOUND');
    }
  });

  it('internal plugin rejects requests without a valid X-Service-Token', async () => {
    const ctx = makeContext();
    const app = await makeApp(ctx, (instance) => {
      // createServer already mounts the internal plugin at /internal, so mount a second
      // instance under its own prefix to probe the hook without duplicate route paths.
      instance.register(
        async (scope) => {
          await createInternalRoutes(ctx)(scope, {});
          scope.get('/ping', async () => ({ ok: true }));
        },
        { prefix: '/internal-probe' },
      );
    });

    const missing = await app.inject({ method: 'GET', url: '/internal-probe/ping' });
    expect(missing.statusCode).toBe(401);
    expect(missing.json().error.code).toBe('UNAUTHORIZED');

    const wrong = await app.inject({
      method: 'GET',
      url: '/internal-probe/ping',
      headers: { 'x-service-token': 'nope' },
    });
    expect(wrong.statusCode).toBe(401);

    const ok = await app.inject({
      method: 'GET',
      url: '/internal-probe/ping',
      headers: { 'x-service-token': 'test-token' },
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.json()).toEqual({ ok: true });
  });

  it('compares the service token exactly', () => {
    expect(isServiceTokenValid('abc', 'abc')).toBe(true);
    expect(isServiceTokenValid('abc', 'abd')).toBe(false);
    expect(isServiceTokenValid('abc', 'ab')).toBe(false);
    expect(isServiceTokenValid('abc', undefined)).toBe(false);
    expect(isServiceTokenValid('abc', ['abc'])).toBe(false);
  });
});
