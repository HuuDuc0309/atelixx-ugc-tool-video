// Generation log (contracts/05): filters + cursor, and the full detail (prompt, inputs, video).
import type { FastifyInstance } from 'fastify';
import type { WorkspaceAdminService } from '../../services/workspace-admin.js';

export function registerGenerationRoutes(app: FastifyInstance, admin: WorkspaceAdminService): void {
  app.get('/generations', async (req) => admin.listGenerations(req.query));

  app.get('/generations/:id', async (req) => {
    const { id } = req.params as { id: string };
    return admin.getGeneration(id);
  });
}
