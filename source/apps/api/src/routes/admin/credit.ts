// Credit adjust (contracts/05, M1 minimal): +amount → ledger refund, -amount → ledger deduct.
import type { FastifyInstance } from 'fastify';
import type { WorkspaceAdminService } from '../../services/workspace-admin.js';

export function registerCreditRoutes(app: FastifyInstance, admin: WorkspaceAdminService): void {
  app.post('/credit/adjust', async (req) => admin.adjustCredit(req.body));
}
