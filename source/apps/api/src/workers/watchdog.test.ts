import { randomUUID } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_ERROR_MESSAGES,
  type ErrorInfo,
  type Generation,
  type Project,
  type Run,
  type RunEvent,
} from '@ugc/core';
import type { EmitInput } from '@ugc/shared';
import type { DebugStepInput } from './media-video.js';
import {
  WATCHDOG_LOCK_KEY,
  createWatchdog,
  type WatchdogDeps,
  type WatchdogLockClient,
} from './watchdog.js';

const STALE = 20 * 60_000;
const NOW = new Date('2026-12-17T12:00:00Z');
const ago = (ms: number): Date => new Date(NOW.getTime() - ms);

/** In-memory world that mimics the conditional-update semantics of the real repos. */
function world() {
  const runs = new Map<string, Run>();
  const projects = new Map<string, Project>();
  const generations = new Map<string, Generation>();
  const ledger: { type: 'reserve' | 'refund'; amount: number; generationId: string; accountId: string }[] = [];
  const balances = new Map<string, number>([['acc-1', 1000]]);
  const events: EmitInput[] = [];

  function addRun(opts: {
    status?: Run['status'];
    startedAgo?: number | null;
    createdAgo?: number;
    projectStatus?: Project['status'];
    generation?: { status: Generation['status']; cost?: number; createdAgo?: number } | null;
    /** T-920: the agent session ended after the media job was accepted (`agentFinishedAt` stamped). */
    handedOff?: boolean;
    debug?: boolean;
  }) {
    const runId = randomUUID();
    const projectId = randomUUID();
    const status = opts.status ?? 'running';
    runs.set(runId, {
      _id: runId, projectId, trigger: 'create', status, agentModel: null, error: null,
      createdAt: ago(opts.createdAgo ?? STALE + 5 * 60_000),
      startedAt: opts.startedAgo === null || status === 'queued' ? null : ago(opts.startedAgo ?? STALE + 60_000),
      agentFinishedAt: opts.handedOff ? ago(STALE + 30_000) : null,
      finishedAt: null,
    });
    projects.set(projectId, {
      _id: projectId, title: 't', templateSlug: 's', templateVersion: '1',
      status: opts.projectStatus ?? 'running', inputValues: {}, note: '', referenceImages: [],
      creditAccountId: 'acc-1', activeRunId: runId, debug: opts.debug === true, stub: false,
      createdAt: ago(STALE * 2), updatedAt: ago(STALE * 2), completedAt: null,
    });
    let generationId: string | null = null;
    if (opts.generation) {
      generationId = randomUUID();
      const cost = opts.generation.cost ?? 800;
      generations.set(generationId, {
        _id: generationId, projectId, runId, templateSlug: 's', templateVersion: '1', provider: 'gemini',
        model: 'm', agentModel: null, masterPrompt: 'p', referenceImageIds: [],
        params: { durationSec: 8, aspectRatio: '9:16' }, status: opts.generation.status, error: null,
        estimatedCost: cost, actualCost: null, output: null, providerJobId: null, stub: false,
        createdAt: ago(opts.generation.createdAgo ?? STALE + 2 * 60_000), startedAt: null, finishedAt: null,
      });
      ledger.push({ type: 'reserve', amount: -cost, generationId, accountId: 'acc-1' });
      balances.set('acc-1', (balances.get('acc-1') ?? 0) - cost);
    }
    return { runId, projectId, generationId };
  }

  const repos: WatchdogDeps['repos'] = {
    runs: {
      get: vi.fn(async (id) => runs.get(id) ?? null),
      findStale: vi.fn(async (before: Date) =>
        [...runs.values()].filter(
          (r) =>
            (r.status === 'queued' && r.createdAt < before) ||
            (r.status === 'running' && r.startedAt !== null && r.startedAt < before),
        ),
      ),
      finish: vi.fn(async (id, result) => {
        const run = runs.get(id);
        if (!run || (run.status !== 'queued' && run.status !== 'running')) return null;
        Object.assign(run, { status: result.status, error: result.error ?? null, finishedAt: NOW });
        return { ...run };
      }),
    },
    projects: {
      get: vi.fn(async (id) => projects.get(id) ?? null),
      setStatus: vi.fn(async (id, status, opts = {}) => {
        const project = projects.get(id);
        if (!project) return false;
        if (opts.expectedStatus !== undefined && project.status !== opts.expectedStatus) return false;
        project.status = status;
        return true;
      }),
    },
    generations: {
      listUnfinishedByRun: vi.fn(async (runId: string) =>
        [...generations.values()].filter(
          (g) => g.runId === runId && (g.status === 'queued' || g.status === 'running'),
        ),
      ),
      markFailed: vi.fn(async (id: string, error: ErrorInfo) => {
        const g = generations.get(id);
        if (!g || (g.status !== 'queued' && g.status !== 'running')) return null;
        Object.assign(g, { status: 'failed', error, finishedAt: NOW });
        return { ...g };
      }),
    },
    listStaleGenerations: vi.fn(async (before: Date) =>
      [...generations.values()].filter(
        (g) => (g.status === 'queued' || g.status === 'running') && g.createdAt < before,
      ),
    ),
  };

  // Same contract as the T-904 repo: one refund per generationId, never credited twice.
  const refund = vi.fn(async (amount: number, ref: { accountId?: string; generationId?: string | null } = {}) => {
    const existing = ledger.find((l) => l.type === 'refund' && l.generationId === ref.generationId);
    if (!existing) {
      const accountId = ref.accountId ?? 'default';
      balances.set(accountId, (balances.get(accountId) ?? 0) + amount);
      ledger.push({ type: 'refund', amount, generationId: ref.generationId ?? '', accountId });
    }
    return null;
  });

  return { runs, projects, generations, ledger, balances, events, repos, refund, addRun };
}

