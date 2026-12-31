// Voice + video join and the tail of a voice-over run (T-927, contracts/14-voice-and-video-service.md).
//
// A template with `voice` produces TWO independent things: the video (media.video worker, minutes) and the
// voice clip (`POST /internal/voice`, seconds), in any order. Only when both exist can the run end:
//
//   video succeeded  ─┐
//                     ├─►  join ─► compose pending ─► `video.compose` ─► (video-service) ─► result ─┐
//   voice succeeded  ─┘      │                                                                       │
//                            └─ voice failed / never created ─► raw video + VOICE_FAILED ───────────┤
//                               compose failed / timed out    ─► raw video + COMPOSE_FAILED ────────┤
//                                                                                                     ▼
//                         costs (USD) → status video done → artifact.created → run.completed → run.locked
//                                       (+ the voice credit when the voice really reached the video)
//
// The join is triggered from four places and is IDEMPOTENT, so a duplicate trigger is harmless:
//   * the media worker after the video is stored           (`onVideoSucceeded`)
//   * the voice route after the clip row is written         (`onVoiceSettled`)
//   * the agent hand-off route                              (`onAgentHandedOff`)
//   * the watchdog sweep (`reconcile`), for what nobody woke up
// Every transition that ends the story has exactly one winner (conditional Mongo update), and only the
// winner settles and closes the run:
//   none → pending   (`setCompose(..., ['none'])`)       the one that enqueues `video.compose`
//   none → skipped   (voice failed / not created / video-service absent in a stub run)
//   pending → succeeded (`markComposed`) | pending → failed (`setCompose(..., ['pending'])`)
//
// WHEN DOES THE JOIN WAIT FOR THE VOICE? (the video is done, the voice clip is not `succeeded` yet)
//   T-928: the voice is generated asynchronously (`voice.generate`), so the clip row says what is going on:
//   * clip `pending`  -> WAIT (a worker is synthesizing it), at most `VOICE_GENERATE_TIMEOUT_MS` counted from
//                        the moment it was enqueued (`clip.createdAt`); past that the clip is failed
//                        (`pending → failed`, no cost) and the raw video is delivered with `VOICE_FAILED`;
//   * clip `failed`   -> raw video + `VOICE_FAILED` at once;
//   * no clip yet     -> wait ONLY while the agent can still call `generate_voice` (run `running` AND no
//                        hand-off, `agentFinishedAt` empty), never longer than VOICE_WAIT_AFTER_VIDEO_MS after
//                        the video finished; an agent that handed off without a clip, a closed run or that
//                        deadline -> raw video + `VOICE_FAILED`.
//   The clip settling (`onVoiceSettled`), the hand-off (`onAgentHandedOff`) or the watchdog tick (`reconcile`)
//   each re-run the join, so a wait never needs a timer in this process.
//
// Credit: the video credit is settled by the media worker as before (`deduct`: never more than the
// reservation). The voice is charged on top (`credit.charge`) only when the voice REALLY reached the
// delivered video (compose succeeded) and this call is the one that closed the run. USD costs
// (`generation.costs`) always record what was really spent, including a voice that was not delivered.
import {
  ApiPaths,
  COMPOSE_STALE_MS,
  DEFAULT_CREDIT_ACCOUNT_ID,
  DEFAULT_CREDIT_PER_USD,
  GenerationOutputSchema,
  RUN_COMPLETED_MESSAGE,
  RunEventSchema,
  VIDEO_COMPOSE_MIX_DEFAULTS,
  VOICE_GENERATE_TIMEOUT_MS,
  VOICE_WAIT_AFTER_VIDEO_MS,
  VideoComposeJobSchema,
  VideoComposeResultSchema,
  buildGenerationCosts,
  composedVideoKey,
  creditToUsd,
  statusPayload,
  usdToCredit,
  type ComposeError,
  type ComposeMix,
  type Generation,
  type GenerationWarning,
  type Run,
  type RunEvent,
  type VideoComposeJob,
  type VoiceClip,
} from '@ugc/core';
import { toRunEvent, type ComposeFrom, type Repositories, type SetComposeInput } from '@ugc/db';
import type { Storage } from '@ugc/shared';
import type { DebugStepWriter, EventPublisher } from '../workers/media-video.js';
import type { CreditService } from './credit.js';
import type { RunFinalizer } from './runs.js';

