// Fastify app factory (contracts/04-rest-api-public.md). Owns:
// - cors for WEB_ORIGIN + ADMIN_ORIGIN (admin is a separate origin since T-909), multipart (image uploads), `GET /health`
// - the single error handler: AppError → standard body + status, zod → 400 INVALID_PARAMS,
//   Fastify's own 4xx → standard body, anything else → 500 INTERNAL without leaking the stack
// - mounting the route plugins. Route tasks (T-012/013/014/017) add endpoints inside those
//   plugin folders and never touch this file.
import {
  AppError,
  ERROR_HTTP_STATUS,
  MAX_IMAGE_BYTES,
  REF_IMAGES_HARD_CEILING,
  SERVICE_TOKEN_HEADER,
  buildErrorBody,
  formatZodIssues,
  isAppError,
  type ErrorBody,
  type ErrorCode,
} from '@ugc/core';
import type { AgentRunJob, VideoComposeJob, VoiceGenerateJob } from '@ugc/core';
import type { getDb, Repositories } from '@ugc/db';
import type { Logger, RedisClient, Storage } from '@ugc/shared';
import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import type { Queue } from 'bullmq';

/** api does not depend on the mongodb package directly — borrow the handle type from @ugc/db. */
type Db = ReturnType<typeof getDb>;
import type { ApiConfig } from './config.js';
import { buildAuthService, createOriginGuard, originOf, registerAuthRoutes, type AuthService } from './auth/index.js';
import { createAdminRoutes } from './routes/admin/index.js';
import { createInternalRoutes } from './routes/internal/index.js';
import { createPublicRoutes } from './routes/public/index.js';
import { createSseRoutes } from './sse/index.js';
import type { ComposeService } from './services/compose.js';
import type { MediaVideoQueues } from './workers/video-queues.js';
import type { Workspace } from './workspace/index.js';

/** Everything a route plugin may need. Built once in bootstrap; passed to plugins as a closure. */
export type ApiContext = {
  config: ApiConfig;
  logger: Logger;
  db: Db;
  redis: RedisClient;
  storage: Storage;
  repos: Repositories;
  workspace: Workspace;
  queues: {
    /** Producer for `agent.run` (jobId = runId). T-012 enqueues here. */
    agentRun: Queue<AgentRunJob>;
    /** Producers for the per-model `media.video.<provider>.<model>` queues (jobId = generationId; T-921). */
    mediaVideo: MediaVideoQueues;
    /** Producer for `video.compose` (jobId = generationId; T-927). Absent in unit tests of other routes. */
    videoCompose?: Queue<VideoComposeJob>;
    /** Producer for `voice.generate` (jobId = audioId; T-928). Absent in unit tests of other routes. */
    voiceGenerate?: Queue<VoiceGenerateJob>;
  };
  /** T-927: voice + video join (built in bootstrap); absent = templates with a voice are not joined. */
  compose?: ComposeService;
  /** T-933: Google sign-in + sessions (built in bootstrap; `createServer` builds one when absent). */
  auth?: AuthService;
};

/** Route plugins receive the context and return the registration callback Fastify expects. */
export type ApiPlugin = (ctx: ApiContext) => (app: FastifyInstance) => Promise<void>;

export type HealthReport = {
  status: 'ok' | 'degraded';
  checks: { mongo: 'ok' | 'error'; redis: 'ok' | 'error' };
  uptimeSec: number;
};

const HEALTH_TIMEOUT_MS = 2_000;

/** Run `fn`, resolving 'ok' or rejecting after `ms`. */
async function within(ms: number, fn: () => Promise<unknown>): Promise<'ok'> {
  let timer: NodeJS.Timeout | undefined;
  try {
    await Promise.race([
      fn(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`timed out after ${ms}ms`)), ms);
        timer.unref?.();
      }),
    ]);
    return 'ok';
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** Mongo + Redis reachability for `GET /health` (docker healthcheck, T-025). Never throws. */
export async function checkHealth(ctx: Pick<ApiContext, 'db' | 'redis'>): Promise<HealthReport> {
  const [mongo, redis] = await Promise.allSettled([
    within(HEALTH_TIMEOUT_MS, () => ctx.db.command({ ping: 1 })),
    within(HEALTH_TIMEOUT_MS, () => ctx.redis.ping()),
  ]);
  const checks: HealthReport['checks'] = {
    mongo: mongo.status === 'fulfilled' ? 'ok' : 'error',
    redis: redis.status === 'fulfilled' ? 'ok' : 'error',
  };
  const ok = checks.mongo === 'ok' && checks.redis === 'ok';
  return {
    status: ok ? 'ok' : 'degraded',
    checks,
    uptimeSec: Math.round(process.uptime()),
  };
}

/** Structural check — api has no direct zod dependency, the errors come from @ugc/core schemas. */
function isZodError(err: unknown): boolean {
  if (typeof err !== 'object' || err === null) return false;
  const e = err as { name?: unknown; issues?: unknown };
  return e.name === 'ZodError' && Array.isArray(e.issues);
}

function sendError(reply: FastifyReply, status: number, body: ErrorBody): FastifyReply {
  const retryAfterSec = body.error.retryAfterSec;
  if (retryAfterSec !== undefined) reply.header('retry-after', String(retryAfterSec));
  return reply.status(status).send(body);
}

function sendCode(reply: FastifyReply, code: ErrorCode, extra: { errors?: string[] } = {}): FastifyReply {
  return sendError(reply, ERROR_HTTP_STATUS[code], buildErrorBody(code, undefined, extra));
}

