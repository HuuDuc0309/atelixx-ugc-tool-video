// Model dropdowns (contracts/05): 9router LLM proxy + video adapters with `configured`.
import type { FastifyInstance } from 'fastify';
import type { WorkspaceAdminService } from '../../services/workspace-admin.js';

export function registerModelRoutes(app: FastifyInstance, admin: WorkspaceAdminService): void {
  app.get('/llm-models', async () => admin.listLlmModels());
  app.get('/video-models', async () => admin.listVideoModels());
}
