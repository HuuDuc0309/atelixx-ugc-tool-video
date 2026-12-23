// Process bootstrap (contracts/11-env-and-compose.md): config → Mongo (+ indexes, seed) →
// Redis → MinIO → work_space → BullMQ queues + media worker → Fastify → listen.
// SIGTERM/SIGINT close everything in reverse order. Secrets are never logged — config
// errors list variable names only.
import {
  QUEUE_AGENT_RUN,
  VIDEO_TOTAL_CONCURRENCY_WARN,
  projectEventsChannel,
  type AgentRunJob,
  type MediaVideoJob,
  type VideoComposeResult,
  type VoiceGenerateJob,
} from '@ugc/core';
import { closeDb, connectDb, createRepositories, seed } from '@ugc/db';
import { getVideoProvider, listVideoModels, probeVideo } from '@ugc/providers';
import {
  closeRedis,
  createLogger,
  createRedis,
  createStorage,
  emitEvent,
  publish,
  type Logger,
} from '@ugc/shared';
import { Queue, Worker, type ConnectionOptions } from 'bullmq';
import type { FastifyInstance } from 'fastify';
import { buildAuthService } from './auth/index.js';
import { loadApiConfigOrExit, type ApiConfig } from './config.js';
import { createComposeRepos, createComposeService } from './services/compose.js';
import { createCreditService } from './services/credit.js';
import { createRunFinalizer } from './services/runs.js';
import { createVoiceProvider, createVoiceService } from './services/voice.js';
import { createServer, type ApiContext } from './server.js';
import { createDebugStepWriter, createMediaVideoRepos, createMediaVideoWorker } from './workers/media-video.js';
import {
  createComposeResultWorker,
  createVideoComposeQueue,
  enqueueVideoCompose,
  hasVideoComposeWorker,
} from './workers/compose-result.js';
import { createVoiceGenerateQueue, createVoiceGenerateWorker } from './workers/voice-generate.js';
import { createMediaVideoQueues, describePlan, mediaWorkerSpecs, planVideoQueues } from './workers/video-queues.js';
import { createWatchdog, createWatchdogRepos, type Watchdog } from './workers/watchdog.js';
import { createWorkspace } from './workspace/index.js';

export type BootedApi = {
  config: ApiConfig;
  logger: Logger;
  server: FastifyInstance;
  /** One media worker per video model queue + one that drains the legacy `media.video` queue (T-921). */
  workers: Worker<MediaVideoJob, void>[];
  /** T-927: consumer of `video.compose.result` (the video-service's answers). */
  composeResultWorker: Worker<VideoComposeResult, void>;
  /** T-928: consumer of `voice.generate` (ElevenLabs synthesis, `ELEVENLABS_CONCURRENCY` at a time). */
  voiceWorker: Worker<VoiceGenerateJob, void>;
  queues: ApiContext['queues'];
  watchdog: Watchdog;
  close(): Promise<void>;
};

/** BullMQ ships its own ioredis: feed it a URL instead of sharing our ioredis clients. */
export function bullConnection(config: Pick<ApiConfig, 'REDIS_URL'>): ConnectionOptions {
  return { url: config.REDIS_URL, maxRetriesPerRequest: null };
}

type Signal = 'SIGTERM' | 'SIGINT';

