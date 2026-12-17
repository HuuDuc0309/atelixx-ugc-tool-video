// Public routes — skeleton for T-012 (contracts/04-rest-api-public.md).
// Endpoints live in this folder; adding one never touches server.ts or bootstrap.ts.
// Registered with prefix `/api`, so paths here are relative (e.g. `/templates`).
import type { FastifyPluginAsync } from 'fastify';
import type { ApiContext } from '../../server.js';

export function createPublicRoutes(_ctx: ApiContext): FastifyPluginAsync {
  return async (app) => {
    // T-012: GET /templates, GET /templates/:slug/cover, POST /projects, GET /projects,
    // GET /projects/:id, POST /projects/:id/submit (multipart), GET /projects/:id/video,
    // GET /projects/:id/images/:imageId, GET /credit.
    void app;
  };
}
