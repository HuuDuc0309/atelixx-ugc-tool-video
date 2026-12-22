// video-service config: validate env (contracts/11, "video-service"). No provider keys, no Mongo,
// no SERVICE_TOKEN: only Redis (queues), MinIO (read inputs / write output) and the ffmpeg binaries.
import { loadConfig, type EnvSource } from '@ugc/shared';
import { z } from 'zod';

/** Empty string means "unset" (env files are full of `KEY=` placeholders). */
const blankToUndefined = (v: unknown): unknown => (typeof v === 'string' && v.trim() === '' ? undefined : v);

const optionalString = z.preprocess(blankToUndefined, z.string().min(1).optional());
const withDefault = <T extends z.ZodType>(schema: T, fallback: z.input<T>) =>
  z.preprocess(blankToUndefined, schema.default(fallback as never));

/** Default ceiling of one compose job's ffmpeg work (probe + fit + mix). */
export const DEFAULT_COMPOSE_TIMEOUT_MS = 180_000;

export const VideoServiceEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  LOG_LEVEL: optionalString,
  LOG_FORMAT: z.enum(['pretty', 'json']).optional(),

  REDIS_URL: z.url(),

  MINIO_ENDPOINT: z.string().min(1),
  MINIO_PORT: withDefault(z.coerce.number().int().min(1).max(65535), 9000),
  MINIO_USE_SSL: withDefault(z.union([z.boolean(), z.stringbool()]), false),
  MINIO_ACCESS_KEY: z.string().min(1),
  MINIO_SECRET_KEY: z.string().min(1),
  MINIO_BUCKET: withDefault(z.string().min(1), 'media'),

  FFMPEG_BIN: withDefault(z.string().min(1), 'ffmpeg'),
  FFPROBE_BIN: withDefault(z.string().min(1), 'ffprobe'),
  /** Compose jobs processed at the same time (each one is a few short ffmpeg runs). */
  COMPOSE_CONCURRENCY: withDefault(z.coerce.number().int().min(1).max(16), 2),
  /** Wall-clock cap of the ffmpeg work of one job; exceeded -> result `failed` (`COMPOSE_TIMEOUT`). */
  COMPOSE_TIMEOUT_MS: withDefault(z.coerce.number().int().min(1000), DEFAULT_COMPOSE_TIMEOUT_MS),
  /** Internal-only `GET /health` port (never published to the host). */
  HEALTH_PORT: withDefault(z.coerce.number().int().min(1).max(65535), 3002),
});
export type VideoServiceConfig = z.infer<typeof VideoServiceEnvSchema>;

/** Validate process env (fail fast with `ConfigError` naming every bad variable). */
export function loadVideoServiceConfig(env: EnvSource = process.env): VideoServiceConfig {
  return loadConfig(VideoServiceEnvSchema, { env, service: 'video-service' });
}