export async function bootstrap(
  env: Record<string, string | undefined> = process.env,
  signals: readonly Signal[] = ['SIGTERM', 'SIGINT'],
): Promise<BootedApi> {
  // 1) Config first — fail before opening any connection.
  const config = loadApiConfigOrExit(env);
  const logger = createLogger({ service: 'api', level: config.LOG_LEVEL, format: config.LOG_FORMAT });

  // 2) Mongo + indexes + default credit account.
  const db = await connectDb(config.MONGO_URL, {
    ...(config.MONGO_DB_NAME ? { dbName: config.MONGO_DB_NAME } : {}),
  });
  await seed(db, { defaultCreditBalance: config.DEFAULT_CREDIT_BALANCE });
  const repos = createRepositories(db);
  logger.info({ dbName: db.databaseName }, 'mongo connected');

  // 3) Redis command client (SSE subscribes on its own duplicated connections).
  const redis = createRedis(config.REDIS_URL, { maxRetriesPerRequest: 20 });

  // 4) MinIO (sign for the browser-reachable origin when one is configured).
  const publicEndpoint = config.MINIO_PUBLIC_ENDPOINT ?? config.MINIO_PUBLIC_URL;
  const storage = createStorage({
    endpoint: config.MINIO_ENDPOINT,
    port: config.MINIO_PORT,
    useSSL: config.MINIO_USE_SSL,
    accessKey: config.MINIO_ACCESS_KEY,
    secretKey: config.MINIO_SECRET_KEY,
    bucket: config.MINIO_BUCKET,
    ...(publicEndpoint ? { publicEndpoint } : {}),
  });

  // 5) Queues (producers) + media.video workers (one per video model, T-921). `agent.run` is consumed
  // by agent-service.
  const connection = bullConnection(config);
  const queues: ApiContext['queues'] = {
    agentRun: new Queue<AgentRunJob>(QUEUE_AGENT_RUN, { connection }),
    mediaVideo: createMediaVideoQueues(connection),
    videoCompose: createVideoComposeQueue(connection),
    voiceGenerate: createVoiceGenerateQueue(connection),
  };
  const workspace = createWorkspace(config.WORK_SPACE_DIR);
  // T-920: the media worker closes the run when the generation is final (the agent session ends right
  // after `generate_video` accepts the job), and writes its part of the admin debug timeline.
  const finalizeRun = createRunFinalizer({
    repos,
    emit: (input) => emitEvent({ repos, redis }, input),
    logger: { warn: (fields, message) => logger.warn(fields, message) },
  });
  const debugStep = createDebugStepWriter({
    repos,
    publish: (channel, payload) => publish(redis, channel, payload),
    logger: { warn: (fields, message) => logger.warn(fields, message) },
  });
  const publisher = {
    // The worker persists the envelope itself; only the Redis fanout happens here.
    publish: async (_runId: string, event: { projectId: string }): Promise<void> => {
      await publish(redis, projectEventsChannel(event.projectId), event);
    },
  };
  // T-927: voice + video join → video.compose → close the run (the media worker, the voice/handoff routes,
  // the compose-result worker and the watchdog all go through this one service).
  const compose = createComposeService({
    repos: createComposeRepos(repos),
    templateHasVoice: async (templateSlug) => (await workspace.getTemplate(templateSlug)).voice !== undefined,
    storage,
    enqueueCompose: (job) => enqueueVideoCompose(queues.videoCompose!, job),
    hasComposeWorker: () => hasVideoComposeWorker(queues.videoCompose!),
    credit: createCreditService(repos.credit),
    creditPerUsd: config.CREDIT_PER_USD,
    publisher,
    finalizeRun,
    debugStep,
    voiceGenerateTimeoutMs: config.VOICE_GENERATE_TIMEOUT_MS,
    logger: {
      info: (fields, message) => logger.info(fields, message),
      warn: (fields, message) => logger.warn(fields, message),
      error: (fields, message) => logger.error(fields, message),
    },
  });
  // T-928: the voice-over is generated asynchronously (`voice.generate`). This service instance owns the
  // worker: resolve model -> ElevenLabs -> MinIO -> settle the clip -> wake the join.
  const voice = createVoiceService({
    repos,
    workspace,
    storage,
    provider: createVoiceProvider(config),
    usdPer1kChars: config.ELEVENLABS_USD_PER_1K_CHARS,
    defaultModelId: config.ELEVENLABS_DEFAULT_MODEL,
    languageCode: config.ELEVENLABS_LANGUAGE_CODE,
    generateTimeoutMs: config.VOICE_GENERATE_TIMEOUT_MS,
    debugStep,
    onClipSettled: (runId) => compose.onVoiceSettled(runId),
    logger: {
      warn: (fields, message) => logger.warn(fields, message),
      error: (fields, message) => logger.error(fields, message),
    },
  });
  const voiceWorker = createVoiceGenerateWorker(
    {
      voice,
      logger: {
        info: (fields, message) => logger.info(fields, message),
        warn: (fields, message) => logger.warn(fields, message),
        error: (fields, message) => logger.error(fields, message),
      },
    },
    { connection, concurrency: config.ELEVENLABS_CONCURRENCY },
  );
  const composeResultWorker = createComposeResultWorker(
    {
      compose,
      logger: {
        info: (fields, message) => logger.info(fields, message),
        warn: (fields, message) => logger.warn(fields, message),
        error: (fields, message) => logger.error(fields, message),
      },
    },
    { connection },
  );
  const mediaDeps = {
    repos: createMediaVideoRepos(repos),
    storage,
    // T-917: template fixed reference images live in the work_space (api mounts it rw).
    readFixedReference: (templateSlug: string, key: string) => workspace.readFixedReference(templateSlug, key),
    getVideoProvider,
    probe: probeVideo,
    credit: createCreditService(repos.credit),
    creditPerUsd: config.CREDIT_PER_USD,
    finalizeRun,
    debugStep,
    compose,
    publisher,
    logger: {
      error: (fields: Record<string, unknown>, message: string) => logger.error(fields, message),
      warn: (fields: Record<string, unknown>, message: string) => logger.warn(fields, message),
    },
  };
  // T-921: effective limits per model = env VIDEO_LIMITS > catalog > default, minus 1 (min 1); the
  // optional RATE_VIDEO_GLOBAL_CONCURRENCY ceiling lowers the widest models first.
  const videoPlan = planVideoQueues(listVideoModels(config.VIDEO_PRICING), config);
  for (const line of describePlan(videoPlan)) logger.info(line, 'video queue worker');
  logger.info(
    { models: videoPlan.plans.length, totalConcurrency: videoPlan.total, globalCeiling: config.RATE_VIDEO_GLOBAL_CONCURRENCY ?? null },
    'video queues planned',
  );
  if (videoPlan.reduced) {
    logger.warn(
      { ceiling: config.RATE_VIDEO_GLOBAL_CONCURRENCY, totalConcurrency: videoPlan.total },
      'RATE_VIDEO_GLOBAL_CONCURRENCY lowered some video model concurrency',
    );
  }
  if (videoPlan.belowFloor) {
    logger.warn(
      { ceiling: config.RATE_VIDEO_GLOBAL_CONCURRENCY, totalConcurrency: videoPlan.total },
      'RATE_VIDEO_GLOBAL_CONCURRENCY is lower than the number of video models; each keeps 1',
    );
  }
  if (videoPlan.high) {
    logger.warn(
      { totalConcurrency: videoPlan.total, threshold: VIDEO_TOTAL_CONCURRENCY_WARN },
      'High total video concurrency: this many paid generations may run at once',
    );
  }
  if (videoPlan.plans.length === 0) logger.warn('No video model has a VIDEO_PRICING entry: no media worker started');
  // Includes a drain-only worker for the legacy shared `media.video` queue (jobs queued before T-921
  // must not be orphaned; nothing is enqueued there any more).
  const workers: Worker<MediaVideoJob, void>[] = mediaWorkerSpecs(videoPlan, config).map((spec) =>
    createMediaVideoWorker(mediaDeps, {
      connection,
      queueName: spec.queueName,
      concurrency: spec.concurrency,
      perMin: spec.perMin,
    }),
  );

  // 5b) Watchdog: closes runs the agent/media worker left behind (contract 07). Every api
  // instance runs it; a Redis lock makes sure only one pass executes per interval.
  const watchdog = createWatchdog({
    repos: createWatchdogRepos(repos),
    credit: createCreditService(repos.credit),
    redis,
    emit: (input) => emitEvent({ repos, redis }, input),
    debugStep,
    compose,
    logger: {
      info: (fields, message) => logger.info(fields, message),
      warn: (fields, message) => logger.warn(fields, message),
      error: (fields, message) => logger.error(fields, message),
    },
    staleMs: config.RUN_STALE_MS,
  });

  // 6) HTTP server (route plugins are registered inside createServer).
  const ctx: ApiContext = {
    config,
    logger,
    db,
    redis,
    storage,
    repos,
    workspace,
    queues,
    compose,
    // T-933: Google sign-in + sessions (reads GOOGLE_*, SESSION_*, ADMIN_EMAILS, ... from the parsed config).
    auth: buildAuthService({ config, logger, repos }),
  };
  const server = createServer(ctx);

  // 7) Graceful shutdown, reverse order, idempotent.
  let closing: Promise<void> | null = null;
  const close = (): Promise<void> => {
    closing ??= (async () => {
      logger.info('api shutting down');
      await watchdog.stop().catch((err: unknown) => logger.warn({ err }, 'watchdog stop failed'));
      await server.close().catch((err: unknown) => logger.warn({ err }, 'server close failed'));
      await Promise.all(
        workers.map((worker) =>
          worker.close().catch((err: unknown) => logger.warn({ err, queue: worker.name }, 'media worker close failed')),
        ),
      );
      await composeResultWorker.close().catch((err: unknown) => logger.warn({ err }, 'compose result worker close failed'));
      await voiceWorker.close().catch((err: unknown) => logger.warn({ err }, 'voice worker close failed'));
      await queues.agentRun.close().catch((err: unknown) => logger.warn({ err }, 'agent.run queue close failed'));
      await queues.mediaVideo.close().catch((err: unknown) => logger.warn({ err }, 'media.video queues close failed'));
      await queues.videoCompose?.close().catch((err: unknown) => logger.warn({ err }, 'video.compose queue close failed'));
      await queues.voiceGenerate?.close().catch((err: unknown) => logger.warn({ err }, 'voice.generate queue close failed'));
      await closeRedis().catch((err: unknown) => logger.warn({ err }, 'redis close failed'));
      await closeDb().catch((err: unknown) => logger.warn({ err }, 'mongo close failed'));
      logger.info('api stopped');
    })();
    return closing;
  };
  for (const signal of signals) {
    process.on(signal, (received) => {
      logger.info({ signal: received }, 'signal received');
      void close().finally(() => process.exit(0));
    });
  }

  await server.listen({ port: config.API_PORT, host: '0.0.0.0' });
  logger.info({ port: config.API_PORT }, 'api listening');

  // After listen: a tick must never be the reason the health check cannot answer.
  watchdog.start();

  return { config, logger, server, workers, composeResultWorker, voiceWorker, queues, watchdog, close };
}
