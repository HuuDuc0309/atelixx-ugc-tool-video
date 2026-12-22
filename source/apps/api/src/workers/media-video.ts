import { buffer } from 'node:stream/consumers';
import {
  ApiPaths,
  DEFAULT_CREDIT_ACCOUNT_ID,
  DEFAULT_CREDIT_PER_USD,
  DEFAULT_ERROR_MESSAGES,
  GenerationSchema,
  GenerateVideoToolInputSchema,
  MEDIA_RATE_LIMIT_DEFAULT_DELAY_MS,
  MEDIA_VIDEO_JOB_OPTIONS,
  MediaVideoJobSchema,
  ProjectSchema,
  parseFixedReferenceId,
  RUN_COMPLETED_MESSAGE,
  RunEventSchema,
  debugEventsChannel,
  debugJson,
  statusPayload,
  type ErrorInfo,
  type Generation,
  type MediaVideoJob,
  type ProviderCost,
  type RunEvent,
} from '@ugc/core';
import { toDebugEvent, toRunEvent, type GenerationsRepo, type Repositories } from '@ugc/db';
import {
  FakeVideoProvider,
  getVideoProvider,
  isPreAcceptRateLimit,
  isProviderError,
  parseProviderCost,
  ProviderError,
  providerCostToCredit,
  type GenerateVideoOutput,
  type VideoProbe,
  type VideoModelInfo,
  type VideoProvider,
  type VideoProviderId,
} from '@ugc/providers';
import { keys, type Storage } from '@ugc/shared';
import { UnrecoverableError, Worker, type ConnectionOptions } from 'bullmq';
import type { ComposeService } from '../services/compose.js';
import type { CreditService } from '../services/credit.js';
import type { RunFinalizer } from '../services/runs.js';

export interface EventPublisher {
  /** Publish an already persisted envelope; do not insert it again. */
  publish(runId: string, event: RunEvent): Promise<void>;
}

/** One admin-debug timeline `step` written by the media worker (T-920). */
export type DebugStepInput = { projectId: string; runId: string; name: string; output: unknown };

/** Writes a debug step (never throws). Only called for a debug project's generation. */
export type DebugStepWriter = (step: DebugStepInput) => Promise<void>;

/**
 * T-920: the media worker owns the tail of a run, so it writes its part of the admin debug timeline
 * (`media_job_status`, final `run_finished`) itself — same collection, same per-run seq and same
 * Redis channel (`debug:<runId>`) as agent-service's `/internal/events` debug path.
 */
export function createDebugStepWriter(deps: {
  repos: Pick<Repositories, 'debugEvents'>;
  publish: (channel: string, payload: unknown) => Promise<unknown>;
  logger: { warn(fields: Record<string, unknown>, message: string): void };
}): DebugStepWriter {
  return async ({ projectId, runId, name, output }) => {
    try {
      const doc = await deps.repos.debugEvents.insert({
        projectId,
        runId,
        kind: 'step',
        name,
        input: null,
        output: debugJson(output),
        toolUseId: null,
        isError: false,
        at: new Date().toISOString(),
      });
      await deps.publish(debugEventsChannel(runId), toDebugEvent(doc));
    } catch (err) {
      deps.logger.warn({ projectId, runId, name, err }, 'media debug step failed (continuing)');
    }
  };
}

/**
 * T-921: the provider answered 429 to a request made BEFORE it accepted a job (nothing created, nothing
 * paid). `runMediaVideoJob` has already put the generation back to `queued`; the BullMQ wrapper turns
 * this into `worker.rateLimit(delayMs)` + `Worker.RateLimitError()` so the job returns to the queue
 * without spending an attempt and without a second provider submit in the meantime.
 */
export class MediaRateLimitedError extends Error {
  constructor(
    public readonly delayMs: number,
    message = 'Provider rate limit reached before the job was accepted',
  ) {
    super(message);
    this.name = 'MediaRateLimitedError';
  }
}

