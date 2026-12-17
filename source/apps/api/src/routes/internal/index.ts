// Internal routes (agent-service → api) — contracts/06-internal-api.md.
// Registered with prefix `/internal`; every request must carry `X-Service-Token`.
import { SERVICE_TOKEN_HEADER, type RunEvent } from '@ugc/core';
import { emitEvent } from '@ugc/shared';
import type { FastifyPluginAsync, preHandlerHookHandler } from 'fastify';
import { createRunsService } from '../../services/runs.js';
import { isServiceTokenValid, unauthorizedError } from '../../server.js';
import type { ApiContext } from '../../server.js';
import { registerContextRoutes } from './context.js';
import { registerEventRoutes } from './events.js';
import { registerRunRoutes } from './runs.js';

/** Deny-by-default: valid `X-Service-Token` required on every /internal request. */
export function requireServiceToken(ctx: ApiContext): preHandlerHookHandler {
  return async (req) => {
    if (isServiceTokenValid(ctx.config.SERVICE_TOKEN, req.headers[SERVICE_TOKEN_HEADER])) return;
    throw unauthorizedError();
  };
}

export function createInternalRoutes(ctx: ApiContext): FastifyPluginAsync {
  const guard = requireServiceToken(ctx);
  const runs = createRunsService({
    repos: ctx.repos,
    workspace: ctx.workspace,
    emit: (input) => emitEvent({ repos: ctx.repos, redis: ctx.redis }, input) as Promise<RunEvent>,
    logger: {
      warn: (fields, message) => ctx.logger.warn(fields, message),
    },
  });

  return async (app) => {
    app.addHook('preHandler', guard);
    // T-014: context, run lifecycle, agent events.
    registerContextRoutes(app, runs);
    registerRunRoutes(app, runs);
    registerEventRoutes(app, runs);
    // T-015: POST /media/jobs, GET /media/jobs/:jobId.
  };
}
