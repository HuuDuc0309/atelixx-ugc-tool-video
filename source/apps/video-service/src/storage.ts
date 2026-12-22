// MinIO access of the video-service: download an object to a file, upload a file. Wraps `@ugc/shared`'s
// storage client so the processor can be tested with a fake.
import { createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import type { Storage } from '@ugc/shared';
import { ComposeFailure, TransientComposeError } from './ffmpeg/errors.js';

export interface ComposeStorage {
  /** Download `key` into `destFile`. Missing object -> `ComposeFailure(COMPOSE_INPUT_INVALID)`; other errors are transient. */
  download(key: string, destFile: string): Promise<void>;
  /** Upload `file` as `key`. Errors are transient. */
  upload(key: string, file: string, mime: string): Promise<void>;
}

const MISSING_CODES = new Set(['NoSuchKey', 'NotFound', 'NoSuchBucket']);

export function isMissingObject(err: unknown): boolean {
  const code = (err as { code?: unknown } | null)?.code;
  return typeof code === 'string' && MISSING_CODES.has(code);
}

export function createComposeStorage(storage: Pick<Storage, 'getObject' | 'bucket' | 'client'>): ComposeStorage {
  return {
    async download(key, destFile) {
      try {
        const body = await storage.getObject(key);
        await pipeline(body, createWriteStream(destFile));
      } catch (err) {
        if (isMissingObject(err)) {
          throw new ComposeFailure('COMPOSE_INPUT_INVALID', `input object not found: ${key}`, { cause: err });
        }
        throw new TransientComposeError(`download of ${key} failed: ${(err as Error).message}`, { cause: err });
      }
    },
    async upload(key, file, mime) {
      try {
        await storage.client.fPutObject(storage.bucket, key, file, { 'Content-Type': mime });
      } catch (err) {
        throw new TransientComposeError(`upload of ${key} failed: ${(err as Error).message}`, { cause: err });
      }
    },
  };
}