/** Cached stub provider per provider id (process-wide; tests inject their own). */
const stubProviders = new Map<VideoProviderId, VideoProvider>();

/** T-911 default: fake provider exposing the real adapter's model list when available. */
function stubVideoProvider(id: VideoProviderId): VideoProvider {
  const cached = stubProviders.get(id);
  if (cached) return cached;
  let models: VideoModelInfo[] | undefined;
  try {
    models = getVideoProvider(id).models();
  } catch {
    models = undefined;
  }
  const provider = new FakeVideoProvider({ id, ...(models ? { models } : {}), mode: 'success' });
  stubProviders.set(id, provider);
  return provider;
}

export type MediaGenerationsRepo = Pick<GenerationsRepo, 'markSucceeded' | 'markFailed'> & {
  claim(id: string): Promise<Generation | null>;
  requeue(generation: Generation): Promise<boolean>;
};

export type MediaRepos = {
  generations: MediaGenerationsRepo;
  projects: Pick<Repositories['projects'], 'get'>;
  events: Pick<Repositories['events'], 'insert'>;
};

/** The existing markRunning accepts running too, so use a stricter atomic claim here. */
export function createMediaVideoRepos(repos: Repositories): MediaRepos {
  const col = repos.collections.generations;
  return {
    projects: repos.projects,
    events: repos.events,
    generations: {
      markSucceeded: (id, result) => repos.generations.markSucceeded(id, result),
      markFailed: (id, error) => repos.generations.markFailed(id, error),
      claim: (id) =>
        col.findOneAndUpdate(
          { _id: id, status: 'queued' },
          [{ $set: { status: 'running', startedAt: { $ifNull: ['$startedAt', new Date()] } } }],
          { returnDocument: 'after' },
        ),
      async requeue(generation) {
        const result = await col.updateOne(
          { _id: generation._id, status: 'running', startedAt: generation.startedAt },
          { $set: { status: 'queued' } },
        );
        return result.modifiedCount === 1;
      },
    },
  };
}

export type Deps = {
  repos: MediaRepos;
  storage: Pick<Storage, 'getObject' | 'putObject'>;
  getVideoProvider(id: VideoProviderId): VideoProvider;
  /**
   * T-911: provider used when the generation is a stub (admin debug). Default: a
   * FakeVideoProvider with the real adapter's model list, so nothing is paid.
   */
  getStubVideoProvider?: (id: VideoProviderId) => VideoProvider;
  /**
   * T-917: bytes of a template's fixed reference image (`fixed:<key>` ids), read from the work_space
   * (not MinIO). Missing = the generation fails with INVALID_PARAMS before any provider call.
   */
  readFixedReference?: (templateSlug: string, key: string) => Promise<{ mime: string; data: Buffer }>;
  /** Wire @ugc/providers.probeVideo; null means ffprobe is unavailable (fail closed). */
  probe(data: Uint8Array): Promise<VideoProbe | null>;
  credit: Pick<CreditService, 'reserve' | 'finalize' | 'refund'>;
  /** env CREDIT_PER_USD: credit per USD when the provider reports its real cost. Default 1000. */
  creditPerUsd?: number;
  publisher: EventPublisher;
  /**
   * T-920: closes the run (run + project + assistant message + `run.completed|run.error` +
   * `run.locked`) when the generation reaches its FINAL state, because `generate_video` no longer
   * waits for the video. Idempotent (the run may already be closed by the watchdog/agent). Absent =
   * the worker leaves the run alone (unit tests that only exercise the generation).
   */
  finalizeRun?: RunFinalizer;
  /** T-920: admin debug timeline writer; used only when the generation's project is a debug project. */
  debugStep?: DebugStepWriter;
  /**
   * T-927: voice-over join. For a template with `voice` the worker does NOT tell the customer or close the
   * run when the video is stored: it hands the generation to the join (voice + video → compose → close).
   * Absent, or a template without `voice` = the flow above, unchanged.
   */
  compose?: Pick<ComposeService, 'isVoiceTemplate' | 'onVideoSucceeded' | 'onVideoFailed'>;
  logger: {
    error(fields: Record<string, unknown>, message: string): void;
    warn(fields: Record<string, unknown>, message: string): void;
  };
  /** BullMQ metadata, not part of the contract job payload. Zero-based failed attempts. */
  attemptsMade?: number;
  attempts?: number;
};

