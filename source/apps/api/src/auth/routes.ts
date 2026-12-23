// Sign-in routes (T-933), registered under `/api`:
//   GET  /auth/google?app=web|admin&returnTo=/path   → 302 to Google
//   GET  /auth/google/callback                       → 302 back to the front-end (+ session cookie)
//   GET  /auth/me?app=web|admin                      → { user, credit } | 401
//   POST /auth/logout?app=web|admin                  → { ok: true } (deletes the session, clears the cookie)
import { AuthApiPaths, AuthAppSchema, AuthGoogleQuerySchema, AppError, type AuthMeRes } from '@ugc/core';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { ApiContext } from '../server.js';
import { LOGIN_REQUIRED_MESSAGE } from './guards.js';
import { createAuthRateLimiter } from './rate-limit.js';
import type { AuthRedirect, AuthService } from './service.js';
import { LOCAL_PRINCIPAL } from './types.js';

const PREFIX = '/api';
const strip = (path: string): string => path.slice(PREFIX.length);

function sendRedirect(reply: FastifyReply, redirect: AuthRedirect): FastifyReply {
  reply.header('set-cookie', redirect.setCookies);
  reply.header('cache-control', 'no-store');
  return reply.redirect(redirect.location, 302);
}

function appFromQuery(req: FastifyRequest): 'web' | 'admin' {
  const raw = (req.query as { app?: unknown } | undefined)?.app;
  if (raw === undefined) return 'web';
  const parsed = AuthAppSchema.safeParse(raw);
  if (!parsed.success) throw new AppError('INVALID_PARAMS', 'Thông tin chưa hợp lệ.');
  return parsed.data;
}

export function registerAuthRoutes(app: FastifyInstance, ctx: ApiContext, auth: AuthService): void {
  const limiter = createAuthRateLimiter(ctx.redis, {
    limit: 20,
    windowSec: 60,
    onError: (err) => ctx.logger.warn({ err }, 'auth rate limit unavailable (allowing)'),
  });
  const authRequired = auth.settings.required;

  app.get(strip(AuthApiPaths.google), async (req, reply) => {
    const parsed = AuthGoogleQuerySchema.safeParse(req.query ?? {});
    if (!parsed.success) throw new AppError('INVALID_PARAMS', 'Thông tin chưa hợp lệ.');
    const { app: target, returnTo } = parsed.data;
    if (!(await limiter.allow(`start:${req.ip}`))) return sendRedirect(reply, auth.errorRedirect(target, 'busy'));
    return sendRedirect(reply, auth.beginLogin({ app: target, returnTo }));
  });

  app.get(strip(AuthApiPaths.googleCallback), async (req, reply) => {
    const cookie = req.headers.cookie;
    if (!(await limiter.allow(`callback:${req.ip}`))) {
      return sendRedirect(reply, auth.errorRedirect(auth.appOfCallback(cookie), 'busy'));
    }
    const query = (req.query ?? {}) as Record<string, unknown>;
    return sendRedirect(reply, await auth.completeLogin({ query, cookieHeader: cookie }));
  });

  app.get(strip(AuthApiPaths.me), async (req, reply): Promise<AuthMeRes> => {
    const target = appFromQuery(req);
    reply.header('cache-control', 'no-store');
    const principal = authRequired ? await auth.authenticate(target, req.headers.cookie) : LOCAL_PRINCIPAL;
    if (!principal) throw new AppError('UNAUTHORIZED', LOGIN_REQUIRED_MESSAGE);
    return auth.describe(principal);
  });

  app.post(strip(AuthApiPaths.logout), async (req, reply) => {
    const target = appFromQuery(req);
    reply.header('set-cookie', await auth.logout(target, req.headers.cookie));
    reply.header('cache-control', 'no-store');
    return { ok: true as const };
  });
}