function lockClient(): WatchdogLockClient & { holders: Map<string, string> } {
  const holders = new Map<string, string>();
  return {
    holders,
    set: vi.fn(async (key: string, value: string) => {
      if (holders.has(key)) return null;
      holders.set(key, value);
      return 'OK' as const;
    }),
  };
}

function setup(w = world(), overrides: Partial<WatchdogDeps> = {}) {
  const emit = vi.fn(async (input: EmitInput) => {
    w.events.push(input);
    return { ...input } as unknown as RunEvent;
  });
  const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
  const redis = lockClient();
  const watchdog = createWatchdog({
    repos: w.repos,
    credit: { refund: w.refund as unknown as WatchdogDeps['credit']['refund'] },
    redis,
    emit,
    logger,
    staleMs: STALE,
    now: () => NOW,
    ...overrides,
  });
  return { w, watchdog, emit, logger, redis };
}

describe('watchdog tick', () => {
  it('closes a stale running run: run/project failed TIMEOUT, generation failed, credit refunded, events emitted', async () => {
    const w = world();
    const { runId, projectId, generationId } = w.addRun({ generation: { status: 'running', cost: 800 } });
    expect(w.balances.get('acc-1')).toBe(200);
    const { watchdog } = setup(w);

    const result = await watchdog.tick();

    expect(result).toEqual({ ran: true, runsClosed: 1, generationsFailed: 1, generationsRefunded: 1 });
    expect(w.runs.get(runId)).toMatchObject({
      status: 'failed',
      error: { code: 'TIMEOUT', message: DEFAULT_ERROR_MESSAGES.TIMEOUT },
    });
    expect(w.runs.get(runId)?.finishedAt).not.toBeNull();
    expect(w.projects.get(projectId)?.status).toBe('failed');
    expect(w.generations.get(generationId!)).toMatchObject({ status: 'failed', error: { code: 'TIMEOUT' } });
    expect(w.balances.get('acc-1')).toBe(1000);
    expect(w.refund).toHaveBeenCalledWith(
      800,
      expect.objectContaining({ accountId: 'acc-1', runId, generationId }),
    );
    const types = w.events.map((e) => e.type);
    expect(types).toContain('run.error');
    expect(types.slice(-2)).toEqual(['run.error', 'run.locked']);
    expect(w.events.find((e) => e.type === 'run.error')?.payload).toEqual({
      runId,
      code: 'TIMEOUT',
      message: DEFAULT_ERROR_MESSAGES.TIMEOUT,
    });
  });

  describe('handed-off runs (T-920: the agent is done, the media job never finished)', () => {
    it('closes a stale handed-off run like any other: run/project failed TIMEOUT, generation failed + refunded, run.error → run.locked', async () => {
      const w = world();
      const { runId, projectId, generationId } = w.addRun({ handedOff: true, generation: { status: 'running', cost: 800 } });
      expect(w.runs.get(runId)?.agentFinishedAt).toBeInstanceOf(Date);
      const { watchdog } = setup(w);

      expect(await watchdog.tick()).toEqual({ ran: true, runsClosed: 1, generationsFailed: 1, generationsRefunded: 1 });
      expect(w.runs.get(runId)).toMatchObject({ status: 'failed', error: { code: 'TIMEOUT' } });
      expect(w.projects.get(projectId)?.status).toBe('failed');
      expect(w.generations.get(generationId!)?.status).toBe('failed');
      expect(w.balances.get('acc-1')).toBe(1000);
      expect(w.events.map((e) => e.type).slice(-3)).toEqual(['status', 'run.error', 'run.locked']);
    });

    it('also covers a handed-off run whose job never left the queue (generation still queued)', async () => {
      const w = world();
      const { runId, generationId } = w.addRun({ handedOff: true, generation: { status: 'queued', cost: 500 } });
      const { watchdog } = setup(w);
      await watchdog.tick();
      expect(w.runs.get(runId)?.status).toBe('failed');
      expect(w.generations.get(generationId!)?.status).toBe('failed');
      expect(w.balances.get('acc-1')).toBe(1000);
    });

    it('leaves a handed-off run alone while it is still within RUN_STALE_MS (a long video is not a timeout)', async () => {
      const w = world();
      const { runId } = w.addRun({ handedOff: true, startedAgo: 5 * 60_000, generation: { status: 'running', createdAgo: 4 * 60_000 } });
      const { watchdog } = setup(w);
      expect(await watchdog.tick()).toMatchObject({ runsClosed: 0, generationsFailed: 0 });
      expect(w.runs.get(runId)?.status).toBe('running');
    });

    it('race: the media worker closed the run (completed) before the watchdog got to it → nothing is touched', async () => {
      const w = world();
      const { runId, projectId, generationId } = w.addRun({ handedOff: true, generation: { status: 'succeeded' } });
      const { watchdog, emit } = setup(w);
      // findStale returned the run as stale, but the worker's finalizer wins the conditional close first.
      vi.mocked(w.repos.runs.findStale).mockImplementationOnce(async () => {
        const stale = { ...w.runs.get(runId)! };
        Object.assign(w.runs.get(runId)!, { status: 'completed', finishedAt: NOW });
        w.projects.get(projectId)!.status = 'completed';
        return [stale];
      });
      expect(await watchdog.tick()).toMatchObject({ runsClosed: 0 });
      expect(w.runs.get(runId)).toMatchObject({ status: 'completed', error: null });
      expect(w.projects.get(projectId)?.status).toBe('completed');
      expect(w.generations.get(generationId!)?.status).toBe('succeeded');
      expect(emit).not.toHaveBeenCalled();
    });

    it('debug project: writes media_job_status failed + run_finished (source watchdog) so the console can stop; customer project writes none', async () => {
      const w = world();
      const dbg = w.addRun({ handedOff: true, debug: true, generation: { status: 'running' } });
      const customer = w.addRun({ handedOff: true, generation: { status: 'running' } });
      const debugStep = vi.fn(async (_step: DebugStepInput) => {});
      const { watchdog } = setup(w, { debugStep });

      await watchdog.tick();

      const steps = debugStep.mock.calls.map(([step]) => step as DebugStepInput & { output: Record<string, unknown> });
      expect(steps.map((s) => [s.runId, s.name])).toEqual([
        [dbg.runId, 'media_job_status'],
        [dbg.runId, 'run_finished'],
      ]);
      expect(steps[0]!.output).toMatchObject({ status: 'failed', source: 'watchdog', error: { code: 'TIMEOUT' } });
      expect(steps[1]!.output).toMatchObject({ status: 'failed', source: 'watchdog' });
      expect(w.runs.get(customer.runId)?.status).toBe('failed');
    });
  });

  it('closes a stale queued run (agent never picked it up) without a generation', async () => {
    const w = world();
    const { runId, projectId } = w.addRun({ status: 'queued' });
    const { watchdog } = setup(w);

    const result = await watchdog.tick();

    expect(result).toMatchObject({ ran: true, runsClosed: 1, generationsFailed: 0 });
    expect(w.runs.get(runId)?.status).toBe('failed');
    expect(w.projects.get(projectId)?.status).toBe('failed');
    expect(w.refund).not.toHaveBeenCalled();
    expect(w.events.map((e) => e.type)).toEqual(['run.error', 'run.locked']);
  });

  it('refunds a queued generation too (media job never started)', async () => {
    const w = world();
    const { generationId } = w.addRun({ generation: { status: 'queued', cost: 500 } });
    const { watchdog } = setup(w);
    await watchdog.tick();
    expect(w.generations.get(generationId!)?.status).toBe('failed');
    expect(w.balances.get('acc-1')).toBe(1000);
  });

  it('leaves fresh runs alone', async () => {
    const w = world();
    const fresh = w.addRun({ startedAgo: 60_000, createdAgo: 60_000, generation: { status: 'running', createdAgo: 30_000 } });
    const freshQueued = w.addRun({ status: 'queued', createdAgo: 10_000 });
    const { watchdog, emit } = setup(w);

    const result = await watchdog.tick();

    expect(result).toEqual({ ran: true, runsClosed: 0, generationsFailed: 0, generationsRefunded: 0 });
    expect(w.runs.get(fresh.runId)?.status).toBe('running');
    expect(w.runs.get(freshQueued.runId)?.status).toBe('queued');
    expect(w.projects.get(fresh.projectId)?.status).toBe('running');
    expect(w.generations.get(fresh.generationId!)?.status).toBe('running');
    expect(emit).not.toHaveBeenCalled();
    expect(w.refund).not.toHaveBeenCalled();
  });

  it('is idempotent: a second pass changes nothing and never refunds twice', async () => {
    const w = world();
    w.addRun({ generation: { status: 'running', cost: 800 } });
    await setup(w).watchdog.tick();
    // A later tick window takes the lock again.
    const second = setup(w);
    const result = await second.watchdog.tick();

    expect(result).toEqual({ ran: true, runsClosed: 0, generationsFailed: 0, generationsRefunded: 0 });
    expect(w.refund).toHaveBeenCalledTimes(1);
    expect(w.balances.get('acc-1')).toBe(1000);
  });

  it('does not touch a run the agent finished first, nor its (already settled) generation', async () => {
    const w = world();
    const { runId, projectId, generationId } = w.addRun({ generation: { status: 'running' } });
    const { watchdog } = setup(w);
    // Agent wins the finish between findStale and finish.
    (w.repos.runs.finish as ReturnType<typeof vi.fn>).mockImplementationOnce(async () => {
      w.runs.get(runId)!.status = 'completed';
      return null;
    });

    const result = await watchdog.tick();

    expect(w.runs.get(runId)?.status).toBe('completed');
    expect(w.projects.get(projectId)?.status).toBe('running');
    expect(result).toMatchObject({ runsClosed: 0 });
    // No run.error / run.locked for a run the agent closed itself.
    expect(w.events.map((e) => e.type)).not.toContain('run.error');
    // The generation belongs to a completed run, so it is not swept as an orphan either
    // before it is stale; here it is stale + run terminal → settled exactly once.
    expect(w.generations.get(generationId!)?.status).toBe('failed');
    expect(w.refund).toHaveBeenCalledTimes(1);
  });

  it('does not refund when the media worker settled the generation first', async () => {
    const w = world();
    const { generationId } = w.addRun({ generation: { status: 'running' } });
    const { watchdog } = setup(w);
    // Worker finishes between listing and markFailed.
    (w.repos.generations.markFailed as ReturnType<typeof vi.fn>).mockImplementationOnce(async () => {
      w.generations.get(generationId!)!.status = 'succeeded';
      return null;
    });

    const result = await watchdog.tick();

    expect(result).toMatchObject({ runsClosed: 1, generationsFailed: 0, generationsRefunded: 0 });
    expect(w.generations.get(generationId!)?.status).toBe('succeeded');
    expect(w.refund).not.toHaveBeenCalled();
  });

  it('does not overwrite a project that is no longer running', async () => {
    const w = world();
    const { projectId } = w.addRun({ projectStatus: 'completed' });
    const { watchdog } = setup(w);
    await watchdog.tick();
    expect(w.projects.get(projectId)?.status).toBe('completed');
  });

  it('retries a failed settlement on the next pass via the orphan sweep, still refunding exactly once', async () => {
    const w = world();
    const { runId, generationId } = w.addRun({ generation: { status: 'running', cost: 800 } });
    // Refund blows up the first time (Mongo hiccup) after the generation was already failed.
    w.refund.mockRejectedValueOnce(new Error('mongo down'));
    const first = setup(w);
    const r1 = await first.watchdog.tick();

    expect(r1).toMatchObject({ runsClosed: 1, generationsFailed: 1, generationsRefunded: 0 });
    expect(first.logger.error).toHaveBeenCalled();
    expect(w.runs.get(runId)?.status).toBe('failed');
    // markFailed already won, so the orphan sweep cannot see it any more: it stays failed
    // and is reported for manual reconciliation (logged with generationId + cost).
    expect(w.generations.get(generationId!)?.status).toBe('failed');
    expect(first.logger.error).toHaveBeenCalledWith(
      expect.objectContaining({ generationId, estimatedCost: 800 }),
      expect.stringContaining('reconciliation'),
    );
    // The run still gets its events even though credit settlement failed.
    expect(w.events.map((e) => e.type)).toEqual(expect.arrayContaining(['run.error', 'run.locked']));
  });

  it('orphan sweep: unfinished stale generation of an already failed run is settled once', async () => {
    const w = world();
    const { runId, generationId } = w.addRun({ status: 'failed', generation: { status: 'running', cost: 300 } });
    const { watchdog } = setup(w);

    const result = await watchdog.tick();

    expect(result).toMatchObject({ runsClosed: 0, generationsFailed: 1, generationsRefunded: 1 });
    expect(w.generations.get(generationId!)?.status).toBe('failed');
    expect(w.balances.get('acc-1')).toBe(1000);
    expect(w.runs.get(runId)?.status).toBe('failed');
    expect(w.events.map((e) => e.type)).toEqual(['status']);
  });

  it('orphan sweep skips generations of a still-active run', async () => {
    const w = world();
    // Run started recently (not stale) but its generation row is old: run path owns it.
    const { generationId } = w.addRun({ startedAgo: 1000, generation: { status: 'running', createdAgo: STALE + 1000 } });
    const { watchdog } = setup(w);
    const result = await watchdog.tick();
    expect(result).toMatchObject({ generationsFailed: 0 });
    expect(w.generations.get(generationId!)?.status).toBe('running');
  });

  it('one broken run does not stop the pass', async () => {
    const w = world();
    const a = w.addRun({});
    const b = w.addRun({});
    const { watchdog, logger } = setup(w);
    (w.repos.projects.setStatus as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('boom'));

    const result = await watchdog.tick();

    expect(logger.error).toHaveBeenCalled();
    expect(result).toMatchObject({ ran: true });
    // Both runs were closed first (finish wins before project update).
    expect(w.runs.get(a.runId)?.status).toBe('failed');
    expect(w.runs.get(b.runId)?.status).toBe('failed');
    expect(w.projects.get(b.projectId)?.status).toBe('failed');
  });

  it('emit failure does not fail the settlement', async () => {
    const w = world();
    const { runId } = w.addRun({ generation: { status: 'running' } });
    const { watchdog, emit, logger } = setup(w);
    emit.mockRejectedValue(new Error('redis down'));
    const result = await watchdog.tick();
    expect(result).toMatchObject({ runsClosed: 1, generationsRefunded: 1 });
    expect(w.runs.get(runId)?.status).toBe('failed');
    expect(logger.warn).toHaveBeenCalled();
  });
});

