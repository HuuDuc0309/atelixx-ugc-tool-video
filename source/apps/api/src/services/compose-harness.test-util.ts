// In-memory stand-in for the compose service's world (T-927 tests): generations with the SAME conditional
// transitions as `@ugc/db` (`setCompose` guard, `markComposed`, idempotent `addWarning`), a run that can be
// closed exactly once, a voice clip table, run events, debug steps, the credit ledger and a job queue.
// Shared by compose.test.ts and the end-to-end test.
import { randomUUID } from 'node:crypto';
import {
  GenerationSchema,
  type ComposeStatus,
  type Generation,
  type Project,
  type Run,
  type RunEvent,
  type RunEventDoc,
  type VideoComposeJob,
  type VoiceClip,
} from '@ugc/core';
import { createComposeService, type ComposeRepos, type ComposeServiceDeps } from './compose.js';
import type { FinalizeRunInput } from './runs.js';

export type World = ReturnType<typeof createWorld>;

export type WorldOptions = {
  stub?: boolean;
  debug?: boolean;
  templateHasVoice?: boolean;
  providerCostUsd?: number | null;
  videoDurationSec?: number;
  runAgentFinished?: boolean;
};

export function createWorld(opts: WorldOptions = {}) {
  const projectId = randomUUID();
  const runId = randomUUID();
  const generationId = randomUUID();
  const now = { t: new Date('2026-12-22T10:00:00Z').getTime() };

  const project: Project = {
    _id: projectId, title: 'Video', templateSlug: 'ugc-v2', templateVersion: '1', status: 'running',
    inputValues: {}, note: '', creditAccountId: 'acct', activeRunId: runId, debug: opts.debug ?? true,
    stub: opts.stub ?? false, referenceImages: [], createdAt: new Date(now.t), updatedAt: new Date(now.t), completedAt: null,
  };
  const run: Run = {
    _id: runId, projectId, trigger: 'create', status: 'running', agentModel: 'm', error: null,
    createdAt: new Date(now.t), startedAt: new Date(now.t),
    agentFinishedAt: opts.runAgentFinished ? new Date(now.t) : null, finishedAt: null,
  };
  const rawOutput = {
    key: `projects/${projectId}/generations/${generationId}/video.mp4`, mime: 'video/mp4',
    durationSec: opts.videoDurationSec ?? 8, sizeBytes: 1000,
  };
  const generation: Generation = GenerationSchema.parse({
    _id: generationId, projectId, runId, templateSlug: 'ugc-v2', templateVersion: '1', provider: 'gemini',
    model: 'gemini-omni-1.1-flash', agentModel: 'm', masterPrompt: 'prompt', referenceImageIds: [],
    params: { durationSec: 8, aspectRatio: '9:16' }, status: 'running', error: null, estimatedCost: 800,
    actualCost: null, providerCost: null, output: null, providerJobId: null, stub: opts.stub ?? false,
    createdAt: new Date(now.t), startedAt: new Date(now.t), finishedAt: null,
  });

  const w = {
    now,
    project,
    run,
    generation,
    rawOutput,
    clip: null as VoiceClip | null,
    objects: new Map<string, number>(), // key → size
    events: [] as RunEventDoc[],
    published: [] as RunEvent[],
    debug: [] as { name: string; output: unknown }[],
    jobs: [] as VideoComposeJob[],
    finalized: [] as FinalizeRunInput[],
    ledger: [] as { type: string; amount: number; note: string }[],
    charges: [] as { amount: number; note: string }[],
    hasWorker: true,
    enqueueError: null as Error | null,
    chargeError: null as Error | null,
    voiceTemplate: opts.templateHasVoice ?? true,
    order: [] as string[],
  };

  const generations: ComposeRepos['generations'] = {
    async get(id) { return id === generation._id ? { ...generation } : null; },
    async getByRunId(rid) { return rid === runId ? { ...generation } : null; },
    async setCompose(id, input, from) {
      if (id !== generation._id) return null;
      const current: ComposeStatus | 'none' = generation.compose?.status ?? 'none';
      if (from && from.length > 0 && !from.includes(current)) return null;
      const at = new Date(now.t);
      generation.compose = {
        ...input,
        startedAt: input.status === 'skipped' ? undefined : (generation.compose?.startedAt ?? at),
        ...(input.status !== 'pending' ? { finishedAt: at } : {}),
      };
      return { ...generation };
    },
    async markComposed(id, result) {
      if (id !== generation._id || generation.compose?.status !== 'pending') return null;
      generation.rawOutput = generation.output;
      generation.output = result.output;
      generation.compose = {
        ...generation.compose, status: 'succeeded', outputKey: result.output.key,
        ...(result.fitApplied ? { fitApplied: result.fitApplied } : {}), finishedAt: new Date(now.t),
      };
      return { ...generation };
    },
    async setCosts(id, costs) {
      if (id !== generation._id) return null;
      generation.costs = costs;
      return { ...generation };
    },
    async addWarning(id, warning) {
      if (id !== generation._id) return false;
      if (generation.warnings?.some((x) => x.code === warning.code)) return false;
      generation.warnings = [...(generation.warnings ?? []), warning];
      return true;
    },
    async listComposePendingBefore(before) {
      const startedAt = generation.compose?.startedAt;
      return generation.compose?.status === 'pending' && startedAt && startedAt < before ? [{ ...generation }] : [];
    },
    async listAwaitingVoice() {
      return run.status === 'running' && generation.status === 'succeeded' && !generation.compose ? [{ ...generation }] : [];
    },
  };

  const repos: ComposeRepos = {
    generations,
    runs: { async get(id) { return id === runId ? { ...run } : null; } },
    projects: { async get(id) { return id === projectId ? project : null; } },
    voiceClips: {
      async getByRunId(rid) { return rid === runId ? w.clip : null; },
      // Same guard as the real repo: only a `pending` clip can be settled, exactly once.
      async settle(id, input) {
        if (!w.clip || w.clip._id !== id || w.clip.status !== 'pending') return null;
        w.clip = {
          ...w.clip, status: input.status, key: input.key, durationSec: input.durationSec, costUsd: input.costUsd,
          error: input.error ?? null,
          ...(input.mime !== undefined ? { mime: input.mime } : {}),
          ...(input.characters !== undefined ? { characters: input.characters } : {}),
          ...(input.modelId !== undefined ? { modelId: input.modelId } : {}),
        };
        w.order.push(`clip.${input.status}`);
        return w.clip;
      },
      async listPendingBefore(before) {
        return w.clip?.status === 'pending' && w.clip.createdAt < before ? [w.clip] : [];
      },
    },
    events: {
      async insert(input) {
        const doc = { ...input, _id: randomUUID(), seq: w.events.length + 1, createdAt: new Date(now.t) } as RunEventDoc;
        w.events.push(doc);
        w.order.push(`insert:${input.type}`);
        return doc;
      },
    },
  };

  const deps: ComposeServiceDeps = {
    repos,
    templateHasVoice: async () => w.voiceTemplate,
    storage: {
      async statObject(key) {
        const size = w.objects.get(key);
        if (size === undefined) throw new Error(`missing ${key}`);
        return { size } as never;
      },
    },
    async enqueueCompose(job) {
      if (w.enqueueError) throw w.enqueueError;
      w.jobs.push(job);
      w.order.push('enqueue');
    },
    hasComposeWorker: async () => w.hasWorker,
    credit: {
      async charge(amount, ref) {
        if (w.chargeError) throw w.chargeError;
        if (w.charges.some((c) => c.note === ref.note)) return false;
        w.charges.push({ amount, note: ref.note });
        w.ledger.push({ type: 'deduct', amount: -amount, note: ref.note });
        return true;
      },
    },
    creditPerUsd: 1000,
    publisher: { async publish(_runId, event) { w.published.push(event); w.order.push(`publish:${event.type}`); } },
    async finalizeRun(input) {
      if (run.status !== 'running') return { closed: false };
      w.finalized.push(input);
      run.status = input.status;
      run.finishedAt = new Date(now.t);
      w.order.push(`run.${input.status}`);
      return { closed: true };
    },
    debugStep: async ({ name, output }) => { w.debug.push({ name, output }); },
    logger: { warn: () => undefined, error: () => undefined, info: () => undefined },
    now: () => new Date(now.t),
  };

  /** The media worker has just stored the video (status succeeded, credit settled). */
  function videoSucceeded(providerCostUsd: number | null = opts.providerCostUsd ?? 0.2): Generation {
    generation.status = 'succeeded';
    generation.output = { ...rawOutput };
    generation.actualCost = providerCostUsd === null ? 200 : providerCostUsd * 1000;
    generation.providerCost = providerCostUsd === null ? null : { amount: providerCostUsd, currency: 'USD' };
    generation.finishedAt = new Date(now.t);
    w.objects.set(rawOutput.key, rawOutput.sizeBytes);
    return { ...generation };
  }
  function videoFailed(): Generation {
    generation.status = 'failed';
    generation.error = { code: 'PROVIDER_ERROR', message: 'lỗi' };
    generation.finishedAt = new Date(now.t);
    return { ...generation };
  }
  function voiceClip(patch: Partial<VoiceClip> = {}): VoiceClip {
    const id = randomUUID();
    w.clip = {
      _id: id, projectId, runId, key: `projects/${projectId}/voice/${id}.mp3`, mime: 'audio/mpeg', durationSec: 6.5,
      characters: 100, costUsd: 0.022, voiceId: 'v1', modelId: 'm1', segments: [{ text: 'Xin chào' }],
      status: 'succeeded', error: null, stub: false, createdAt: new Date(now.t), ...patch,
    };
    return w.clip;
  }
  /** T-928: the clip was accepted and queued on `voice.generate`; a worker has not finished it. */
  function pendingVoiceClip(patch: Partial<VoiceClip> = {}): VoiceClip {
    return voiceClip({ key: null, durationSec: null, costUsd: 0, status: 'pending', ...patch });
  }
  function failedVoiceClip(): VoiceClip {
    return voiceClip({ key: null, durationSec: null, costUsd: 0, status: 'failed', error: { code: 'PROVIDER_ERROR', message: 'ElevenLabs lỗi' } });
  }
  function service() {
    return createComposeService(deps);
  }
  const composedKey = `projects/${projectId}/generations/${generationId}/composed.mp4`;
  const names = () => w.debug.map((d) => d.name);
  return Object.assign(w, { generations, repos, deps, videoSucceeded, videoFailed, voiceClip, pendingVoiceClip, failedVoiceClip, service, composedKey, names });
}
