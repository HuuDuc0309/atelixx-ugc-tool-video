// POST /internal/media/jobs + GET /internal/media/jobs/:jobId (contracts/06-internal-api.md).
// Relative to the `/internal` prefix; the service token is checked by the plugin hook in
// ./index.ts. All checks and the credit movement live in `services/generations.ts`.
import type { FastifyInstance } from 'fastify';
import type { GenerationsService } from '../../services/generations.js';

export function registerMediaRoutes(app: FastifyInstance, generations: GenerationsService): void {
  app.post('/media/jobs', async (req, reply) => {
    const res = await generations.createMediaJob(req.body);
    return reply.status(202).send(res);
  });

  app.get('/media/jobs/:jobId', async (req) => {
    const { jobId } = req.params as { jobId: string };
    return generations.getMediaJob(jobId);
  });
}