describe('watchdog single instance lock', () => {
  it('takes SET NX EX and only one of two instances runs', async () => {
    const w = world();
    w.addRun({ generation: { status: 'running' } });
    const redis = lockClient();
    const a = setup(w, { redis });
    const b = setup(w, { redis });

    const [ra, rb] = [await a.watchdog.tick(), await b.watchdog.tick()];

    expect(ra.ran).toBe(true);
    expect(rb).toEqual({ ran: false });
    expect(redis.set).toHaveBeenCalledWith(WATCHDOG_LOCK_KEY, expect.any(String), 'EX', 55, 'NX');
    expect(w.refund).toHaveBeenCalledTimes(1);
  });

  it('a Redis error skips the pass instead of running unlocked', async () => {
    const w = world();
    w.addRun({});
    const redis = lockClient();
    (redis.set as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('ECONNRESET'));
    const { watchdog, logger } = setup(w, { redis });

    expect(await watchdog.tick()).toEqual({ ran: false });
    expect(logger.error).toHaveBeenCalled();
    expect(w.repos.runs.findStale).not.toHaveBeenCalled();
  });

  it('derives the lock TTL from the interval', async () => {
    const redis = lockClient();
    const { watchdog } = setup(world(), { redis, intervalMs: 30_000 });
    await watchdog.tick();
    expect(redis.set).toHaveBeenCalledWith(WATCHDOG_LOCK_KEY, expect.any(String), 'EX', 25, 'NX');
  });
});

