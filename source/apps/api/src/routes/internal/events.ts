// POST /internal/events (contracts/06-internal-api.md): the only way agent-service writes
// run events (one seq allocator). Relative to the `/internal` prefix; the service token is
// checked by the plugin hook in ./index.ts.
import type { FastifyInstance } from 'fastify';
import type { RunsService } from '../../services/runs.js';

export function registerEventRoutes(app: FastifyInstance, runs: RunsService): void {
  app.post('/events', async (req, reply) => {
    await runs.emitInternalEvent(req.body);
    return reply.status(204).send();
  });
}
