// Consumer of `video.compose.result` (video-service → api), T-927. The api owns settlement: the worker
// only validates the payload and hands it to the compose service, which is idempotent (a duplicate or
// late result for an already-settled generation is ignored) and race-safe with the watchdog.
//
// Retry semantics: the result job has `attempts: 3`. A payload that cannot be parsed is dropped at once
// (UnrecoverableError, nothing to retry); a transient problem (Mongo, MinIO `statObject`) is rethrown so
// BullMQ retries. If every attempt fails the generation stays `compose.pending` and the watchdog
// (`COMPOSE_STALE_MS`) falls back to the raw video — the customer is never left waiting.
import {
  QUEUE_VIDEO_COMPOSE,
  QUEUE_VIDEO_COMPOSE_RESULT,
  VIDEO_COMPOSE_JOB_OPTIONS,
  VideoComposeResultSchema,
  formatZodIssues,
  type VideoComposeJob,
  type VideoComposeResult,
} from '@ugc/core';
import { Queue, UnrecoverableError, Worker, type ConnectionOptions } from 'bullmq';
import type { ComposeResultOutcome, ComposeService } from '../services/compose.js';

type Logger = {
  info?(fields: Record<string, unknown>, message: string): void;
  warn(fields: Record<string, unknown>, message: string): void;
  error(fields: Record<string, unknown>, message: string): void;
};

/** One `video.compose.result` job. Exported for tests (no Redis needed). */
export async function runComposeResultJob(
  data: unknown,
  deps: { compose: Pick<ComposeService, 'handleResult'>; logger: Logger },
): Promise<ComposeResultOutcome> {
  const parsed = VideoComposeResultSchema.safeParse(data);
  if (!parsed.success) {
    deps.logger.error({ issues: formatZodIssues(parsed.error) }, 'invalid video.compose.result payload dropped');
    throw new UnrecoverableError('invalid video.compose.result payload');
  }
  const result: VideoComposeResult = parsed.data;
  const outcome = await deps.compose.handleResult(result);
  deps.logger.info?.({ generationId: result.generationId, status: result.status, outcome }, 'compose result handled');
  return outcome;
}

export function createComposeResultWorker(
  deps: { compose: Pick<ComposeService, 'handleResult'>; logger: Logger },
  options: { connection: ConnectionOptions; concurrency?: number },
): Worker<VideoComposeResult, void> {
  const worker = new Worker<VideoComposeResult, void>(
    QUEUE_VIDEO_COMPOSE_RESULT,
    async (job) => {
      await runComposeResultJob(job.data, deps);
    },
    { connection: options.connection, concurrency: options.concurrency ?? 2 },
  );
  worker.on('error', (err) => deps.logger.error({ err, queue: QUEUE_VIDEO_COMPOSE_RESULT }, 'compose result worker error'));
  worker.on('failed', (job, err) =>
    deps.logger.warn(
      { generationId: job?.data?.generationId, attemptsMade: job?.attemptsMade, message: err.message },
      'compose result attempt failed',
    ),
  );
  return worker;
}

/** Producer for `video.compose` (api → video-service). jobId = generationId, so one job per generation. */
export function createVideoComposeQueue(connection: ConnectionOptions): Queue<VideoComposeJob> {
  return new Queue<VideoComposeJob>(QUEUE_VIDEO_COMPOSE, { connection });
}

export async function enqueueVideoCompose(
  queue: Pick<Queue<VideoComposeJob>, 'add'>,
  job: VideoComposeJob,
): Promise<void> {
  await queue.add(QUEUE_VIDEO_COMPOSE, job, { ...VIDEO_COMPOSE_JOB_OPTIONS, jobId: job.generationId });
}

/** True when at least one video-service worker is connected to `video.compose` (BullMQ `getWorkers`). */
export async function hasVideoComposeWorker(queue: Pick<Queue<VideoComposeJob>, 'getWorkers'>): Promise<boolean> {
  return (await queue.getWorkers()).length > 0;
}