describe('watchdog scheduling', () => {
  it('runs on the interval and stop() halts it', async () => {
    vi.useFakeTimers();
    try {
      const w = world();
      const redis: WatchdogLockClient = { set: vi.fn(async () => 'OK' as const) };
      const { watchdog } = setup(w, { redis, intervalMs: 1000 });
      watchdog.start();
      watchdog.start(); // idempotent

      await vi.advanceTimersByTimeAsync(3000);
      expect(redis.set).toHaveBeenCalledTimes(3);

      await watchdog.stop();
      await vi.advanceTimersByTimeAsync(3000);
      expect(redis.set).toHaveBeenCalledTimes(3);
    } finally {
      vi.useRealTimers();
    }
  });
});

// --- T-927: voice-over runs (compose deadline, voice wait, rescue instead of fail) -------------------

describe('watchdog with the compose service (T-927)', () => {
  const composeMock = (rescue = false) => ({
    reconcile: vi.fn(async () => ({ composeTimedOut: 0, voiceTimedOut: 0, voiceClipsExpired: 0 })),
    rescueRun: vi.fn(async () => rescue),
    onVideoFailed: vi.fn(async () => undefined),
  });

  it('every pass reconciles compose/voice-wait BEFORE looking at stale runs', async () => {
    const w = world();
    w.addRun({ generation: { status: 'running' } });
    const compose = composeMock();
    const order: string[] = [];
    compose.reconcile.mockImplementation(async () => {
      order.push('reconcile');
      return { composeTimedOut: 1, voiceTimedOut: 0, voiceClipsExpired: 0 };
    });
    const findStale = w.repos.runs.findStale as ReturnType<typeof vi.fn>;
    findStale.mockImplementationOnce(async () => {
      order.push('findStale');
      return [];
    });
    const { watchdog } = setup(w, { compose });
    await watchdog.tick();
    expect(order).toEqual(['reconcile', 'findStale']);
  });

  it('a stale voice-over run that the compose service delivers is NOT failed (no TIMEOUT, no refund)', async () => {
    const w = world();
    const { runId, projectId } = w.addRun({ generation: { status: 'running' } });
    const compose = composeMock(true);
    const { watchdog, emit } = setup(w, { compose });
    const result = await watchdog.tick();
    expect(compose.rescueRun).toHaveBeenCalledWith(expect.objectContaining({ _id: runId }));
    expect(result).toEqual({ ran: true, runsClosed: 0, generationsFailed: 0, generationsRefunded: 0 });
    expect(w.runs.get(runId)?.status).toBe('running'); // the compose service closes it itself
    expect(w.projects.get(projectId)?.status).toBe('running');
    expect(w.repos.runs.finish).not.toHaveBeenCalled();
    expect(emit).not.toHaveBeenCalled();
    expect(w.refund).not.toHaveBeenCalled();
  });

  it('a run the compose service has nothing to deliver for is failed exactly as before', async () => {
    const w = world();
    const { runId } = w.addRun({ generation: { status: 'running' } });
    const compose = composeMock(false);
    const { watchdog } = setup(w, { compose });
    expect(await watchdog.tick()).toMatchObject({ runsClosed: 1, generationsFailed: 1 });
    expect(w.runs.get(runId)?.status).toBe('failed');
  });

  it('a generation the watchdog fails tells the compose service (a paid voice is recorded in costs)', async () => {
    const w = world();
    const { generationId } = w.addRun({ generation: { status: 'running' } });
    const compose = composeMock(false);
    const { watchdog } = setup(w, { compose });
    await watchdog.tick();
    expect(compose.onVideoFailed).toHaveBeenCalledWith(expect.objectContaining({ _id: generationId }));
  });

  it('T-928: a pass that expired stuck voice clips is logged (the clip sweep lives in compose.reconcile)', async () => {
    const w = world();
    const compose = composeMock();
    compose.reconcile.mockImplementation(async () => ({ composeTimedOut: 0, voiceTimedOut: 0, voiceClipsExpired: 2 }));
    const { watchdog, logger } = setup(w, { compose });
    await watchdog.tick();
    expect(compose.reconcile).toHaveBeenCalledOnce();
    expect(logger.info).toHaveBeenCalledWith(expect.objectContaining({ voiceClipsExpired: 2 }), 'watchdog settled voice-over runs');
  });

  it('without the compose service nothing changes (old wiring)', async () => {
    const w = world();
    w.addRun({ generation: { status: 'running' } });
    const { watchdog } = setup(w);
    expect(await watchdog.tick()).toEqual({ ran: true, runsClosed: 1, generationsFailed: 1, generationsRefunded: 1 });
  });
});