/** One provider call per claimed attempt. No process env or infrastructure opened here. */
export async function runMediaVideoJob(job: MediaVideoJob, deps: Deps): Promise<void> {
  const { generationId } = MediaVideoJobSchema.parse(job);
  const attemptsMade = deps.attemptsMade ?? 0;
  const attempts = Math.min(deps.attempts ?? MEDIA_VIDEO_JOB_OPTIONS.attempts, MEDIA_VIDEO_JOB_OPTIONS.attempts);
  if (!Number.isInteger(attemptsMade) || attemptsMade < 0 || !Number.isInteger(attempts) || attempts < 1) {
    throw new UnrecoverableError('Invalid media attempt metadata');
  }
  const claimed = await deps.repos.generations.claim(generationId);
  if (!claimed) return;
  const generation = GenerationSchema.parse(claimed);
  const context = { generationId, projectId: generation.projectId, runId: generation.runId };
  let accountId = DEFAULT_CREDIT_ACCOUNT_ID;
  let output: NonNullable<Generation['output']>;
  let actualCost: number;
  let providerJobId: string | null;
  let providerCost: ProviderCost | null = null;
  // T-911: stub = fake provider, no credit. Decided by the stored generation (never by the job
  // payload alone), so a stale/forged queue message cannot turn a paid run into a free one.
  // (a document written before T-911 has no `stub` field → not a stub)
  const stub = generation.stub === true;
  // T-920: the debug timeline is only written for an admin debug project (known once it is loaded).
  let debugProject = false;
  const note = async (name: string, output: unknown): Promise<void> => {
    if (!debugProject || !deps.debugStep) return;
    await deps.debugStep({ projectId: generation.projectId, runId: generation.runId, name, output });
  };

  try {
    if (attemptsMade >= attempts) throw new ProviderError('Attempt budget exhausted', 'PROVIDER_ERROR', false);
    const project = ProjectSchema.parse(await deps.repos.projects.get(generation.projectId));
    accountId = project.creditAccountId;
    debugProject = project.debug === true;
    await note('media_job_status', { jobId: generationId, status: 'running', stub, attempt: attemptsMade + 1 });
    const input = GenerateVideoToolInputSchema.parse({
      prompt: generation.masterPrompt,
      referenceImageIds: generation.referenceImageIds,
      ...generation.params,
    });
    if (generation.params.durationSec <= 0 || !Number.isFinite(generation.estimatedCost) || generation.estimatedCost < 0) {
      throw new ProviderError('Invalid reserved cost or duration', 'INVALID_PARAMS', false);
    }
    // Promise.all keeps the array order: referenceImageIds[i] is the model's "Image i+1".
    const referenceImages = await Promise.all(input.referenceImageIds.map(async (id) => {
      const fixedKey = parseFixedReferenceId(id);
      if (fixedKey !== null) {
        if (!deps.readFixedReference) {
          throw new ProviderError('Template fixed reference images are not available', 'INVALID_PARAMS', false);
        }
        try {
          const fixed = await deps.readFixedReference(generation.templateSlug, fixedKey);
          return { id, mime: fixed.mime, data: fixed.data };
        } catch (cause) {
          throw new ProviderError(
            `Template fixed reference image "${id}" cannot be loaded: ${(cause as Error).message}`,
            'INVALID_PARAMS',
            false,
            { cause },
          );
        }
      }
      const image = project.referenceImages.find((ref) => ref.id === id);
      if (!image) throw new ProviderError('Reference image does not belong to project', 'INVALID_PARAMS', false);
      return { id, mime: image.mime, data: await buffer(await deps.storage.getObject(image.key)) };
    }));
    // Adapters own image resizing/JPEG conversion. Never synthesize intermediate images.
    // A stub generation always goes through the fake provider, even when VIDEO_FAKE is off.
    const provider = stub
      ? (deps.getStubVideoProvider ?? stubVideoProvider)(generation.provider)
      : deps.getVideoProvider(generation.provider);
    const result: GenerateVideoOutput = await provider.generate({
      model: generation.model,
      prompt: input.prompt,
      referenceImages,
      ...generation.params,
    });
    if (result.mime !== 'video/mp4' || !Buffer.isBuffer(result.data) || result.data.length === 0) {
      throw new ProviderError('Invalid provider video output', 'PROVIDER_ERROR', false);
    }
    const probe = await deps.probe(result.data);
    if (!probe?.hasVideo || (probe.durationSec !== null && (!Number.isFinite(probe.durationSec) || probe.durationSec <= 0))) {
      throw new ProviderError('Video probe failed or ffprobe unavailable', 'PROVIDER_ERROR', false);
    }
    const durationSec = probe.durationSec;
    output = GenerationSchema.shape.output.unwrap().parse({
      key: keys.video(generation.projectId, generationId),
      mime: result.mime,
      durationSec,
      sizeBytes: result.data.length,
    });
    // Real provider cost wins when the adapter reports one (USD x CREDIT_PER_USD, kept fractional:
    // credit is a double and `deduct` accepts fractions). A malformed report must never fail a
    // video that is already paid for, so it is dropped and the formula below is used instead.
    providerCost = stub ? null : parseProviderCost(result.providerCost);
    if (!stub && result.providerCost != null && providerCost === null) {
      deps.logger.warn({ ...context, providerCost: result.providerCost }, 'Ignoring malformed provider cost');
    }
    if (stub) {
      // T-911: the fake provider is free; nothing was reserved.
      actualCost = 0;
    } else if (providerCost) {
      actualCost = providerCostToCredit(providerCost, deps.creditPerUsd ?? DEFAULT_CREDIT_PER_USD);
    } else {
      // Fallback: preserve the reservation's unit price even if admin changes pricing while queued.
      // ffprobe duration can be fractional; estimateCost intentionally only accepts integer requests.
      actualCost = durationSec === null
        ? generation.estimatedCost
        : generation.estimatedCost * (durationSec / generation.params.durationSec);
    }
    providerJobId = GenerationSchema.shape.providerJobId.parse(result.providerJobId);
    await deps.storage.putObject(output.key, result.data, output.mime);
  } catch (err) {
    deps.logger.warn({ ...context, err, attemptsMade }, 'Media generation attempt failed');
    if (isPreAcceptRateLimit(err)) {
      // 429 before the provider accepted anything: not a failure for the customer and not a spent
      // attempt. Defer (the watchdog still bounds the total wait via RUN_STALE_MS). A watchdog that
      // already won must not be resurrected.
      const delayMs = err.rateLimit.retryAfterMs ?? MEDIA_RATE_LIMIT_DEFAULT_DELAY_MS;
      if (await deps.repos.generations.requeue(generation)) {
        await note('media_job_status', {
          jobId: generationId, status: 'queued', stub, rateLimited: true, retryAfterMs: delayMs,
          error: { code: err.code, message: err.message },
        });
        throw new MediaRateLimitedError(delayMs, err.message);
      }
      return;
    }
    if (isProviderError(err) && err.retryable && attemptsMade + 1 < attempts) {
      // A watchdog may have won while the provider was running; never resurrect it.
      if (await deps.repos.generations.requeue(generation)) {
        await note('media_job_status', {
          jobId: generationId, status: 'queued', stub, retry: true, error: { code: err.code, message: err.message },
        });
        throw err;
      }
      return;
    }
    const code = isProviderError(err) ? err.code : 'INTERNAL';
    const error: ErrorInfo = { code, message: DEFAULT_ERROR_MESSAGES[code] };
    const failed = await deps.repos.generations.markFailed(generationId, error);
    if (!failed) return;
    await note('media_job_status', { jobId: generationId, status: 'failed', stub, error });
    let settlementError: unknown = null;
    try {
      if (!stub) await deps.credit.refund(generation.estimatedCost, { accountId, runId: generation.runId, generationId });
      await emit(deps, generation, { type: 'status', payload: statusPayload('video', 'error', error.message) });
    } catch (settlementFailure) {
      settlementError = settlementFailure;
      deps.logger.error({ ...context, err: settlementFailure }, 'Failed generation needs settlement/event reconciliation');
    }
    // T-927: a voice that was already paid for is recorded in `costs` (the video credit is refunded).
    await deps.compose?.onVideoFailed(generation);
    // T-920: the generation is final → this worker closes the run (also when the refund/event failed:
    // the customer must not wait for the watchdog).
    await closeRun(deps, generation, { status: 'failed', error, assistantMessage: error.message }, note, context);
    throw new UnrecoverableError(settlementError ? 'Media failure settlement failed' : error.message);
  }

  // Deliberately outside the provider catch: persistence/credit/event failures MUST NOT
  // trigger another paid provider call, a failed transition, or a full refund after success.
  const succeeded = await deps.repos.generations.markSucceeded(generationId, {
    output,
    actualCost,
    providerJobId,
    providerCost,
  });
  if (!succeeded) return;
  await note('media_job_status', {
    jobId: generationId, status: 'succeeded', stub, durationSec: output.durationSec, actualCost, providerCost,
  });
  if (actualCost > generation.estimatedCost) {
    // The video is delivered regardless. credit.deduct never charges beyond the reservation
    // (balance must not go negative), so the overrun is absorbed; actualCost/providerCost are
    // stored uncapped and the ledger note records "over estimate" for reconciliation.
    deps.logger.warn(
      { ...context, estimatedCost: generation.estimatedCost, actualCost, providerCost },
      'Generation cost exceeds reservation; charging the reserved amount only',
    );
  }
  let settlementError: unknown = null;
  // T-927: a voice-over template ends elsewhere (join → compose → close), after the video credit is settled.
  const voiceFlow = deps.compose ? await deps.compose.isVoiceTemplate(generation) : false; // never throws
  try {
    // T-911: a stub generation moves no credit at all (no reserve, no deduct, no refund).
    if (!stub) {
      await deps.credit.finalize(generation.estimatedCost, actualCost, { accountId, runId: generation.runId, generationId });
    }
    if (!voiceFlow) {
      await emit(deps, generation, { type: 'status', payload: statusPayload('video', 'done') });
      await emit(deps, generation, {
        type: 'artifact.created',
        payload: { generationId, videoUrl: ApiPaths.projectVideo(generation.projectId), durationSec: output.durationSec },
      });
    }
  } catch (err) {
    settlementError = err;
    deps.logger.error({ ...context, err }, 'Succeeded generation needs settlement/event reconciliation');
  }
  if (voiceFlow && deps.compose) {
    // Never throws. The customer-facing tail (status done, artifact, run.completed/locked) is sent by the
    // compose service once the voice is mixed in, or once the raw video is chosen as the fallback.
    await deps.compose.onVideoSucceeded(succeeded);
    if (settlementError) throw new UnrecoverableError('Media success settlement failed');
    return;
  }
  // T-920: the generation is final → this worker closes the run (status video done → artifact.created
  // → run.completed → run.locked). The video exists, so the run is closed `completed` even when a
  // credit/event step above failed (that is logged for reconciliation).
  await closeRun(deps, generation, { status: 'completed', assistantMessage: RUN_COMPLETED_MESSAGE }, note, context);
  if (settlementError) throw new UnrecoverableError('Media success settlement failed');
}

