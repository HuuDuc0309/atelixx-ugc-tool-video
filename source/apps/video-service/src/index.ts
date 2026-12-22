// @ugc/video-service entry: consume `video.compose`, mix the voice into the video with ffmpeg and
// publish the outcome on `video.compose.result` (contracts/07, 14). No provider keys, no Mongo:
// only Redis + MinIO + ffmpeg. Graceful SIGTERM/SIGINT: stop taking jobs, finish the active ones.
import { fileURLToPath } from 'node:url';
import type http from 'node:http';
import { closeRedis, createLogger, createRedis, createStorage } from '@ugc/shared';
import type { ConnectionOptions } from 'bullmq';
import { loadVideoServiceConfig, type VideoServiceConfig } from './config.js';
import { runCommand } from './ffmpeg/run.js';
import { createFfmpegCheck, createHealthServer, createRedisCheck } from './health.js';
import { createComposeStorage } from './storage.js';
import { createComposeWorker } from './worker.js';

export const PACKAGE_NAME = '@ugc/video-service';

export { loadVideoServiceConfig, VideoServiceEnvSchema, type VideoServiceConfig } from './config.js';
export { composeVideo, buildGainExpression, buildMixGraph, mergeSpeech } from './ffmpeg/compose.js';
export { ComposeFailure, TransientComposeError } from './ffmpeg/errors.js';
export { fitAudio, planGapCuts, type FitAudio } from './ffmpeg/fit-audio.js';
export { probe } from './ffmpeg/probe.js';
export { processComposeJob } from './processor.js';
export { createComposeHandler, createComposeWorker } from './worker.js';

type Signal = 'SIGTERM' | 'SIGINT';

export type BootedVideoService = {
  config: VideoServiceConfig;
  health: http.Server;
  /** Idempotent graceful shutdown. */
  close(): Promise<void>;
};

/** Boot the service. Fails fast on invalid env or a missing ffmpeg before taking any job. */
export async function main(
  env: NodeJS.ProcessEnv = process.env,
  signals: readonly Signal[] = ['SIGTERM', 'SIGINT'],
): Promise<BootedVideoService> {
  const config = loadVideoServiceConfig(env);
  const logger = createLogger({
    service: 'video-service',
    ...(config.LOG_LEVEL ? { level: config.LOG_LEVEL } : {}),
    ...(config.LOG_FORMAT ? { format: config.LOG_FORMAT } : {}),
  });
  const tools = { ffmpegBin: config.FFMPEG_BIN, ffprobeBin: config.FFPROBE_BIN };

  const version = await runCommand(tools.ffmpegBin, ['-hide_banner', '-version'], { timeoutMs: 10_000 });
  await runCommand(tools.ffprobeBin, ['-hide_banner', '-version'], { timeoutMs: 10_000 });
  logger.info({ ffmpeg: version.stdout.split('\n')[0] }, 'ffmpeg available');

  const storage = createStorage({
    endpoint: config.MINIO_ENDPOINT,
    port: config.MINIO_PORT,
    useSSL: config.MINIO_USE_SSL,
    accessKey: config.MINIO_ACCESS_KEY,
    secretKey: config.MINIO_SECRET_KEY,
    bucket: config.MINIO_BUCKET,
  });

  // BullMQ workers require maxRetriesPerRequest = null on their connection.
  const connection: ConnectionOptions = { url: config.REDIS_URL, maxRetriesPerRequest: null };
  const compose = createComposeWorker({
    connection,
    concurrency: config.COMPOSE_CONCURRENCY,
    deps: {
      storage: createComposeStorage(storage),
      tools,
      timeoutMs: config.COMPOSE_TIMEOUT_MS,
      logger,
    },
  });

  const healthRedis = createRedis(config.REDIS_URL, { maxRetriesPerRequest: 1 });
  healthRedis.on('error', (err: Error) => logger.warn({ message: err.message }, 'health redis error'));
  const health = createHealthServer({
    redis: createRedisCheck(healthRedis),
    ffmpeg: createFfmpegCheck(tools),
    worker: () => compose.worker.isRunning(),
  });
  await new Promise<void>((resolve, reject) => {
    health.once('error', reject);
    health.listen(config.HEALTH_PORT, '0.0.0.0', () => resolve());
  });

  let closing: Promise<void> | null = null;
  const close = (): Promise<void> => {
    closing ??= (async () => {
      logger.info('video-service shutting down');
      await new Promise<void>((resolve) => health.close(() => resolve()));
      await compose.close().catch((err: unknown) => logger.warn({ err }, 'worker close failed'));
      await closeRedis().catch(() => undefined);
      logger.info('video-service stopped');
    })();
    return closing;
  };
  for (const signal of signals) {
    process.on(signal, (received) => {
      logger.info({ signal: received }, 'signal received');
      void close().finally(() => process.exit(0));
    });
  }

  logger.info(
    { concurrency: config.COMPOSE_CONCURRENCY, healthPort: config.HEALTH_PORT, timeoutMs: config.COMPOSE_TIMEOUT_MS },
    'video-service worker started',
  );
  return { config, health, close };
}

// Run only when executed directly (not when imported by tests).
if (process.argv[1] && process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err: unknown) => {
    // eslint-disable-next-line no-console
    console.error('[video-service] failed to start:', err);
    process.exit(1);
  });
}
