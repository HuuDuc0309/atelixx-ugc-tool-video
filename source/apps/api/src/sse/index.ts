// SSE HTTP adapter (contracts/08): subscribe first, replay all pages, then stream live.
import {
  AppError,
  GetProjectResSchema,
  ListProjectsQuerySchema,
  RunEventSchema,
  SSE_HEARTBEAT_MS,
} from '@ugc/core';
import { subscribeProjectEvents, toRunEvent } from '@ugc/shared';
import type { FastifyPluginAsync, FastifyRequest } from 'fastify';
import { createAuthGuards, ownerOf } from '../auth/index.js';
import type { ApiContext } from '../server.js';
import { startSseStream } from './stream.js';

// Core has no SSE request DTO yet. Derive local Zod schemas from its exported schemas
// rather than adding a dependency or changing core outside this task's scope.
const CursorSchema = ListProjectsQuerySchema.shape.cursor
  .unwrap()
  .regex(/^\d+$/)
  .transform(Number)
  .pipe(GetProjectResSchema.shape.lastEventSeq)
  .optional();
const QuerySchema = ListProjectsQuerySchema.pick({}).extend({ after: CursorSchema });
const HeaderSchema = ListProjectsQuerySchema.pick({}).extend({ 'last-event-id': CursorSchema });
const ParamsSchema = ListProjectsQuerySchema.pick({}).extend({
  id: ListProjectsQuerySchema.shape.cursor.unwrap(),
});
const REPLAY_PAGE_SIZE = 1_000;
const MAX_PENDING_BYTES = 1024 * 1024;

/** Browser reconnect headers override the original URL's potentially stale cursor. */
export function parseReplayCursor(req: FastifyRequest): { after: number } {
  const query = QuerySchema.parse(req.query);
  const headers = HeaderSchema.parse(req.headers);
  return { after: headers['last-event-id'] ?? query.after ?? 0 };
}

export function createSseRoutes(ctx: ApiContext): FastifyPluginAsync {
  const guards = createAuthGuards(ctx.auth, ctx.config.AUTH_REQUIRED !== false);
  return async (app) => {
    // T-933: the stream is the customer's own (cookie sent with `EventSource({ withCredentials: true })`).
    app.addHook('onRequest', guards.requireUser);
    const connections = new Set<() => Promise<void>>();
    // onClose runs after active HTTP responses finish; SSE must end in preClose instead.
    app.addHook('preClose', async () => {
      await Promise.all([...connections].map((close) => close()));
    });

    app.get('/projects/:id/events', async (req, reply) => {
      const { id: projectId } = ParamsSchema.parse(req.params);
      const { after } = parseReplayCursor(req);
      const project = await ctx.repos.projects.getOrThrow(projectId);
      // Someone else's (or a legacy, ownerless) project answers 404, like the REST routes.
      const owner = ownerOf(req.auth);
      if (owner !== null && project.userId !== owner.userId) throw new AppError('NOT_FOUND');
      if (reply.raw.destroyed) return;

      reply.hijack();
      // Preserve the CORS headers set by Fastify hooks.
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
      let stopped = false;
      const stream = startSseStream(
        {
          write(chunk) {
            if (reply.raw.destroyed || reply.raw.writableEnded) return;
            // Bound memory for slow/disconnected clients; reconnect replays durable events.
            if (reply.raw.writableLength > MAX_PENDING_BYTES) {
              reply.raw.destroy();
              return;
            }
            reply.raw.write(chunk);
          },
        },
        after,
        {
          async replay(afterSeq) {
            const events = [];
            let cursor = afterSeq;
            while (!stopped) {
              const page = await ctx.repos.events.listAfter(projectId, cursor, REPLAY_PAGE_SIZE);
              for (const doc of page) events.push(RunEventSchema.parse(toRunEvent(doc)));
              if (page.length < REPLAY_PAGE_SIZE) break;
              cursor = page[page.length - 1]!.seq;
            }
            return events;
          },
          subscribe: (onRaw, onError) =>
            subscribeProjectEvents(ctx.redis, projectId, onRaw, onError),
          heartbeatMs: ctx.config.SSE_HEARTBEAT_MS ?? SSE_HEARTBEAT_MS,
          onSubscribeError(err) {
            ctx.logger.warn({ projectId, err }, 'sse subscriber error');
            // Do not silently continue after a Pub/Sub outage: reconnect triggers replay.
            reply.raw.destroy();
          },
        },
      );

      const cleanup = async (): Promise<void> => {
        stopped = true;
        await stream.close();
        connections.delete(shutdown);
      };
      const shutdown = async (): Promise<void> => {
        reply.raw.end();
        await cleanup();
      };
      connections.add(shutdown);
      reply.raw.once('close', () => void cleanup());
      reply.raw.once('error', (err) => {
        ctx.logger.debug({ projectId, err }, 'sse response error');
        reply.raw.destroy();
        void cleanup();
      });
      req.raw.once('aborted', () => {
        reply.raw.destroy();
        void cleanup();
      });

      try {
        if (reply.raw.destroyed) await cleanup();
        await stream.ready;
      } catch (err) {
        ctx.logger.warn({ projectId, err }, 'sse stream start failed');
        if (!reply.raw.destroyed) reply.raw.end();
        await cleanup();
      }
    });
  };
}
