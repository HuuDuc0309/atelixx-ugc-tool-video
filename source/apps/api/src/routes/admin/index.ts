// Admin routes — skeleton for T-017 (contracts/05-rest-api-admin.md).
// Registered with prefix `/api/admin`. M1 has no real auth: `requireAdmin` is the no-op
// guard from contract 05, kept in one place for future hardening.
import type { FastifyPluginAsync, preHandlerHookHandler } from 'fastify';
import type { ApiContext } from '../../server.js';

/** Contract 05: no-op in M1 (the admin UI sits behind the operator's network). */
export const requireAdmin: preHandlerHookHandler = async () => {};

export function createAdminRoutes(_ctx: ApiContext): FastifyPluginAsync {
  return async (app) => {
    // T-017: /templates (+ /:slug), /templates/:slug/files, /files (tree/get/put/delete/
    // history/restore), /llm-models, /video-models, /generations (+ /:id), /credit/adjust.
    void app;
    void requireAdmin;
  };
}
