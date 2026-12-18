// Admin routes (contracts/05-rest-api-admin.md). Registered with prefix `/api/admin`.
// M1 has no real auth: `requireAdmin` is the no-op guard from contract 05, kept in one place
// for future hardening. All filesystem logic lives in `services/workspace-admin.ts`.
import type { FastifyPluginAsync, preHandlerHookHandler } from 'fastify';
import { listVideoModels } from '@ugc/providers';
import type { ApiContext } from '../../server.js';
import { createWorkspaceAdmin } from '../../services/workspace-admin.js';
import { registerCreditRoutes } from './credit.js';
import { registerFileRoutes } from './files.js';
import { registerGenerationRoutes } from './generations.js';
import { registerModelRoutes } from './models.js';
import { registerTemplateRoutes } from './templates.js';

/** Contract 05: no-op in M1 (the admin UI sits behind the operator's network). */
export const requireAdmin: preHandlerHookHandler = async () => {};

export function createAdminRoutes(ctx: ApiContext): FastifyPluginAsync {
  const admin = createWorkspaceAdmin({
    workspace: ctx.workspace,
    repos: ctx.repos,
    // Internal credit rates come from the parsed api config (env VIDEO_PRICING).
    listVideoModels: () => listVideoModels(ctx.config.VIDEO_PRICING),
    router: {
      baseUrl: ctx.config.ROUTER_INTERNAL_URL,
      apiKey: ctx.config.ROUTER_API_KEY,
    },
    logger: {
      warn: (fields, message) => ctx.logger.warn(fields, message),
    },
  });

  return async (app) => {
    app.addHook('preHandler', requireAdmin);
    registerTemplateRoutes(app, admin);
    registerFileRoutes(app, admin);
    registerModelRoutes(app, admin);
    registerGenerationRoutes(app, admin);
    registerCreditRoutes(app, admin);
  };
}
