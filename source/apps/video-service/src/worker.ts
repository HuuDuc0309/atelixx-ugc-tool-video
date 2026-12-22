// BullMQ wiring: consume `video.compose`, publish each outcome to `video.compose.result`.
import {
  QUEUE_VIDEO_COMPOSE,
  QUEUE_VIDEO_COMPOSE_RESULT,
  VIDEO_COMPOSE_RESULT_JOB_OPTIONS,
  type VideoComposeJob,
  type VideoComposeResult,
} from '@ugc/core';
import { Queue, UnrecoverableError, Worker, type ConnectionOptions } from 'bullmq';
import { processComposeJob, type ProcessorDeps } from './processor.js';

/** The parts of a BullMQ job the handler reads (lets tests pass a plain object). */
export type ComposeJobLike = { data: unknown; attemptsMade: number; opts: { attempts?: number } };

export type PublishResult = (result: VideoComposeResult) => Promise<void>;

/** The job processor: validate + compose + publish. Throws only for retryable transient errors. */
export function createComposeHandler(deps: ProcessorDeps, publishResult: PublishResult) {
  return async function handle(job: ComposeJobLike): Promise<void> {
    const attempts = job.opts.attempts ?? 1;
    const canRetry = job.attemptsMade + 1 < attempts;
    const outcome = await processComposeJob(job.data, deps, { canRetry });
    if (outcome.result === null) {
      // No ids to report against: do not retry, do not publish.
      throw new UnrecoverableError(outcome.reason);
    }
    await publishResult(outcome.result);
  };
}

/** `video.compose.result` publisher: jobId = generationId (one result per compose job). */
export function createResultPublisher(queue: Pick<Queue<VideoComposeResult>, 'add'>): PublishResult {
  return async (result) => {
    await queue.add('compose-result', result, {
      jobId: result.generationId,
      ...VIDEO_COMPOSE_RESULT_JOB_OPTIONS,
    });
  };
}

export type ComposeWorkerOptions = {
  connection: ConnectionOptions;
  concurrency: number;
  deps: ProcessorDeps;
};

export type ComposeWorker = {
  worker: Worker<VideoComposeJob, void>;
  resultQueue: Queue<VideoComposeResult>;
  close(): Promise<void>;
};

export function createComposeWorker(options: ComposeWorkerOptions): ComposeWorker {
  const { connection, concurrency, deps } = options;
  const resultQueue = new Queue<VideoComposeResult>(QUEUE_VIDEO_COMPOSE_RESULT, { connection });
  const handle = createComposeHandler(deps, createResultPublisher(resultQueue));
  const worker = new Worker<VideoComposeJob, void>(QUEUE_VIDEO_COMPOSE, (job) => handle(job), {
    connection,
    concurrency,
  });
  resultQueue.on('error', (err) => deps.logger.error({ err }, 'result queue error'));
  worker.on('error', (err) => deps.logger.error({ err }, 'compose worker error'));
  worker.on('failed', (job, err) =>
    deps.logger.warn({ jobId: job?.id, attemptsMade: job?.attemptsMade, message: err.message }, 'compose job attempt failed'),
  );
  return {
    worker,
    resultQueue,
    async close() {
      await worker.close();
      await resultQueue.close();
    },
  };
}
