// Template endpoints (contracts/05): list (invalid ones included), create, template files.
import type { FastifyInstance } from 'fastify';
import type { WorkspaceAdminService } from '../../services/workspace-admin.js';

export function registerTemplateRoutes(app: FastifyInstance, admin: WorkspaceAdminService): void {
  app.get('/templates', async () => admin.listTemplates());

  app.post('/templates', async (req, reply) => {
    const result = await admin.createTemplate(req.body);
    return reply.status(201).send(result);
  });

  // T-916: body `{ confirmSlug }` must equal `:slug`; 409 while a project/run of it is in flight.
  app.delete('/templates/:slug', async (req) => {
    const { slug } = req.params as { slug: string };
    return admin.deleteTemplate(slug, req.body);
  });

  app.get('/templates/:slug/files', async (req) => {
    const { slug } = req.params as { slug: string };
    return admin.listTemplateFiles(slug);
  });
}
