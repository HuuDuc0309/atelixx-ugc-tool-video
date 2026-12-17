// GET /internal/projects/:id/context (contracts/06-internal-api.md). Relative to the
// `/internal` prefix; the service token is checked by the plugin hook in ./index.ts.
import type { FastifyInstance } from 'fastify';
import type { RunsService } from '../../services/runs.js';

export function registerContextRoutes(app: FastifyInstance, runs: RunsService): void {
  app.get('/projects/:id/context', async (req) => {
    const { id } = req.params as { id: string };
    return runs.getProjectContext(id);
  });
}
