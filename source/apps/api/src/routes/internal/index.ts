// Internal routes (agent-service → api) — skeleton for T-014 (contracts/06-internal-api.md).
// Registered with prefix `/internal`; every request must carry `X-Service-Token`.
import { SERVICE_TOKEN_HEADER } from '@ugc/core';
import type { FastifyPluginAsync, preHandlerHookHandler } from 'fastify';
import { isServiceTokenValid, unauthorizedError } from '../../server.js';
import type { ApiContext } from '../../server.js';

/** Deny-by-default: valid `X-Service-Token` required on every /internal request. */
export function requireServiceToken(ctx: ApiContext): preHandlerHookHandler {
  return async (req) => {
    if (isServiceTokenValid(ctx.config.SERVICE_TOKEN, req.headers[SERVICE_TOKEN_HEADER])) return;
    throw unauthorizedError();
  };
}

export function createInternalRoutes(ctx: ApiContext): FastifyPluginAsync {
  const guard = requireServiceToken(ctx);
  return async (app) => {
    app.addHook('preHandler', guard);
    // T-014: GET /projects/:id/context, POST /runs/:runId/start|finish, POST /events.
    // T-015: POST /media/jobs, GET /media/jobs/:jobId.
    void app;
  };
}