/**
 * T-920: close the run through the shared finalizer, then write the last debug step (`run_finished`,
 * the step the admin console waits for). Never throws: a failure here is logged and the watchdog
 * reconciles a run that stays `running`.
 */
async function closeRun(
  deps: Deps,
  generation: Generation,
  outcome: { status: 'completed' | 'failed'; error?: ErrorInfo; assistantMessage: string },
  note: (name: string, output: unknown) => Promise<void>,
  context: Record<string, unknown>,
): Promise<void> {
  if (!deps.finalizeRun) return;
  let closedByWorker: boolean | null = null;
  try {
    ({ closed: closedByWorker } = await deps.finalizeRun({
      runId: generation.runId,
      status: outcome.status,
      error: outcome.error ?? null,
      assistantMessage: outcome.assistantMessage,
    }));
  } catch (err) {
    deps.logger.error({ ...context, err }, 'Generation is final but the run could not be closed; watchdog will reconcile');
  }
  await note('run_finished', {
    status: outcome.status,
    error: outcome.error ?? null,
    generation: { id: generation._id, status: outcome.status === 'completed' ? 'succeeded' : 'failed' },
    source: 'media_worker',
    // false = the run was already closed (watchdog/agent) so nothing was emitted; null = closing failed.
    closedByWorker,
  });
}

