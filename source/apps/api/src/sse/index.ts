// SSE gateway — skeleton for T-013 (contracts/08-events-sse.md).
// Registered with prefix `/api`. T-013 adds GET `/projects/:id/events`: subscribe Redis
// `project:<id>` first, replay `run_events` with seq > Last-Event-ID|?after=, stream
// realtime (drop seq <= maxSent), heartbeat `: ping`, unsubscribe on close.
import type { FastifyPluginAsync } from 'fastify';
import type { ApiContext } from '../server.js';

export function createSseRoutes(_ctx: ApiContext): FastifyPluginAsync {
  return async (app) => {
    void app;
  };
}
