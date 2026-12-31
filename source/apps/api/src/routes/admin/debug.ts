// Admin debug E2E (T-911, contracts/05). Registered under `/api/admin`, behind `requireAdmin`
// (no-op in M1, the real guard in M3+). Nothing here is reachable from the public API.
//
//   POST /debug/runs                 create + submit a debug project → { projectId, runId }
//                                    (JSON body, or multipart/form-data with images[<slot>] files — T-913)
//   GET  /debug/runs/:runId          project/run/generation status (+ voice clip, compose, costs, warnings)
//   GET  /debug/runs/:runId/video    final video (`?raw=1` = original without voice-over, T-927)
//   GET  /debug/runs/:runId/events   stored timeline
//   GET  /debug/runs/:runId/stream   SSE timeline (replay then live)
import {
  AppError,
  MAX_IMAGE_BYTES,
  REF_IMAGES_HARD_CEILING,
  parseSubmitImageFieldName,
  type DebugEvent,
} from '@ugc/core';
import type { Storage } from '@ugc/shared';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { AdminDebugService } from '../../services/admin-debug.js';
import type { SubmissionImageInput } from '../../services/projects.js';
import { sendStorageObject } from '../public/media.js';

/**
 * Same write surface as the customer SSE (contract 08), bounded for slow admin clients.
 * T-913: a full timeline replay can be ~2 MB (DEBUG_RUN_MAX_CHARS), written in one go on
 * connect, so the bound is far above the customer stream's 1 MB.
 */
const MAX_PENDING_BYTES = 16 * 1024 * 1024;
/** Per-request multipart cap (safety bound; the model limit is checked on submit). */
const MAX_DEBUG_FILES = REF_IMAGES_HARD_CEILING + 2;
const HEARTBEAT_FRAME = ': ping\n\n';
const HEARTBEAT_MS = 15_000;

function sseFrame(event: DebugEvent): string {
  return `id: ${event.seq}\nevent: debug\ndata: ${JSON.stringify(event)}\n\n`;
}

function badBody(message: string, error: string): AppError {
  return new AppError('INVALID_PARAMS', message, { errors: [error] });
}

/**
 * multipart/form-data body of POST /debug/runs (T-913): text parts `templateSlug`,
 * `inputValues` (JSON string), `note`, `stub` ("true"/"false") + `images[<slotKey>]` files.
 * Returns the same shape as the JSON body plus the uploaded images.
 */
export async function readDebugRunMultipart(
  req: FastifyRequest,
): Promise<{ body: Record<string, unknown>; images: SubmissionImageInput[] }> {
  const body: Record<string, unknown> = {};
  const images: SubmissionImageInput[] = [];
  for await (const part of req.parts({ limits: { files: MAX_DEBUG_FILES, fileSize: MAX_IMAGE_BYTES } })) {
    if (part.type === 'file') {
      const slot = parseSubmitImageFieldName(part.fieldname);
      if (slot === null) {
        throw badBody('Ảnh không đúng mục yêu cầu.', `unexpected file part "${part.fieldname}"`);
      }
      // Drain every stream: an unread part stalls the parser.
      const data = await part.toBuffer();
      if (part.file.truncated || data.length > MAX_IMAGE_BYTES) {
        throw badBody('Mỗi ảnh tối đa 10 MB.', `images[${slot}]: ${part.filename} is too large`);
      }
      images.push({ slot, mime: part.mimetype, data });
      continue;
    }
    const value = String(part.value ?? '');
    switch (part.fieldname) {
      case 'templateSlug':
      case 'note':
        body[part.fieldname] = value;
        break;
      case 'stub':
        body.stub = value === 'true' || value === '1';
        break;
      case 'inputValues':
        try {
          body.inputValues = JSON.parse(value === '' ? '{}' : value);
        } catch {
          throw badBody('Dữ liệu gửi lên chưa đúng định dạng.', 'inputValues: not valid JSON');
        }
        break;
      default:
        // Unknown text parts are ignored (forward compatibility).
        break;
    }
  }
  return { body, images };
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
    if (req.isMultipart()) {
      const { body, images } = await readDebugRunMultipart(req);
      return reply.status(201).send(await debug.createRun(body, images));
    }
    // JSON branch (scripts/tests): reference images come from the template's sample files.
    return reply.status(201).send(await debug.createRun(req.body));
  });

  app.get('/debug/runs/:runId', async (req) => {
    const { runId } = req.params as { runId: string };
    return debug.getStatus(runId);
  });

  // The public `/api/projects/:id/video` hides a debug project (T-911), so the admin screen
  // streams the same object here. Range supported so <video> can seek.
  app.get('/debug/runs/:runId/video', async (req, reply) => {
    const { runId } = req.params as { runId: string };
    // T-927: `?raw=1` = the original video without the voice-over (kept as `rawOutput` after compose).
    const raw = (req.query as { raw?: string } | undefined)?.raw;
    const video = await debug.getVideo(runId, { raw: raw === '1' || raw === 'true' });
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