type MediaEvent = Pick<RunEvent<'status'>, 'type' | 'payload'> | Pick<RunEvent<'artifact.created'>, 'type' | 'payload'>;

async function emit(deps: Deps, generation: Generation, event: MediaEvent): Promise<void> {
  // Same persistence-before-publish order as shared.emitEvent; the publisher seam accepts
  // a full envelope so tests and the future Redis wiring never need a live connection.
  const doc = await deps.repos.events.insert({ projectId: generation.projectId, runId: generation.runId, ...event });
  await deps.publisher.publish(generation.runId, RunEventSchema.parse(toRunEvent(doc)));
}

export type MediaWorkerOptions = {
  connection: ConnectionOptions;
  /** BullMQ queue this worker consumes (`mediaVideoQueueName(provider, model)` or the legacy `media.video`). */
  queueName: string;
  /** Jobs processed at once = the effective (-1) concurrency of the model (T-921). */
  concurrency: number;
  /** Generations started per minute = the effective (-1) perMin of the model (T-921). */
  perMin: number;
};

/**
 * One worker per video queue (T-921). T-011 owns startup/shutdown; T-015 enqueues with
 * MEDIA_VIDEO_JOB_OPTIONS + jobId=generationId.
 */
export function createMediaVideoWorker(
  deps: Omit<Deps, 'attempts' | 'attemptsMade'>,
  options: MediaWorkerOptions,
): Worker<MediaVideoJob, void> {
  const worker: Worker<MediaVideoJob, void> = new Worker<MediaVideoJob, void>(options.queueName, async (job) => {
    try {
      await runMediaVideoJob(job.data, {
        ...deps,
        attemptsMade: job.attemptsMade,
        attempts: job.opts.attempts ?? MEDIA_VIDEO_JOB_OPTIONS.attempts,
      });
    } catch (err) {
      if (err instanceof MediaRateLimitedError) {
        // Pause THIS queue for the provider's Retry-After and hand the job back without an attempt.
        await worker.rateLimit(err.delayMs);
        throw Worker.RateLimitError();
      }
      throw err;
    }
  }, {
    connection: options.connection,
    concurrency: options.concurrency,
    limiter: { max: options.perMin, duration: 60_000 },
    // An interrupted paid call is ambiguous: let watchdog refund, never reissue on stall.
    maxStalledCount: 0,
  });
  worker.on('error', (err) => deps.logger.error({ err, queue: options.queueName }, 'Media worker error'));
  return worker;
}