type Logger = {
  info?(fields: Record<string, unknown>, message: string): void;
  warn(fields: Record<string, unknown>, message: string): void;
  error(fields: Record<string, unknown>, message: string): void;
};

/** Mongo surface of the compose service; `createComposeRepos` adapts the real repositories. */
export type ComposeRepos = {
  generations: Pick<
    Repositories['generations'],
    'get' | 'getByRunId' | 'setCompose' | 'markComposed' | 'setCosts' | 'addWarning'
  > & {
    /** `compose.status = pending` and `compose.startedAt` before `before` (watchdog). */
    listComposePendingBefore(before: Date): Promise<Generation[]>;
    /** Succeeded generations without any `compose` whose run is still `running` (candidates for the voice wait). */
    listAwaitingVoice(): Promise<Generation[]>;
  };
  runs: Pick<Repositories['runs'], 'get'>;
  projects: Pick<Repositories['projects'], 'get'>;
  voiceClips: Pick<Repositories['voiceClips'], 'getByRunId' | 'settle' | 'listPendingBefore'>;
  events: Pick<Repositories['events'], 'insert'>;
};

export function createComposeRepos(repos: Repositories): ComposeRepos {
  const generations = repos.collections.generations;
  const runs = repos.collections.runs;
  return {
    generations: {
      get: (id) => repos.generations.get(id),
      getByRunId: (runId) => repos.generations.getByRunId(runId),
      setCompose: (id, input, from) => repos.generations.setCompose(id, input, from),
      markComposed: (id, result) => repos.generations.markComposed(id, result),
      setCosts: (id, costs) => repos.generations.setCosts(id, costs),
      addWarning: (id, warning) => repos.generations.addWarning(id, warning),
      listComposePendingBefore: (before) =>
        generations.find({ 'compose.status': 'pending', 'compose.startedAt': { $lt: before } }).toArray(),
      async listAwaitingVoice() {
        const open = await runs.find({ status: 'running' }).toArray();
        if (open.length === 0) return [];
        return generations
          .find({ runId: { $in: open.map((run) => run._id) }, status: 'succeeded', compose: { $exists: false } })
          .toArray();
      },
    },
    runs: repos.runs,
    projects: repos.projects,
    voiceClips: repos.voiceClips,
    events: repos.events,
  };
}

export type ComposeServiceDeps = {
  repos: ComposeRepos;
  /** Does the template (work_space) have a `voice`? Errors are treated as "no" (the old flow). */
  templateHasVoice(templateSlug: string): Promise<boolean>;
  storage: Pick<Storage, 'statObject'>;
  /** `ctx.queues.videoCompose.add` (jobId = generationId, VIDEO_COMPOSE_JOB_OPTIONS). */
  enqueueCompose(job: VideoComposeJob): Promise<void>;
  /**
   * Is a video-service consuming `video.compose`? Only asked for a STUB (debug) generation: without a
   * consumer the stub run finishes at once with `compose: skipped` instead of waiting for the watchdog.
   * A real run always enqueues (the service may just be restarting; the watchdog is the safety net).
   */
  hasComposeWorker?: () => Promise<boolean>;
  credit: Pick<CreditService, 'charge'>;
  /** env CREDIT_PER_USD. */
  creditPerUsd?: number;
  publisher: EventPublisher;
  /** Closes the run (idempotent) — the same function as the media worker. */
  finalizeRun: RunFinalizer;
  debugStep?: DebugStepWriter;
  logger: Logger;
  mix?: ComposeMix;
  /** Default VOICE_WAIT_AFTER_VIDEO_MS (no clip yet, agent still running). */
  voiceWaitMs?: number;
  /** Default VOICE_GENERATE_TIMEOUT_MS (a `pending` clip is failed after this, counted from its enqueue). */
  voiceGenerateTimeoutMs?: number;
  /** Default COMPOSE_STALE_MS. */
  composeStaleMs?: number;
  now?: () => Date;
};

