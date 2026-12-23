// `voice.generate` worker + producer (T-928, contracts/07 + 14). The agent tool `generate_voice` only
// ACCEPTS: `POST /internal/voice` stores a `pending` clip and enqueues here; this worker calls ElevenLabs
// (the adapter retries transient failures itself, up to ELEVENLABS_MAX_RETRIES), stores the mp3 in MinIO,
// settles the clip and wakes the voice + video join.
//
// Job-level semantics: `attempts: 1` (VOICE_GENERATE_JOB_OPTIONS). The service never throws for a provider or
// storage problem (the clip becomes `failed`, which makes the join deliver the video without voice-over), so a
// BullMQ retry would only risk paying for the same clip twice. A payload that cannot be parsed is dropped.
import {
  QUEUE_VOICE_GENERATE,
  VOICE_GENERATE_JOB_OPTIONS,
  VOICE_GENERATE_LIMITER,
  VoiceGenerateJobSchema,
  formatZodIssues,
  type VoiceGenerateJob,
} from '@ugc/core';
import { Queue, UnrecoverableError, Worker, type ConnectionOptions } from 'bullmq';
import type { VoiceJobOutcome, VoiceService } from '../services/voice.js';

type Logger = {
  info?(fields: Record<string, unknown>, message: string): void;
  warn(fields: Record<string, unknown>, message: string): void;
  error(fields: Record<string, unknown>, message: string): void;
};

/** One `voice.generate` job. Exported for tests (no Redis needed). */
export async function runVoiceGenerateJob(
  data: unknown,
  deps: { voice: Pick<VoiceService, 'processJob'>; logger: Logger },
): Promise<VoiceJobOutcome> {
  const parsed = VoiceGenerateJobSchema.safeParse(data);
  if (!parsed.success) {
    deps.logger.error({ issues: formatZodIssues(parsed.error) }, 'invalid voice.generate payload dropped');
    throw new UnrecoverableError('invalid voice.generate payload');
  }
  const outcome = await deps.voice.processJob(parsed.data);
  deps.logger.info?.({ audioId: parsed.data.audioId, runId: parsed.data.runId, outcome }, 'voice job handled');
  return outcome;
}

export function createVoiceGenerateWorker(
  deps: { voice: Pick<VoiceService, 'processJob'>; logger: Logger },
  options: { connection: ConnectionOptions; concurrency: number },
): Worker<VoiceGenerateJob, void> {
  const worker = new Worker<VoiceGenerateJob, void>(
    QUEUE_VOICE_GENERATE,
    async (job) => {
      await runVoiceGenerateJob(job.data, deps);
    },
    {
      connection: options.connection,
      concurrency: Math.max(1, options.concurrency),
      // Safety net on top of the concurrency (ElevenLabs bills and rate-limits per request).
      limiter: { ...VOICE_GENERATE_LIMITER },
    },
  );
  worker.on('error', (err) => deps.logger.error({ err, queue: QUEUE_VOICE_GENERATE }, 'voice worker error'));
  worker.on('failed', (job, err) =>
    deps.logger.warn({ audioId: job?.data?.audioId, message: err.message }, 'voice job failed'),
  );
  return worker;
}

/** Producer for `voice.generate`. jobId = audioId, so one job per clip. */
export function createVoiceGenerateQueue(connection: ConnectionOptions): Queue<VoiceGenerateJob> {
  return new Queue<VoiceGenerateJob>(QUEUE_VOICE_GENERATE, { connection });
}

export async function enqueueVoiceGenerate(
  queue: Pick<Queue<VoiceGenerateJob>, 'add'>,
  job: VoiceGenerateJob,
): Promise<void> {
  await queue.add(QUEUE_VOICE_GENERATE, job, { ...VOICE_GENERATE_JOB_OPTIONS, jobId: job.audioId });
}
