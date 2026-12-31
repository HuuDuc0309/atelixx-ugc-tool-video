// Credit (contracts/05): read a wallet + adjust it. +amount → ledger refund, -amount → ledger deduct.
// T-933: `GET` added because the admin session cannot use the customer `GET /api/credit`.
import type { FastifyInstance } from 'fastify';
import type { WorkspaceAdminService } from '../../services/workspace-admin.js';

export function registerCreditRoutes(app: FastifyInstance, admin: WorkspaceAdminService): void {
  app.get('/credit', async (req) => {
    const accountId = (req.query as { accountId?: unknown } | undefined)?.accountId;
    return admin.getCredit(typeof accountId === 'string' && accountId !== '' ? accountId : undefined);
  });
  app.get('/credit/users', async () => admin.listCreditUsers());
  app.post('/credit/add', async (req) => admin.addCredit(req.body));
  app.post('/credit/adjust', async (req) => admin.adjustCredit(req.body));
}