export type ComposeResultOutcome =
  | { handled: 'succeeded' | 'failed' }
  /** Nothing to do: unknown generation, already settled (duplicate / late result), run mismatch. */
  | { handled: 'ignored'; reason: string };

export type ComposeService = {
  /** Is this generation's template a voice-over one? Never throws. */
  isVoiceTemplate(generation: Pick<Generation, 'templateSlug'>): Promise<boolean>;
  /** The video is stored and settled: run the join. Never throws (the watchdog reconciles). */
  onVideoSucceeded(generation: Generation): Promise<void>;
  /** The video failed: record a voice that was already paid for. Never throws. */
  onVideoFailed(generation: Generation): Promise<void>;
  /** A voice clip row was written (succeeded or failed). Never throws. */
  onVoiceSettled(runId: string): Promise<void>;
  /** The agent session ended (run hand-off). Never throws. */
  onAgentHandedOff(runId: string): Promise<void>;
  /** One `video.compose.result` (idempotent). Throws only for a transient problem worth a BullMQ retry. */
  handleResult(raw: unknown): Promise<ComposeResultOutcome>;
  /** Watchdog: compose pending too long, voice waited too long. Never throws. */
  reconcile(): Promise<{ composeTimedOut: number; voiceTimedOut: number; voiceClipsExpired: number }>;
  /**
   * Watchdog, for a run past RUN_STALE_MS: when its generation already has a video, deliver it instead of
   * failing the run. True = the generation was taken care of (the watchdog must not fail the run).
   */
  rescueRun(run: Run): Promise<boolean>;
};

const COMPOSE_ENQUEUE_FAILED: ComposeError = {
  code: 'COMPOSE_FAILED',
  message: 'Không đưa được việc ghép giọng vào hàng đợi.',
};

/** admin-only warning texts (never shown to the customer). */
const warn = {
  voice: (reason: string): GenerationWarning => ({
    code: 'VOICE_FAILED',
    message: `Không có giọng đọc, đã giao video gốc không VO (${reason}).`.slice(0, 2000),
  }),
  compose: (error: ComposeError): GenerationWarning => ({
    code: 'COMPOSE_FAILED',
    message: `Ghép giọng vào video lỗi, đã giao video gốc không VO (${error.code}: ${error.message}).`.slice(0, 2000),
  }),
};

