// Watchdog (contracts/07-queue-jobs.md): no project may stay `running` forever when the agent
// or the media worker dies. Every WATCHDOG_INTERVAL_MS one api instance (Redis `SET NX EX`
// lock) closes runs that are `queued|running` for longer than RUN_STALE_MS:
//   run → failed (TIMEOUT) → project → failed → unfinished generation → failed + refund
//   → events `run.error` + `run.locked`.
//
// Race safety (the agent, the media worker and other api instances can all act at once):
//   * run:        `runs.finish` is a conditional update; only the winner continues, a run the
//                 agent just finished is left alone.
//   * project:    `setStatus(expectedStatus: 'running')`, never resurrects/overwrites.
//   * generation: `markFailed` is conditional (queued|running → failed); only the winner
//                 refunds. The refund itself is idempotent per generationId (T-904), so a
//                 retry after a partial failure can never credit twice.
// Because the run is closed first, a generation whose settlement failed would no longer be
// reachable through its (now terminal) run; the orphan sweep below re-settles those.
import {
  DEFAULT_CREDIT_ACCOUNT_ID,
  DEFAULT_ERROR_MESSAGES,
  RUN_STALE_MS,
  WATCHDOG_INTERVAL_MS,
  statusPayload,
  type ErrorInfo,
  type Generation,
  type Run,
  type RunEvent,
} from '@ugc/core';
import type { Repositories } from '@ugc/db';
import type { EmitInput } from '@ugc/shared';
import type { ComposeService } from '../services/compose.js';
import type { CreditService } from '../services/credit.js';
import type { DebugStepWriter } from './media-video.js';

export const WATCHDOG_LOCK_KEY = 'watchdog:lock';

/** Minimal slice of ioredis used for the single-instance lock. */
export interface WatchdogLockClient {
  set(key: string, value: string, mode: 'EX', seconds: number, flag: 'NX'): Promise<'OK' | null>;
}

export type WatchdogRepos = {
  runs: Pick<Repositories['runs'], 'findStale' | 'finish' | 'get'>;
  projects: Pick<Repositories['projects'], 'get' | 'setStatus'>;
  generations: Pick<Repositories['generations'], 'listUnfinishedByRun' | 'markFailed'>;
  /** Orphan sweep: unfinished generations created before `before`. */
  listStaleGenerations(before: Date): Promise<Generation[]>;
};

export type WatchdogDeps = {
  repos: WatchdogRepos;
  credit: Pick<CreditService, 'refund'>;
  redis: WatchdogLockClient;
  /** `@ugc/shared` emitEvent bound to the app's Mongo + Redis. */
  emit: (input: EmitInput) => Promise<RunEvent>;
  logger: {
    info(fields: Record<string, unknown>, message: string): void;
    warn(fields: Record<string, unknown>, message: string): void;
    error(fields: Record<string, unknown>, message: string): void;
  };
  /**
   * T-920: admin debug timeline writer. A debug run whose media worker never closed it (handed-off run
   * that timed out) still gets its failed `media_job_status` + final `run_finished`, so the console
   * does not wait forever. Absent = no debug events.
   */
  debugStep?: DebugStepWriter;
  /**
   * T-927: voice-over tail. Every pass first reconciles compose jobs stuck `pending` past COMPOSE_STALE_MS and
   * voice waits past VOICE_WAIT_AFTER_VIDEO_MS (→ raw video delivered, run completed); a stale run whose
   * generation already has a video is delivered instead of being failed; a generation the watchdog fails
   * records the voice that was already paid. Absent = behaviour unchanged.
   */
  compose?: Pick<ComposeService, 'reconcile' | 'rescueRun' | 'onVideoFailed'>;
  /** default RUN_STALE_MS (env `RUN_STALE_MS`). */
  staleMs?: number;
  /** default WATCHDOG_INTERVAL_MS (60s). */
  intervalMs?: number;
  /** Lock TTL; default just under the interval so every tick can be taken by one instance. */
  lockTtlSec?: number;
  now?: () => Date;
};

