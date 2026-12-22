// MinIO storage (contracts/03). Only api accesses storage.
import { Client as MinioClient, type BucketItemStat } from 'minio';
import type { Readable } from 'node:stream';
import { MIME_TO_EXT, voiceClipKey, type ImageMime } from '@ugc/core';

export type StorageConfig = {
  endpoint: string; // hostname only; port is separate
  port?: number;
  useSSL?: boolean;
  accessKey: string;
  secretKey: string;
  bucket?: string;
  region?: string;
  /** Browser-reachable origin. Signed using this host, never rewritten after signing. */
  publicEndpoint?: string;
};

export type ImageExtension = 'jpg' | 'png' | 'webp';
export type StorageKeys = {
  inputImage(projectId: string, imageId: string, ext: ImageExtension | ImageMime): string;
  video(projectId: string, generationId: string): string;
  /** T-923: voice-over clip, `projects/<projectId>/voice/<audioId>.mp3` (key built by `@ugc/core`). */
  voice(projectId: string, audioId: string): string;
};

function segment(value: string): string {
  if (!/^[a-zA-Z0-9_-]+$/.test(value)) throw new Error('Invalid storage key segment');
  return value;
}

export const keys: StorageKeys = {
  inputImage(projectId, imageId, extOrMime) {
    const ext = extOrMime in MIME_TO_EXT
      ? MIME_TO_EXT[extOrMime as ImageMime]
      : extOrMime;
    if (!['jpg', 'png', 'webp'].includes(ext)) throw new Error('Unsupported image extension or mime');
    return `projects/${segment(projectId)}/inputs/${segment(imageId)}.${ext}`;
  },
  video(projectId, generationId) {
    return `projects/${segment(projectId)}/generations/${segment(generationId)}/video.mp4`;
  },
  voice: voiceClipKey,
};

export type Storage = {
  readonly bucket: string;
  readonly client: MinioClient;
  putObject(key: string, body: Buffer | string, mime: string): Promise<void>;
  getObject(key: string): Promise<Readable>;
  statObject(key: string): Promise<BucketItemStat>;
  /** Inclusive byte range; omitted end means the remainder of the object. */
  getRange(key: string, start: number, end?: number): Promise<Readable>;
  presignGet(key: string, ttlSec?: number): Promise<string>;
};

export function createStorage(config: StorageConfig): Storage {
  const useSSL = config.useSSL ?? false;
  const credentials = { accessKey: config.accessKey, secretKey: config.secretKey };
  const client = new MinioClient({
    ...credentials,
    endPoint: config.endpoint,
    port: config.port ?? (useSSL ? 443 : 9000),
    useSSL,
    ...(config.region ? { region: config.region } : {}),
  });
  const bucket = config.bucket ?? 'media';
  let signer = client;
  if (config.publicEndpoint) {
    const url = new URL(config.publicEndpoint);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password ||
        url.pathname !== '/' || url.search || url.hash) {
      throw new Error('publicEndpoint must be an HTTP(S) origin without credentials or a path');
    }
    // A fixed region prevents a bucket-location request to the public hostname from Docker.
    // MinIO defaults to us-east-1; pass region for a deployment configured otherwise.
    signer = new MinioClient({
      ...credentials,
      endPoint: url.hostname,
      port: Number(url.port || (url.protocol === 'https:' ? 443 : 80)),
      useSSL: url.protocol === 'https:',
      region: config.region ?? 'us-east-1',
    });
  }

  return {
    bucket,
    client,
    async putObject(key, body, mime) {
      const bytes = typeof body === 'string' ? Buffer.from(body) : body;
      await client.putObject(bucket, key, bytes, bytes.length, { 'Content-Type': mime });
    },
    getObject: (key) => client.getObject(bucket, key),
    statObject: (key) => client.statObject(bucket, key),
    async getRange(key, start, end) {
      if (!Number.isSafeInteger(start) || start < 0 ||
          (end !== undefined && (!Number.isSafeInteger(end) || end < start ||
            !Number.isSafeInteger(end - start + 1)))) {
        throw new RangeError('Invalid byte range');
      }
      return client.getPartialObject(bucket, key, start, end === undefined ? undefined : end - start + 1);
    },
    async presignGet(key, ttlSec = 3600) {
      if (!Number.isInteger(ttlSec) || ttlSec < 1 || ttlSec > 604800) {
        throw new RangeError('Presign TTL must be between 1 and 604800 seconds');
      }
      return signer.presignedGetObject(bucket, key, ttlSec);
    },
  };
}