export function createComposeService(deps: ComposeServiceDeps): ComposeService {
  const { repos, logger } = deps;
  const now = deps.now ?? (() => new Date());
  const creditPerUsd = deps.creditPerUsd ?? DEFAULT_CREDIT_PER_USD;
  const voiceWaitMs = deps.voiceWaitMs ?? VOICE_WAIT_AFTER_VIDEO_MS;
  const voiceGenerateTimeoutMs = deps.voiceGenerateTimeoutMs ?? VOICE_GENERATE_TIMEOUT_MS;
  const composeStaleMs = deps.composeStaleMs ?? COMPOSE_STALE_MS;
  const mix: ComposeMix = deps.mix ?? { ...VIDEO_COMPOSE_MIX_DEFAULTS };

  /** Debug timeline step; only for a debug project, never throws. */
  async function note(generation: Pick<Generation, 'projectId' | 'runId'>, name: string, output: unknown): Promise<void> {
    if (!deps.debugStep) return;
    try {
      const project = await repos.projects.get(generation.projectId);
      if (project?.debug !== true) return;
      await deps.debugStep({ projectId: generation.projectId, runId: generation.runId, name, output });
    } catch (err) {
      logger.warn({ runId: generation.runId, name, err }, 'compose debug step failed (continuing)');
    }
  }

  async function emitRunEvent(
    generation: Generation,
    event:
      | Pick<RunEvent<'status'>, 'type' | 'payload'>
      | Pick<RunEvent<'artifact.created'>, 'type' | 'payload'>,
  ): Promise<void> {
    // Same persistence-before-publish order as the media worker.
    const doc = await repos.events.insert({ projectId: generation.projectId, runId: generation.runId, ...event });
    await deps.publisher.publish(generation.runId, RunEventSchema.parse(toRunEvent(doc)));
  }

  async function isVoiceTemplate(generation: Pick<Generation, 'templateSlug'>): Promise<boolean> {
    try {
      return await deps.templateHasVoice(generation.templateSlug);
    } catch (err) {
      logger.warn({ templateSlug: generation.templateSlug, err }, 'cannot read the template voice config; treating as no voice');
      return false;
    }
  }

  // --- costs -----------------------------------------------------------------------------------

  /** USD of the video: the provider's real cost, else the credit estimate converted back; a stub is free. */
  function videoUsdOf(generation: Generation): number {
    if (generation.stub === true) return 0;
    if (generation.providerCost) return generation.providerCost.amount;
    return creditToUsd(generation.actualCost ?? generation.estimatedCost, creditPerUsd);
  }

  /** Overwrite `generation.costs` with what was really spent (never throws). */
  async function recordCosts(generation: Generation, clip: VoiceClip | null, video: 'spent' | 'none'): Promise<void> {
    try {
      const voiceUsd = clip?.status === 'succeeded' ? clip.costUsd : 0;
      await repos.generations.setCosts(
        generation._id,
        buildGenerationCosts({ videoUsd: video === 'spent' ? videoUsdOf(generation) : 0, voiceUsd }),
      );
    } catch (err) {
      logger.error({ generationId: generation._id, err }, 'could not record generation costs');
    }
  }

  // --- the tail: costs → events → close the run → voice credit ------------------------------------

  /**
   * The generation has its FINAL video (`generation.output`): record costs, tell the customer, close the run.
   * `voiceMixed` = the voice really is in that video (then its credit is charged once the run is closed).
   * Never throws.
   */
  async function deliver(generation: Generation, clip: VoiceClip | null, voiceMixed: boolean): Promise<void> {
    const context = { generationId: generation._id, projectId: generation.projectId, runId: generation.runId };
    let closedByUs: boolean | null = null;
    try {
      await recordCosts(generation, clip, 'spent');
      const run = await repos.runs.get(generation.runId);
      if (run?.status === 'running' && generation.output) {
        // A failed event is logged; the customer must not wait for the watchdog because Redis blinked.
        try {
          await emitRunEvent(generation, { type: 'status', payload: statusPayload('video', 'done') });
          await emitRunEvent(generation, {
            type: 'artifact.created',
            payload: {
              generationId: generation._id,
              videoUrl: ApiPaths.projectVideo(generation.projectId),
              durationSec: generation.output.durationSec,
            },
          });
        } catch (err) {
          logger.error({ ...context, err }, 'delivered generation needs event reconciliation');
        }
        ({ closed: closedByUs } = await deps.finalizeRun({
          runId: generation.runId,
          status: 'completed',
          error: null,
          assistantMessage: RUN_COMPLETED_MESSAGE,
        }));
      } else {
        closedByUs = false; // closed already (watchdog/agent): nothing to emit, nothing to charge
      }
      if (closedByUs && voiceMixed && clip?.status === 'succeeded' && generation.stub !== true && clip.costUsd > 0) {
        await chargeVoice(generation, clip);
      }
    } catch (err) {
      logger.error({ ...context, err }, 'delivering the generation failed; watchdog will reconcile');
    }
    await note(generation, 'run_finished', {
      status: 'completed',
      error: null,
      generation: { id: generation._id, status: 'succeeded' },
      source: 'media_worker',
      closedByWorker: closedByUs,
      compose: generation.compose?.status ?? null,
      warnings: generation.warnings?.map((w) => w.code) ?? [],
    });
  }

  /** Voice credit on top of the reservation. A customer who cannot cover it still keeps the video. */
  async function chargeVoice(generation: Generation, clip: VoiceClip): Promise<void> {
    const amount = usdToCredit(clip.costUsd, creditPerUsd);
    try {
      const project = await repos.projects.get(generation.projectId);
      const charged = await deps.credit.charge(amount, {
        accountId: project?.creditAccountId ?? DEFAULT_CREDIT_ACCOUNT_ID,
        runId: generation.runId,
        generationId: generation._id,
        note: 'voice-over',
      });
      await note(generation, 'voice_charged', { credit: amount, costUsd: clip.costUsd, charged });
    } catch (err) {
      logger.error(
        { generationId: generation._id, runId: generation.runId, amount, err },
        'voice credit could not be charged (customer keeps the video) — reconcile manually',
      );
      await note(generation, 'voice_charged', { credit: amount, costUsd: clip.costUsd, charged: false, error: { code: 'INSUFFICIENT_CREDIT', message: 'Không trừ được credit phần giọng đọc.' } });
    }
  }

  // --- the fallback paths ------------------------------------------------------------------------

  /** Deliver the raw video. `compose` is the terminal state to record; the guard picks the single winner. */
  async function finishWithRawVideo(
    generation: Generation,
    clip: VoiceClip | null,
    outcome: {
      compose: SetComposeInput;
      from: ComposeFrom[];
      warning?: GenerationWarning;
      steps: [name: string, output: unknown][];
    },
  ): Promise<boolean> {
    const won = await repos.generations.setCompose(generation._id, outcome.compose, outcome.from);
    if (!won) return false;
    if (outcome.warning) {
      try {
        await repos.generations.addWarning(generation._id, outcome.warning);
      } catch (err) {
        logger.error({ generationId: generation._id, err }, 'could not store the generation warning');
      }
    }
    for (const [name, output] of outcome.steps) await note(won, name, output);
    const withWarning: Generation = outcome.warning
      ? { ...won, warnings: [...(won.warnings ?? []).filter((w) => w.code !== outcome.warning!.code), outcome.warning] }
      : won;
    await deliver(withWarning, clip, false);
    return true;
  }

  /** No voice in the video: failed clip, no clip (agent gave up / handed off / waited too long). */
  async function fallbackVoice(generation: Generation, clip: VoiceClip | null, reason: string): Promise<void> {
    const error = clip?.error ?? { code: 'VOICE_MISSING', message: reason };
    await finishWithRawVideo(generation, clip, {
      compose: { status: 'skipped' },
      from: ['none'],
      warning: warn.voice(reason),
      steps: [
        // A failed clip already wrote its own `voice_failed` step (voice service); only a missing clip needs one.
        ...(clip ? [] : [['voice_failed', { error: { code: error.code, message: error.message } }] as [string, unknown]]),
        ['compose_fallback', { reason: 'no voice-over, raw video delivered', error: { code: error.code, message: reason } }],
      ],
    });
  }

  async function failCompose(generation: Generation, error: ComposeError, from: ComposeFrom[] = ['pending']): Promise<boolean> {
    const clip = await repos.voiceClips.getByRunId(generation.runId);
    return finishWithRawVideo(generation, clip, {
      compose: { status: 'failed', error },
      from,
      warning: warn.compose(error),
      steps: [
        ['compose_failed', { error }],
        ['compose_fallback', { reason: 'compose failed, raw video delivered', error }],
      ],
    });
  }

  // --- pending voice clips -------------------------------------------------------------------------

  const VOICE_TIMEOUT_ERROR = { code: 'TIMEOUT', message: 'Giọng đọc quá thời gian cho phép.' } as const;

  /**
   * A `pending` clip that waited longer than VOICE_GENERATE_TIMEOUT_MS: fail it (no cost, the late worker
   * result is dropped). Returns the failed clip, or null when somebody settled it first (the caller re-reads).
   */
  async function expirePendingClip(clip: VoiceClip): Promise<VoiceClip | null> {
    const failed = await repos.voiceClips.settle(clip._id, {
      status: 'failed',
      key: null,
      durationSec: null,
      costUsd: 0,
      error: { ...VOICE_TIMEOUT_ERROR },
    });
    if (failed) {
      await note(clip, 'voice_failed', {
        code: VOICE_TIMEOUT_ERROR.code,
        message: VOICE_TIMEOUT_ERROR.message,
        reason: `clip still pending ${Math.round((now().getTime() - clip.createdAt.getTime()) / 1000)}s after it was queued`,
        characters: clip.characters,
      });
    }
    return failed;
  }

  const isOverdue = (clip: VoiceClip): boolean => now().getTime() - clip.createdAt.getTime() >= voiceGenerateTimeoutMs;

  // --- the join ----------------------------------------------------------------------------------

  async function startCompose(generation: Generation, clip: VoiceClip & { key: string }): Promise<void> {
    const video = generation.output;
    if (!video) return;
    const pending = await repos.generations.setCompose(generation._id, { status: 'pending' }, ['none']);
    if (!pending) return; // another trigger won the join
    if (generation.stub === true && deps.hasComposeWorker) {
      let alive: boolean;
      try {
        alive = await deps.hasComposeWorker();
      } catch {
        alive = true; // cannot tell: assume it runs
      }
      if (!alive) {
        await finishWithRawVideo(pending, clip, {
          compose: { status: 'skipped' },
          from: ['pending'],
          steps: [['compose_fallback', { reason: 'video-service is not running (stub run): compose skipped, raw video delivered' }]],
        });
        return;
      }
    }
    const job = VideoComposeJobSchema.parse({
      generationId: generation._id,
      runId: generation.runId,
      projectId: generation.projectId,
      videoKey: video.key,
      voiceKey: clip.key,
      outputKey: composedVideoKey(generation.projectId, generation._id),
      mix,
      // The voice must not outlast the real video; params.durationSec only when ffprobe gave no length.
      fit: { mode: 'trim-silence', maxDurationSec: video.durationSec ?? generation.params.durationSec },
      // T-939: video-service speeds the track up before fitting it (clip without a tempo = natural speed).
      ...(clip.tempo !== undefined ? { voiceTempo: clip.tempo } : {}),
    });
    // Written before the enqueue so the timeline never shows the result ahead of the start.
    await note(pending, 'compose_started', {
      generationId: generation._id,
      voiceKey: clip.key,
      videoDurationSec: video.durationSec,
      voiceDurationSec: clip.durationSec,
      voiceTempo: job.voiceTempo ?? 1,
      mix: job.mix,
      fit: job.fit,
    });
    try {
      await deps.enqueueCompose(job);
    } catch (err) {
      logger.error({ generationId: generation._id, err }, 'video.compose enqueue failed; falling back to the raw video');
      await failCompose(pending, COMPOSE_ENQUEUE_FAILED);
      return;
    }
  }

  /**
   * The join. `announce` = the first call after the video finished (note that we are waiting).
   * Returns without doing anything while either side is missing.
   */
  async function join(generationId: string, announce = false): Promise<void> {
    const generation = await repos.generations.get(generationId);
    if (!generation) return;
    if (generation.status === 'failed') {
      await recordWastedVoice(generation);
      return;
    }
    // Video not final yet (the media worker will join when it is) or the story is already decided.
    if (generation.status !== 'succeeded' || !generation.output || generation.compose) return;
    if (!(await isVoiceTemplate(generation))) return;

    const clip = await repos.voiceClips.getByRunId(generation.runId);
    if (clip?.status === 'succeeded' && clip.key) {
      await startCompose(generation, { ...clip, key: clip.key });
      return;
    }
    if (clip?.status === 'pending') {
      // The voice worker is on it. Wait, but never past the clip's own deadline.
      if (isOverdue(clip)) {
        const failed = await expirePendingClip(clip);
        if (failed) await fallbackVoice(generation, failed, 'voice clip timed out while pending');
        else await join(generationId); // settled meanwhile: decide again (succeeded or failed now)
      } else if (announce) {
        await note(generation, 'compose_waiting_voice', {
          reason: 'video is ready, the voice-over is still being generated',
          audioId: clip._id,
          maxWaitMs: voiceGenerateTimeoutMs,
        });
      }
      return;
    }
    if (clip) {
      await fallbackVoice(generation, clip, `voice clip failed: ${clip.error?.code ?? 'unknown'}`);
      return;
    }

    // No clip yet: wait only while the agent could still create one, and only for a bounded time.
    const run = await repos.runs.get(generation.runId);
    const agentDone = !run || run.status !== 'running' || (run.agentFinishedAt ?? null) !== null;
    const waitedMs = now().getTime() - (generation.finishedAt?.getTime() ?? now().getTime());
    if (agentDone) {
      await fallbackVoice(generation, null, 'the agent finished without calling generate_voice');
    } else if (waitedMs >= voiceWaitMs) {
      await fallbackVoice(generation, null, `no voice clip ${Math.round(waitedMs / 1000)}s after the video`);
    } else if (announce) {
      await note(generation, 'compose_waiting_voice', {
        reason: 'video is ready, waiting for generate_voice (the agent has not finished)',
        maxWaitMs: voiceWaitMs,
      });
    }
  }

  /** Voice paid, video failed: the video credit was refunded, the voice cost is only recorded. */
  async function recordWastedVoice(generation: Generation): Promise<void> {
    const clip = await repos.voiceClips.getByRunId(generation.runId);
    if (!clip || clip.status !== 'succeeded' || clip.costUsd <= 0) return;
    await recordCosts(generation, clip, 'none');
    await note(generation, 'voice_unused', {
      reason: 'video generation failed: video credit refunded, the voice cost is recorded but not charged',
      costUsd: clip.costUsd,
      audioId: clip._id,
    });
  }

  const safely = async (label: string, context: Record<string, unknown>, fn: () => Promise<void>): Promise<void> => {
    try {
      await fn();
    } catch (err) {
      logger.error({ ...context, err }, `${label} failed; watchdog will reconcile`);
    }
  };

  // --- video.compose.result ------------------------------------------------------------------------

  async function handleResult(raw: unknown): Promise<ComposeResultOutcome> {
    const result = VideoComposeResultSchema.parse(raw);
    const generation = await repos.generations.get(result.generationId);
    if (!generation || generation.runId !== result.runId) {
      logger.warn({ generationId: result.generationId, runId: result.runId }, 'compose result for an unknown generation, ignored');
      return { handled: 'ignored', reason: 'unknown generation' };
    }
    if (generation.compose?.status !== 'pending') {
      // Duplicate delivery, or the watchdog already fell back to the raw video: the first outcome stands.
      return { handled: 'ignored', reason: `compose is ${generation.compose?.status ?? 'absent'}` };
    }

    if (result.status === 'failed') {
      const error: ComposeError = { code: result.error.code, message: result.error.message };
      const won = await failCompose(generation, error);
      return won ? { handled: 'failed' } : { handled: 'ignored', reason: 'lost the race' };
    }

    const expectedKey = composedVideoKey(generation.projectId, generation._id);
    if (result.outputKey !== expectedKey || !generation.output) {
      const won = await failCompose(generation, {
        code: 'COMPOSE_FAILED',
        message: 'Kết quả ghép không khớp video (outputKey sai).',
      });
      return won ? { handled: 'failed' } : { handled: 'ignored', reason: 'lost the race' };
    }
    // A missing/unreadable object is usually transient (MinIO): throw → BullMQ retries; after the last
    // attempt the watchdog (COMPOSE_STALE_MS) falls back to the raw video.
    const stat = await deps.storage.statObject(result.outputKey);
    const output = GenerationOutputSchema.parse({
      key: result.outputKey,
      mime: 'video/mp4',
      durationSec: result.durationSec ?? generation.output.durationSec,
      sizeBytes: stat.size,
    });
    const composed = await repos.generations.markComposed(generation._id, {
      output,
      ...(result.fitApplied ? { fitApplied: result.fitApplied } : {}),
    });
    if (!composed) return { handled: 'ignored', reason: 'lost the race' };
    const clip = await repos.voiceClips.getByRunId(composed.runId);
    await note(composed, 'compose_succeeded', {
      outputKey: output.key,
      durationSec: output.durationSec,
      fitApplied: result.fitApplied ?? null,
    });
    await deliver(composed, clip, true);
    return { handled: 'succeeded' };
  }

  // --- watchdog ------------------------------------------------------------------------------------

  async function reconcile(): Promise<{ composeTimedOut: number; voiceTimedOut: number; voiceClipsExpired: number }> {
    const stats = { composeTimedOut: 0, voiceTimedOut: 0, voiceClipsExpired: 0 };
    try {
      // T-928: clips stuck `pending` (worker crashed / queue lost) are failed; their run then joins below or
      // in `onVoiceSettled` (no cost: nothing was stored).
      const clipsBefore = new Date(now().getTime() - voiceGenerateTimeoutMs);
      for (const clip of await repos.voiceClips.listPendingBefore(clipsBefore)) {
        await safely('voice clip timeout', { audioId: clip._id, runId: clip.runId }, async () => {
          if (!(await expirePendingClip(clip))) return;
          stats.voiceClipsExpired += 1;
          const generation = await repos.generations.getByRunId(clip.runId);
          if (generation) await join(generation._id);
        });
      }
      const before = new Date(now().getTime() - composeStaleMs);
      for (const generation of await repos.generations.listComposePendingBefore(before)) {
        await safely('compose timeout', { generationId: generation._id }, async () => {
          const error: ComposeError = { code: 'COMPOSE_TIMEOUT', message: 'Ghép giọng quá thời gian cho phép.' };
          if (await failCompose(generation, error)) stats.composeTimedOut += 1;
        });
      }
      for (const generation of await repos.generations.listAwaitingVoice()) {
        // join() is cheap and idempotent: it also catches an agent that handed off while nobody was looking.
        await safely('voice wait', { generationId: generation._id }, async () => {
          const before = await repos.generations.get(generation._id);
          if (before?.compose) return;
          await join(generation._id);
          if ((await repos.generations.get(generation._id))?.compose?.status === 'skipped') stats.voiceTimedOut += 1;
        });
      }
    } catch (err) {
      logger.error({ err }, 'compose reconcile failed');
    }
    return stats;
  }

  async function rescueRun(run: Run): Promise<boolean> {
    try {
      const generation = await repos.generations.getByRunId(run._id);
      if (!generation || generation.status !== 'succeeded' || !generation.output) return false;
      // Old templates keep the old behaviour (the watchdog fails a run its worker never closed).
      if (!generation.compose && !(await isVoiceTemplate(generation))) return false;
      switch (generation.compose?.status) {
        case undefined: {
          // Past the run deadline there is no point in waiting any longer for a voice (a pending clip too).
          let clip = await repos.voiceClips.getByRunId(generation.runId);
          if (clip?.status === 'pending') clip = (await expirePendingClip(clip)) ?? (await repos.voiceClips.getByRunId(generation.runId));
          if (clip?.status === 'succeeded' && clip.key) {
            // A clip exists but the join never ran: nothing was enqueued, go straight to the raw video.
            await failCompose(
              generation,
              { code: 'COMPOSE_TIMEOUT', message: 'Hết thời gian xử lý trước khi ghép giọng.' },
              ['none'],
            );
          } else {
            await fallbackVoice(generation, clip, 'run deadline reached without a voice clip');
          }
          return true;
        }
        case 'pending':
          await failCompose(generation, { code: 'COMPOSE_TIMEOUT', message: 'Hết thời gian xử lý trước khi ghép giọng xong.' });
          return true;
        default: {
          // Decided (succeeded / failed / skipped) but the run was never closed (crash in the tail).
          const clip = await repos.voiceClips.getByRunId(generation.runId);
          await deliver(generation, clip, generation.compose?.status === 'succeeded');
          return true;
        }
      }
    } catch (err) {
      logger.error({ runId: run._id, err }, 'rescuing a stale voice-over run failed');
      return false;
    }
  }

  return {
    isVoiceTemplate,
    async onVideoSucceeded(generation) {
      await safely('compose join', { generationId: generation._id, runId: generation.runId }, () => join(generation._id, true));
    },
    async onVideoFailed(generation) {
      await safely('wasted voice record', { generationId: generation._id }, () => recordWastedVoice(generation));
    },
    async onVoiceSettled(runId) {
      await safely('compose join (voice)', { runId }, async () => {
        const generation = await repos.generations.getByRunId(runId);
        if (generation) await join(generation._id);
      });
    },
    async onAgentHandedOff(runId) {
      await safely('compose join (hand-off)', { runId }, async () => {
        const generation = await repos.generations.getByRunId(runId);
        if (generation) await join(generation._id);
      });
    },
    handleResult,
    reconcile,
    rescueRun,
  };
}
