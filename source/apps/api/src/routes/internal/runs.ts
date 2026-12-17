// POST /internal/runs/:runId/start|finish (contracts/06-internal-api.md). Relative to the
// `/internal` prefix; the service token is checked by the plugin hook in ./index.ts.
import type { FastifyInstance } from 'fastify';
import type { RunsService } from '../../services/runs.js';

export function registerRunRoutes(app: FastifyInstance, runs: RunsService): void {
  app.post('/runs/:runId/start', async (req) => {
    const { runId } = req.params as { runId: string };
    await runs.startRun(runId, req.body);
    return { ok: true };
  });

  app.post('/runs/:runId/finish', async (req) => {
    const { runId } = req.params as { runId: string };
    await runs.finishRun(runId, req.body);
    return { ok: true };
  });
}
