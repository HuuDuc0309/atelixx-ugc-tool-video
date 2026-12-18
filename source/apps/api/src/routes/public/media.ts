// Binary responses for the public API (contracts/03-storage.md, 04-rest-api-public.md):
// template cover + preview video (files from work_space), reference image and video (streamed
// from MinIO). Videos (project video, template preview) support a single `Range: bytes=…` → 206 so the browser <video> can seek.
import { createReadStream } from 'node:fs';
import { AppError, buildErrorBody } from '@ugc/core';
import type { Storage } from '@ugc/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';

/** Inclusive byte range, both ends resolved. */
export type ByteRange = { start: number; end: number };

/**
 * Parse a single-range `Range` header against a known size.
 * Returns `null` when the header is absent, multi-range or not a `bytes=` range (serve 200).
 * Throws `RANGE_UNSATISFIABLE` when the range cannot be served (→ 416).
 */
export function parseRange(header: string | undefined, size: number): ByteRange | null {
  if (!header) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match) return null;
  const [, rawStart, rawEnd] = match;
  if (rawStart === '' && rawEnd === '') return null;

  if (rawStart === '') {
    // Suffix range: the last N bytes.
    const suffix = Number(rawEnd);
    if (suffix === 0) throw new RangeUnsatisfiable();
    return { start: Math.max(0, size - suffix), end: size - 1 };
  }

  const start = Number(rawStart);
  const end = rawEnd === '' ? size - 1 : Math.min(Number(rawEnd), size - 1);
  if (start >= size || start > end) throw new RangeUnsatisfiable();
  return { start, end };
}

export class RangeUnsatisfiable extends Error {
  constructor() {
    super('Range not satisfiable');
    this.name = 'RangeUnsatisfiable';
  }
}

function sendRangeUnsatisfiable(reply: FastifyReply, size: number): FastifyReply {
  return reply
    .status(416)
    .header('content-range', `bytes */${size}`)
    .send(buildErrorBody('INVALID_PARAMS', 'Không đọc được đoạn video này.'));
}

/**
 * Stream a MinIO object. `range` (already parsed) → 206 + `content-range`;
 * otherwise 200 with the full object. Always sets `accept-ranges: bytes`.
 */
export async function sendStorageObject(
  reply: FastifyReply,
  storage: Pick<Storage, 'getObject' | 'getRange'>,
  object: { key: string; mime: string; size: number },
  rangeHeader: string | undefined,
): Promise<FastifyReply> {
  let range: ByteRange | null;
  try {
    range = parseRange(rangeHeader, object.size);
  } catch (err) {
    if (err instanceof RangeUnsatisfiable) return sendRangeUnsatisfiable(reply, object.size);
    throw err;
  }

  reply
    .header('content-type', object.mime)
    .header('accept-ranges', 'bytes')
    .header('cache-control', 'private, max-age=60');

  if (!range) {
    reply.header('content-length', String(object.size));
    return reply.status(200).send(await storage.getObject(object.key));
  }

  const length = range.end - range.start + 1;
  reply
    .header('content-range', `bytes ${range.start}-${range.end}/${object.size}`)
    .header('content-length', String(length));
  return reply.status(206).send(await storage.getRange(object.key, range.start, range.end));
}

/**
 * Stream a file from work_space (template cover / preview video). With `rangeHeader` a single
 * `bytes=` range is served as 206 so a <video> can seek (T-910); without it → 200 full file.
 */
export async function sendWorkspaceFile(
  reply: FastifyReply,
  file: { path: string; mime: string; size: number },
  rangeHeader?: string,
): Promise<FastifyReply> {
  let range: ByteRange | null;
  try {
    range = parseRange(rangeHeader, file.size);
  } catch (err) {
    if (err instanceof RangeUnsatisfiable) return sendRangeUnsatisfiable(reply, file.size);
    throw err;
  }

  reply
    .header('content-type', file.mime)
    .header('accept-ranges', 'bytes')
    .header('cache-control', 'public, max-age=300');

  if (!range) {
    return reply
      .header('content-length', String(file.size))
      .status(200)
      .send(createReadStream(file.path));
  }
  return reply
    .header('content-range', `bytes ${range.start}-${range.end}/${file.size}`)
    .header('content-length', String(range.end - range.start + 1))
    .status(206)
    .send(createReadStream(file.path, { start: range.start, end: range.end }));
}

/** Path params that must be UUIDs are validated by the repositories (missing → NOT_FOUND). */
export function pathParam(req: FastifyRequest, name: string): string {
  const params = req.params as Record<string, string | undefined>;
  const value = params[name];
  if (!value) throw new AppError('NOT_FOUND');
  return value;
}