/** Fastify/multipart errors carry `statusCode`; expose them as our standard body. */
function fastifyStatusCode(err: unknown): number | null {
  if (typeof err !== 'object' || err === null) return null;
  const code = (err as { statusCode?: unknown }).statusCode;
  return typeof code === 'number' && code >= 400 && code <= 599 ? code : null;
}

/**
 * CORS allow-list: the customer web origin plus the optional admin origin (T-909).
 * Trailing slashes are stripped and duplicates removed; a lone WEB_ORIGIN keeps the old behaviour.
 */
export function allowedOrigins(config: {
  WEB_ORIGIN: string;
  ADMIN_ORIGIN?: string | undefined;
  /** T-933: front-end URLs of the login redirects (origins are taken from them). */
  FRONTEND_URL?: string | undefined;
  ADMIN_FRONTEND_URL?: string | undefined;
}): string[] {
  const norm = (o: string): string => originOf(o.trim()) ?? o.trim().replace(/\/+$/, '');
  const list = [config.WEB_ORIGIN, config.ADMIN_ORIGIN, config.FRONTEND_URL, config.ADMIN_FRONTEND_URL]
    .filter((o): o is string => typeof o === 'string' && o.trim() !== '')
    .map(norm);
  return [...new Set(list)];
}

function requestLogFields(req: FastifyRequest): Record<string, unknown> {
  return { reqId: req.id, method: req.method, url: req.url };
}

export function createServer(baseCtx: ApiContext): FastifyInstance {
  // T-933: every route plugin reads the same auth service from the context.
  const ctx: ApiContext = baseCtx.auth ? baseCtx : { ...baseCtx, auth: buildAuthService(baseCtx) };
  const app: FastifyInstance = Fastify({
    // Logging goes through ctx.logger (pino from @ugc/shared) — api does not depend on pino.
    logger: false,
    bodyLimit: 2 * 1024 * 1024,
    // Media/images are proxied from MinIO by later tasks; no proxy trust needed in M1.
    trustProxy: false,
  });

  const origins = allowedOrigins(ctx.config);
  app.register(cors, {
    // Explicit origins only (never '*'): the session cookie is sent with credentials.
    origin: origins,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    // T-928: the admin voice preview names the model that really spoke in this header.
    exposedHeaders: ['x-voice-model'],
  });

  app.register(multipart, {
    limits: {
      fileSize: MAX_IMAGE_BYTES,
      // Reference images + an admin cover upload; the route validates the exact counts.
      files: REF_IMAGES_HARD_CEILING + 2,
      fields: 20,
    },
  });

  // T-933: CSRF — unsafe requests to /api/* must come from one of the front-ends.
  app.addHook('onRequest', createOriginGuard(origins));

  app.get('/health', async (_req, reply) => {
    const report = await checkHealth(ctx);
    return reply.status(report.status === 'ok' ? 200 : 503).send(report);
  });

  app.setErrorHandler((err, req, reply) => {
    if (isAppError(err)) {
      if (err.httpStatus >= 500) ctx.logger.error({ ...requestLogFields(req), err }, 'request failed');
      else ctx.logger.debug({ ...requestLogFields(req), code: err.code }, 'request rejected');
      return sendError(reply, err.httpStatus, err.toBody());
    }

    if (isZodError(err)) {
      ctx.logger.debug({ ...requestLogFields(req) }, 'request body failed validation');
      return sendCode(reply, 'INVALID_PARAMS', {
        errors: formatZodIssues(err as Parameters<typeof formatZodIssues>[0]),
      });
    }

    const status = fastifyStatusCode(err);
    if (status !== null && status < 500) {
      ctx.logger.debug({ ...requestLogFields(req), status, err }, 'request rejected');
      return sendCode(reply, status === 404 ? 'NOT_FOUND' : 'INVALID_PARAMS');
    }

    // Unknown failure: log the full error, answer with a generic body (no stack, no message).
    ctx.logger.error({ ...requestLogFields(req), err }, 'unhandled request error');
    return sendCode(reply, 'INTERNAL');
  });

  app.setNotFoundHandler((req, reply) => {
    ctx.logger.debug(requestLogFields(req), 'route not found');
    return sendCode(reply, 'NOT_FOUND');
  });

  // Prefixes per contracts: public/sse under /api, admin under /api/admin, internal under /internal.
  app.register(async (scope) => registerAuthRoutes(scope, ctx, ctx.auth!), { prefix: '/api' });
  app.register(createPublicRoutes(ctx), { prefix: '/api' });
  app.register(createSseRoutes(ctx), { prefix: '/api' });
  app.register(createAdminRoutes(ctx), { prefix: '/api/admin' });
  app.register(createInternalRoutes(ctx), { prefix: '/internal' });

  return app;
}

/** Shared guard used by route plugins that only the agent-service may call (contracts/06). */
export function isServiceTokenValid(expected: string, received: unknown): boolean {
  if (typeof received !== 'string' || received.length === 0) return false;
  // Constant-time-ish comparison without pulling crypto into every call site's types.
  if (received.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i += 1) {
    diff |= expected.charCodeAt(i) ^ received.charCodeAt(i);
  }
  return diff === 0;
}

/** Re-exported so plugins can build the 401 without importing core again. */
export function unauthorizedError(): AppError {
  return new AppError('UNAUTHORIZED');
}

export { SERVICE_TOKEN_HEADER };