export type WatchdogTickResult =
  | { ran: false }
  | { ran: true; runsClosed: number; generationsFailed: number; generationsRefunded: number };

export type Watchdog = {
  /** One locked pass. Never throws. */
  tick(): Promise<WatchdogTickResult>;
  /** Start the interval (idempotent). The timer is unref'd. */
  start(): void;
  /** Stop the interval and wait for an in-flight pass. */
  stop(): Promise<void>;
};

/** Repos adapter for the orphan sweep (needs a query the repo does not expose). */
export function createWatchdogRepos(repos: Repositories): WatchdogRepos {
  return {
    runs: repos.runs,
    projects: repos.projects,
    generations: repos.generations,
    listStaleGenerations: (before) =>
      repos.collections.generations
        .find({ status: { $in: ['queued', 'running'] }, createdAt: { $lt: before } })
        .toArray(),
  };
}

const TIMEOUT_ERROR: ErrorInfo = { code: 'TIMEOUT', message: DEFAULT_ERROR_MESSAGES.TIMEOUT };

export function createWatchdog(deps: WatchdogDeps): Watchdog {
  const { repos, credit, redis, emit, logger } = deps;
  const staleMs = deps.staleMs ?? RUN_STALE_MS;
  const intervalMs = deps.intervalMs ?? WATCHDOG_INTERVAL_MS;
  const lockTtlSec = deps.lockTtlSec ?? Math.max(1, Math.floor(intervalMs / 1000) - 5);
  const now = deps.now ?? (() => new Date());
  const holder = `${process.pid}:${Math.random().toString(36).slice(2)}`;

  let timer: NodeJS.Timeout | null = null;
  let inFlight: Promise<unknown> | null = null;

  /** Events are notifications: a Redis hiccup must not undo a settlement that persisted. */
  async function safeEmit(input: EmitInput): Promise<void> {
    try {
      await emit(input);
    } catch (err) {
      logger.warn({ projectId: input.projectId, runId: input.runId, type: input.type, err }, 'watchdog emit failed');
    }
  }

  /** Debug-project check + write; never throws (a debug hiccup must not break settlement). */
  async function debugNote(projectId: string, runId: string, name: string, output: unknown): Promise<void> {
    if (!deps.debugStep) return;
    try {
      const project = await repos.projects.get(projectId);
      if (project?.debug === true) await deps.debugStep({ projectId, runId, name, output });
    } catch (err) {
      logger.warn({ projectId, runId, name, err }, 'watchdog debug step failed');
    }
  }

  /** Fail one generation (winner only) and give the reservation back. */
  async function settleGeneration(
    generation: Generation,
    stats: { generationsFailed: number; generationsRefunded: number },
  ): Promise<void> {
    try {
      const failed = await repos.generations.markFailed(generation._id, TIMEOUT_ERROR);
      // Someone else (media worker) reached a terminal state first: they own the settlement.
      if (!failed) return;
      stats.generationsFailed += 1;
      await deps.compose?.onVideoFailed(generation);
      const project = await repos.projects.get(generation.projectId);
      const accountId = project?.creditAccountId ?? DEFAULT_CREDIT_ACCOUNT_ID;
      if (generation.estimatedCost > 0) {
        // Idempotent per generationId (T-904): never blind-refunds twice.
        await credit.refund(generation.estimatedCost, {
          accountId,
          runId: generation.runId,
          generationId: generation._id,
          note: 'watchdog: run timed out',
        });
        stats.generationsRefunded += 1;
      }
      await safeEmit({
        projectId: generation.projectId,
        runId: generation.runId,
        type: 'status',
        payload: statusPayload('video', 'error', TIMEOUT_ERROR.message),
      });
      await debugNote(generation.projectId, generation.runId, 'media_job_status', {
        jobId: generation._id, status: 'failed', stub: generation.stub === true, error: TIMEOUT_ERROR, source: 'watchdog',
      });
    } catch (err) {
      logger.error(
        { generationId: generation._id, runId: generation.runId, estimatedCost: generation.estimatedCost, err },
        'watchdog generation settlement failed — manual credit reconciliation may be needed',
      );
    }
  }

  async function closeRun(
    run: Run,
    stats: { runsClosed: number; generationsFailed: number; generationsRefunded: number },
  ): Promise<void> {
    // T-927: a voice-over run whose video already exists is delivered (raw video fallback), not failed.
    if (deps.compose && (await deps.compose.rescueRun(run))) {
      logger.info({ runId: run._id }, 'watchdog delivered a stale voice-over run instead of failing it');
      return;
    }
    // Only the winner of this conditional update closes the run; the agent may have just finished.
    const closed = await repos.runs.finish(run._id, { status: 'failed', error: TIMEOUT_ERROR });
    if (!closed) return;
    stats.runsClosed += 1;

    // expectedStatus guards against overwriting a project that is not (or no longer) running.
    await repos.projects.setStatus(run.projectId, 'failed', { expectedStatus: 'running' });

    for (const generation of await repos.generations.listUnfinishedByRun(run._id)) {
      await settleGeneration(generation, stats);
    }

    await safeEmit({
      projectId: run.projectId,
      runId: run._id,
      type: 'run.error',
      payload: { runId: run._id, code: TIMEOUT_ERROR.code, message: TIMEOUT_ERROR.message },
    });
    await safeEmit({ projectId: run.projectId, runId: run._id, type: 'run.locked', payload: {} });
    await debugNote(run.projectId, run._id, 'run_finished', {
      status: 'failed', error: TIMEOUT_ERROR, source: 'watchdog',
    });
  }

  async function pass(): Promise<WatchdogTickResult> {
    const before = new Date(now().getTime() - staleMs);
    const stats = { ran: true as const, runsClosed: 0, generationsFailed: 0, generationsRefunded: 0 };

    // T-927: settle voice-over runs stuck in the join/compose first (they complete with the raw video).
    if (deps.compose) {
      const reconciled = await deps.compose.reconcile();
      if (reconciled.composeTimedOut > 0 || reconciled.voiceTimedOut > 0 || reconciled.voiceClipsExpired > 0) logger.info({ ...reconciled }, 'watchdog settled voice-over runs');
    }

    for (const run of await repos.runs.findStale(before)) {
      try {
        await closeRun(run, stats);
      } catch (err) {
        logger.error({ runId: run._id, projectId: run.projectId, err }, 'watchdog failed to close run');
      }
    }

    // Orphans: a generation stuck unfinished although its run is already terminal/missing
    // (e.g. a previous pass crashed between closing the run and settling the generation).
    // Generations of a still-active run are the run path's business.
    for (const generation of await repos.listStaleGenerations(before)) {
      try {
        const run = await repos.runs.get(generation.runId);
        if (run && (run.status === 'queued' || run.status === 'running')) continue;
        await settleGeneration(generation, stats);
      } catch (err) {
        logger.error({ generationId: generation._id, err }, 'watchdog orphan sweep failed');
      }
    }

    if (stats.runsClosed > 0 || stats.generationsFailed > 0) logger.info({ ...stats }, 'watchdog closed stale work');
    return stats;
  }

  async function tick(): Promise<WatchdogTickResult> {
    try {
      const locked = await redis.set(WATCHDOG_LOCK_KEY, holder, 'EX', lockTtlSec, 'NX');
      if (locked !== 'OK') return { ran: false };
      return await pass();
    } catch (err) {
      logger.error({ err }, 'watchdog tick failed');
      return { ran: false };
    }
  }

  function start(): void {
    if (timer) return;
    timer = setInterval(() => {
      // Never overlap passes inside one process.
      if (inFlight) return;
      inFlight = tick().finally(() => {
        inFlight = null;
      });
    }, intervalMs);
    timer.unref();
  }

  async function stop(): Promise<void> {
    if (timer) clearInterval(timer);
    timer = null;
    await inFlight;
  }

  return { tick, start, stop };
}
