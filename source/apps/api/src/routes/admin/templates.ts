// Template endpoints (contracts/05): list (invalid ones included), create, template files.
import { MAX_IMAGE_BYTES } from '@ugc/core';
import type { FastifyInstance } from 'fastify';
import type { WorkspaceAdminService } from '../../services/workspace-admin.js';
import { readImageUpload } from './files.js';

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

  // T-936: example picture of one image slot (multipart `file`); both patch template.json.
  app.put('/templates/:slug/slots/:slotKey/example', async (req) => {
    const { slug, slotKey } = req.params as { slug: string; slotKey: string };
    return admin.setSlotExample(slug, slotKey, await readImageUpload(req, MAX_IMAGE_BYTES));
  });

  app.delete('/templates/:slug/slots/:slotKey/example', async (req) => {
    const { slug, slotKey } = req.params as { slug: string; slotKey: string };
    return admin.removeSlotExample(slug, slotKey);
  });

  app.get('/templates/:slug/files', async (req) => {
    const { slug } = req.params as { slug: string };
    return admin.listTemplateFiles(slug);
  });
}
