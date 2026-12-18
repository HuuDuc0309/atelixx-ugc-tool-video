// Admin debug E2E (T-911, contracts/05). Registered under `/api/admin`, behind `requireAdmin`
// (no-op in M1, the real guard in M3+). Nothing here is reachable from the public API.
//
//   POST /debug/runs                 create + submit a debug project → { projectId, runId }
//   GET  /debug/runs/:runId          project/run/generation status
//   GET  /debug/runs/:runId/events   stored timeline
//   GET  /debug/runs/:runId/stream   SSE timeline (replay then live)
import type { DebugEvent } from '@ugc/core';
import type { Storage } from '@ugc/shared';
import type { FastifyInstance } from 'fastify';
import type { AdminDebugService } from '../../services/admin-debug.js';
import { sendStorageObject } from '../public/media.js';

/** Same write surface as the customer SSE (contract 08), bounded for slow admin clients. */
const MAX_PENDING_BYTES = 1024 * 1024;
const HEARTBEAT_FRAME = ': ping\n\n';
const HEARTBEAT_MS = 15_000;

function sseFrame(event: DebugEvent): string {
  return `id: ${event.seq}\nevent: debug\ndata: ${JSON.stringify(event)}\n\n`;
}

export function registerDebugRoutes(
  app: FastifyInstance,
  debug: AdminDebugService,
  deps: {
    storage: Pick<Storage, 'getObject' | 'getRange'>;
    logger: { warn(fields: Record<string, unknown>, message: string): void; error(fields: Record<string, unknown>, message: string): void };
  },
): void {
  const { storage, logger } = deps;

  app.post('/debug/runs', async (req, reply) => {
    const result = await debug.createRun(req.body);
    return reply.status(201).send(result);
  });

  app.get('/debug/runs/:runId', async (req) => {
    const { runId } = req.params as { runId: string };
    return debug.getStatus(runId);
  });

  // The public `/api/projects/:id/video` hides a debug project (T-911), so the admin screen
  // streams the same object here. Range supported so <video> can seek.
  app.get('/debug/runs/:runId/video', async (req, reply) => {
    const { runId } = req.params as { runId: string };
    const video = await debug.getVideo(runId);
    return sendStorageObject(reply, storage, video, req.headers.range);
  });

  app.get('/debug/runs/:runId/events', async (req) => {
    const { runId } = req.params as { runId: string };
    return debug.listEvents(runId);
  });

  app.get('/debug/runs/:runId/stream', async (req, reply) => {
    const { runId } = req.params as { runId: string };
    // Validate the run before hijacking the response.
    const { events } = await debug.listEvents(runId);

    reply.hijack();
    for (const [name, value] of Object.entries(reply.getHeaders())) {
      if (value !== undefined) reply.raw.setHeader(name, value);
    }
    reply.raw.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
    });
    reply.raw.flushHeaders();

    let closed = false;
    let maxSent = 0;
    const write = (event: DebugEvent): void => {
      if (closed || event.seq <= maxSent) return;
      if (reply.raw.destroyed || reply.raw.writableEnded) return;
      if (reply.raw.writableLength > MAX_PENDING_BYTES) {
        reply.raw.destroy();
        return;
      }
      maxSent = event.seq;
      reply.raw.write(sseFrame(event));
    };

    // Subscribe BEFORE replaying so nothing published in between is lost.
    let subscription: { close(): Promise<void> } | null = null;
    const heartbeat = setInterval(() => {
      if (!closed && !reply.raw.destroyed) reply.raw.write(HEARTBEAT_FRAME);
    }, HEARTBEAT_MS);
    heartbeat.unref?.();

    const cleanup = async (): Promise<void> => {
      if (closed) return;
      closed = true;
      clearInterval(heartbeat);
      const sub = subscription;
      subscription = null;
      if (sub) await sub.close().catch(() => undefined);
    };

    reply.raw.once('close', () => void cleanup());
    reply.raw.once('error', () => {
      reply.raw.destroy();
      void cleanup();
    });
    req.raw.once('aborted', () => {
      reply.raw.destroy();
      void cleanup();
    });

    try {
      subscription = await debug.subscribeEvents(
        runId,
        (event) => write(event),
        (err) => {
          logger.error({ runId, err }, 'debug sse subscriber error');
          reply.raw.destroy();
          void cleanup();
        },
      );
      for (const event of events) write(event);
    } catch (err) {
      logger.warn({ runId, err }, 'debug sse start failed');
      if (!reply.raw.destroyed) reply.raw.end();
      await cleanup();
    }
    return reply;
  });
}
