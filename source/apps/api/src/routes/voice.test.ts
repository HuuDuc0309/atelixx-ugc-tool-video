// Voice routes + service (T-923, async + exact voice since T-928): POST /internal/voice (accept + queue),
// the `voice.generate` worker body (`processJob`), GET /api/admin/voices, GET /api/admin/voices/:voiceId,
// POST /api/admin/voices/preview, GET /api/admin/debug/runs/:runId/voice. Real Fastify server + real
// workspace loader + the real ElevenLabs adapter, but `fetch` is replaced by a fake: ElevenLabs is never
// contacted. In-memory repos.
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { AppError, ProjectSchema, type Project, type Run, type VoiceClip, type VoiceGenerateJob, voiceCostUsd } from '@ugc/core';
import { newId } from '@ugc/db';
import { parseMp3, silentMp3Frames } from '@ugc/providers';
import type { FastifyInstance } from 'fastify';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createServer, type ApiContext } from '../server.js';
import { createVoiceProvider, createVoiceService, type VoiceService } from '../services/voice.js';
import { createDebugStepWriter } from '../workers/media-video.js';
import { createWorkspace } from '../workspace/index.js';

const TOKEN = 'test-token';
const XI_KEY = 'xi-secret-key-123';
const HEADER = Buffer.from([0xff, 0xfb, 0x90, 0xc0]);

// --- fixtures -------------------------------------------------------------------------

function templateJson(slug: string, voice?: Record<string, unknown>): Record<string, unknown> {
  return {
    slug,
    name: slug,
    description: '',
    enabled: true,
    order: 1,
    inputSchema: { textFields: [], imageSlots: [] },
    video: { provider: 'gemini', model: 'gemini-omni-1.1-flash', params: { durationSec: 8 } },
    ...(voice ? { voice } : {}),
  };
}

let workSpaceRoot: string;

beforeAll(async () => {
  workSpaceRoot = await mkdtemp(join(tmpdir(), 'ugc-api-voice-'));
  await mkdir(join(workSpaceRoot, 'config'), { recursive: true });
  const templates: Record<string, Record<string, unknown>> = {
    'vo-promo': templateJson('vo-promo', {
      provider: 'elevenlabs',
      voiceId: 'voice_real',
      modelId: 'eleven_turbo_v2_5',
      stability: 0.5,
    }),
    'vo-default-model': templateJson('vo-default-model', { provider: 'elevenlabs', voiceId: 'voice_real' }),
    // The real voice of the PM's check: verified for Vietnamese with eleven_v4* models, no modelId in the template.
    'vo-cuong': templateJson('vo-cuong', { provider: 'elevenlabs', voiceId: 'oDwTDN34TJi6YiaJ8uzb' }),
    'vo-cuong-speed': templateJson('vo-cuong-speed', { provider: 'elevenlabs', voiceId: 'oDwTDN34TJi6YiaJ8uzb', speed: 1.1 }),
    'vo-no-vi-model': templateJson('vo-no-vi-model', { provider: 'elevenlabs', voiceId: 'voice_real', modelId: 'eleven_multilingual_v2' }),
    'vo-turbo-only': templateJson('vo-turbo-only', { provider: 'elevenlabs', voiceId: 'voice_turbo' }),
    'vo-placeholder': templateJson('vo-placeholder', { provider: 'elevenlabs', voiceId: 'CHON_GIONG_O_ADMIN' }),
    'no-voice': templateJson('no-voice'),
  };
  for (const [slug, json] of Object.entries(templates)) {
    const dir = join(workSpaceRoot, 'templates', slug);
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, 'template.json'), JSON.stringify(json));
    await writeFile(join(dir, 'instructions.md'), '# Hướng dẫn');
  }
});

afterAll(async () => {
  await rm(workSpaceRoot, { recursive: true, force: true });
});

// --- fakes ----------------------------------------------------------------------------

type State = {
  projects: Project[];
  runs: Run[];
  clips: VoiceClip[];
  objects: Map<string, { data: Buffer; mime: string }>;
  debugSteps: { runId: string; name: string | null; output: string | null }[];
  repos: Record<string, unknown>;
  storage: Record<string, unknown>;
};

function createState(): State {
  const state: State = { projects: [], runs: [], clips: [], objects: new Map(), debugSteps: [], repos: {}, storage: {} };
  state.repos = {
    projects: {
      get: async (id: string) => state.projects.find((p) => p._id === id) ?? null,
      getOrThrow: async (id: string) => {
        const p = state.projects.find((x) => x._id === id);
        if (!p) throw new AppError('NOT_FOUND');
        return p;
      },
    },
    runs: { get: async (id: string) => state.runs.find((r) => r._id === id) ?? null },
    voiceClips: {
      // Same contract as the real repo: unique runId → GENERATION_EXISTS.
      insert: async (input: Omit<VoiceClip, 'createdAt' | 'error' | 'stub'> & { error?: VoiceClip['error']; stub?: boolean }) => {
        if (state.clips.some((c) => c.runId === input.runId)) throw new AppError('GENERATION_EXISTS');
        const doc = { ...input, error: input.error ?? null, stub: input.stub ?? false, createdAt: new Date() } as VoiceClip;
        state.clips.push(doc);
        return doc;
      },
      getByRunId: async (runId: string) => state.clips.find((c) => c.runId === runId) ?? null,
      get: async (id: string) => state.clips.find((c) => c._id === id) ?? null,
      // Same guard as the real repo: only a `pending` clip is settled, once.
      settle: async (id: string, input: Record<string, unknown>) => {
        const clip = state.clips.find((c) => c._id === id);
        if (!clip || clip.status !== 'pending') return null;
        Object.assign(clip, { ...input, error: input.error ?? null });
        return clip;
      },
    },
    debugEvents: {
      insert: async (input: { runId: string; name: string | null; output: string | null }) => {
        state.debugSteps.push({ runId: input.runId, name: input.name, output: input.output });
        return {
          _id: newId(), seq: state.debugSteps.length, toolUseId: null, isError: false, input: null,
          at: new Date(), createdAt: new Date(), projectId: 'p', kind: 'step', ...input,
        };
      },
    },
  };
  state.storage = {
    putObject: async (key: string, body: Buffer, mime: string) => {
      state.objects.set(key, { data: body, mime });
    },
    statObject: async (key: string) => {
      const o = state.objects.get(key);
      if (!o) throw new Error('NoSuchKey');
      return { size: o.data.length };
    },
    getObject: async (key: string) => Readable.from(state.objects.get(key)!.data),
    getRange: async (key: string, start: number, end?: number) =>
      Readable.from(state.objects.get(key)!.data.subarray(start, end === undefined ? undefined : end + 1)),
  };
  return state;
}

function seed(
  state: State,
  opts: { template?: string; debug?: boolean; stub?: boolean; runStatus?: Run['status'] } = {},
): { project: Project; run: Run } {
  const now = new Date();
  const runId = newId();
  const project = ProjectSchema.parse({
    _id: newId(),
    title: 'Voice test',
    templateSlug: opts.template ?? 'vo-promo',
    templateVersion: 'v1',
    status: 'running',
    inputValues: {},
    note: '',
    referenceImages: [],
    creditAccountId: 'default',
    activeRunId: runId,
    debug: opts.debug ?? false,
    stub: opts.stub ?? false,
    createdAt: now,
    updatedAt: now,
    completedAt: null,
  });
  const run: Run = {
    _id: runId,
    projectId: project._id,
    trigger: 'create',
    status: opts.runStatus ?? 'running',
    agentModel: 'm',
    error: null,
    createdAt: now,
    startedAt: now,
    finishedAt: null,
  };
  state.projects.push(project);
  state.runs.push(run);
  return { project, run };
}

type FetchCall = { url: string; init: RequestInit };
let fetchCalls: FetchCall[];
let fetchHandler: (call: FetchCall) => Response | Promise<Response>;

function mp3Response(frames = 40): Response {
  return new Response(silentMp3Frames(HEADER, frames), { status: 200, headers: { 'content-type': 'audio/mpeg' } });
}

/** The ElevenLabs facts the PM verified (read-only API check), as the fake server answers them. */
const MODELS = [
  { model_id: 'eleven_v4', name: 'Eleven v4', can_do_text_to_speech: true, character_cost_multiplier: 1, maximum_text_length_per_request: 100000, languages: [{ language_id: 'vi' }, { language_id: 'en' }] },
  { model_id: 'eleven_v4_turbo', name: 'Eleven v4 Turbo', can_do_text_to_speech: true, character_cost_multiplier: 0.5, languages: [{ language_id: 'vi' }] },
  { model_id: 'eleven_v3', name: 'Eleven v3', can_do_text_to_speech: true, character_cost_multiplier: 1, maximum_text_length_per_request: 5000, languages: [{ language_id: 'vi' }] },
  { model_id: 'eleven_flash_v2_5', name: 'Flash v2.5', can_do_text_to_speech: true, character_cost_multiplier: 0.5, languages: [{ language_id: 'vi' }] },
  { model_id: 'eleven_multilingual_v2', name: 'Multilingual v2', can_do_text_to_speech: true, character_cost_multiplier: 1, languages: [{ language_id: 'en' }, { language_id: 'de' }] },
];
const CUONG_DETAIL = {
  voice_id: 'oDwTDN34TJi6YiaJ8uzb',
  name: 'Cuong - Southern Vietnamese Cinematic',
  settings: { stability: 0.5, similarity_boost: 0.75, style: 0, speed: 1, use_speaker_boost: true },
  verified_languages: ['eleven_v4', 'eleven_v4_eval', 'eleven_v4_exp', 'eleven_v4_hq', 'eleven_v4_post_trained', 'eleven_v4_turbo', 'eleven_v4_turbo_exp'].map(
    (model_id) => ({ language: 'vi', model_id }),
  ),
};
const TURBO_ONLY_DETAIL = {
  voice_id: 'voice_turbo',
  name: 'Turbo only',
  settings: { stability: 0.4 },
  verified_languages: [{ language: 'vi', model_id: 'eleven_v4_eval' }, { language: 'vi', model_id: 'eleven_v4_turbo' }],
};

function defaultFetch(call: FetchCall): Response {
  const url = call.url;
  if (url.includes('/v1/text-to-speech/')) return mp3Response();
  if (url.endsWith('/v1/models')) return new Response(JSON.stringify(MODELS), { status: 200 });
  if (url.includes('/v1/voices/oDwTDN34TJi6YiaJ8uzb')) return new Response(JSON.stringify(CUONG_DETAIL), { status: 200 });
  if (url.includes('/v1/voices/voice_turbo')) return new Response(JSON.stringify(TURBO_ONLY_DETAIL), { status: 200 });
  if (url.includes('/v1/voices/voice_real')) return new Response(JSON.stringify({ voice_id: 'voice_real', name: 'Real', settings: null }), { status: 200 });
  return new Response(JSON.stringify({ detail: { status: 'voice_not_found' } }), { status: 404 });
}

beforeEach(() => {
  fetchCalls = [];
  fetchHandler = defaultFetch;
  vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const call = { url: String(input), init: init ?? {} };
    fetchCalls.push(call);
    return fetchHandler(call);
  });
});

const openApps: FastifyInstance[] = [];
/** The fake `voice.generate` queue: every accepted job lands here. */
const queuedJobs: VoiceGenerateJob[] = [];
let queueFails = false;
const voiceQueue = {
  add: vi.fn(async (_name: string, data: VoiceGenerateJob) => {
    if (queueFails) throw new Error('redis down');
    queuedJobs.push(data);
  }),
};
beforeEach(() => {
  queuedJobs.length = 0;
  queueFails = false;
  voiceQueue.add.mockClear();
});

/** The `voice.generate` worker: the same service the bootstrap builds, over the same in-memory state. */
function makeWorker(
  state: State,
  config: Record<string, unknown> = {},
  extra: { onClipSettled?: (runId: string) => Promise<void>; now?: () => number; logger?: { warn(fields: Record<string, unknown>, message: string): void; error(fields: Record<string, unknown>, message: string): void } } = {},
): VoiceService {
  const cfg = {
    ELEVENLABS_API_KEY: XI_KEY,
    ELEVENLABS_USD_PER_1K_CHARS: 0.22,
    ELEVENLABS_DEFAULT_MODEL: 'eleven_v4',
    ELEVENLABS_LANGUAGE_CODE: 'vi',
    ELEVENLABS_MAX_RETRIES: 0,
    VOICE_GENERATE_TIMEOUT_MS: 180_000,
    ...config,
  } as never as Parameters<typeof createVoiceProvider>[0] & Record<string, never>;
  const c = cfg as unknown as Record<string, string | number | undefined>;
  return createVoiceService({
    repos: state.repos as never,
    workspace: createWorkspace(workSpaceRoot),
    storage: state.storage as never,
    provider: createVoiceProvider(cfg),
    usdPer1kChars: c.ELEVENLABS_USD_PER_1K_CHARS as number,
    defaultModelId: c.ELEVENLABS_DEFAULT_MODEL as string,
    languageCode: c.ELEVENLABS_LANGUAGE_CODE as string,
    generateTimeoutMs: c.VOICE_GENERATE_TIMEOUT_MS as number,
    debugStep: createDebugStepWriter({
      repos: state.repos as never,
      publish: async () => 1,
      logger: { warn: vi.fn() },
    }),
    ...(extra.onClipSettled ? { onClipSettled: extra.onClipSettled } : {}),
    ...(extra.now ? { now: extra.now } : {}),
    logger: extra.logger ?? { warn: vi.fn(), error: vi.fn() },
  });
}

function makeApp(state: State, config: Record<string, unknown> = {}, extra: Record<string, unknown> = {}): FastifyInstance {
  const ctx = {
    config: {
      WEB_ORIGIN: 'http://localhost:3000',
      // T-933: these tests exercise the routes, not the login (see auth/auth.test.ts).
      AUTH_REQUIRED: false,
      SERVICE_TOKEN: TOKEN,
      RATE_VIDEO_PER_MIN: 100,
      VIDEO_PRICING: {},
      ELEVENLABS_API_KEY: XI_KEY,
      ELEVENLABS_USD_PER_1K_CHARS: 0.22,
      ELEVENLABS_DEFAULT_MODEL: 'eleven_v4',
      ELEVENLABS_LANGUAGE_CODE: 'vi',
      VOICE_GENERATE_TIMEOUT_MS: 180_000,
      ELEVENLABS_MAX_RETRIES: 0,
      ...config,
    },
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn(), fatal: vi.fn(), child: vi.fn() },
    db: { command: vi.fn() },
    redis: { ping: vi.fn(), publish: vi.fn(async () => 1) },
    repos: state.repos,
    storage: state.storage,
    workspace: createWorkspace(workSpaceRoot),
    queues: { agentRun: { add: vi.fn() }, mediaVideo: { forModel: () => ({ add: vi.fn() }) }, voiceGenerate: voiceQueue },
    ...extra,
  } as unknown as ApiContext;
  const app = createServer(ctx);
  openApps.push(app);
  return app;
}

afterEach(async () => {
  vi.unstubAllGlobals();
  await Promise.all(openApps.splice(0).map((app) => app.close()));
});

const auth = { 'x-service-token': TOKEN };
const SEGMENTS = [{ text: 'Xin chào các mẹ', pauseAfterSec: 0.5 }, { text: 'Sữa này bé nhà em rất thích' }];
const CHARS = 'Xin chào các mẹ'.length + 'Sữa này bé nhà em rất thích'.length;

function postVoice(app: FastifyInstance, payload: unknown, headers: Record<string, string> = auth) {
  return app.inject({ method: 'POST', url: '/internal/voice', headers, payload: payload as Record<string, unknown> });
}

// --- POST /internal/voice (accept + queue) ----------------------------------------------

/** The debug step `name` of a run, parsed. */
function stepOf(state: State, name: string): Record<string, unknown> {
  const step = state.debugSteps.find((x) => x.name === name);
  if (!step) throw new Error(`no debug step ${name}; have ${state.debugSteps.map((x) => x.name).join(',')}`);
  return JSON.parse(step.output ?? 'null') as Record<string, unknown>;
}

/** Accept through the route, then let the worker take the job. */
async function acceptAndRun(
  state: State,
  app: FastifyInstance,
  worker: VoiceService,
  seeded: { project: Project; run: Run },
  segments: unknown = SEGMENTS,
): Promise<{ audioId: string }> {
  const res = await postVoice(app, { projectId: seeded.project._id, runId: seeded.run._id, segments });
  expect(res.statusCode).toBe(202);
  await worker.processJob(queuedJobs.at(-1));
  return res.json() as { audioId: string };
}

describe('POST /internal/voice', () => {
  it('requires the service token (and does nothing without it)', async () => {
    const state = createState();
    const { project, run } = seed(state);
    const app = makeApp(state);
    const body = { projectId: project._id, runId: run._id, segments: SEGMENTS };
    expect((await postVoice(app, body, {})).statusCode).toBe(401);
    expect((await postVoice(app, body, { 'x-service-token': 'nope' })).statusCode).toBe(401);
    expect(fetchCalls).toHaveLength(0);
    expect(state.clips).toHaveLength(0);
    expect(queuedJobs).toHaveLength(0);
  });

  it('T-928: accepts at once (202 { audioId, accepted }), stores a pending clip and queues voice.generate — no ElevenLabs call, no audio facts', async () => {
    const state = createState();
    const { project, run } = seed(state, { debug: true });
    const app = makeApp(state);

    const res = await postVoice(app, { projectId: project._id, runId: run._id, segments: SEGMENTS });
    expect(res.statusCode).toBe(202);
    const body = res.json() as Record<string, unknown>;
    expect(body).toEqual({ audioId: expect.any(String), accepted: true });
    expect(body).not.toHaveProperty('durationSec');
    expect(body).not.toHaveProperty('characters');
    expect(body).not.toHaveProperty('costUsd');
    expect(fetchCalls).toHaveLength(0);
    expect(state.objects.size).toBe(0);

    expect(state.clips).toHaveLength(1);
    expect(state.clips[0]).toMatchObject({
      _id: body.audioId,
      projectId: project._id,
      runId: run._id,
      key: null,
      status: 'pending',
      voiceId: 'voice_real',
      modelId: 'eleven_turbo_v2_5', // provisional: the template's choice; the worker records the model really used
      tempo: 1.3, // T-939: the template sets none -> the default travels with the clip
      characters: CHARS,
      costUsd: 0,
      durationSec: null,
      stub: false,
    });
    // jobId = audioId; the job carries the template voice as it was when the agent asked
    expect(voiceQueue.add).toHaveBeenCalledWith(
      'voice.generate',
      { audioId: body.audioId, runId: run._id, projectId: project._id, voice: { provider: 'elevenlabs', voiceId: 'voice_real', modelId: 'eleven_turbo_v2_5', stability: 0.5 } },
      expect.objectContaining({ attempts: 1, jobId: body.audioId }),
    );
    expect(state.debugSteps.map((s) => s.name)).toEqual(['voice_queued']);
  });

  it('does not wake the join on accept (the clip is still pending); no debug step for a customer project', async () => {
    const state = createState();
    const { project, run } = seed(state, { template: 'vo-default-model' });
    const compose = { onVoiceSettled: vi.fn(async () => undefined) };
    const app = makeApp(state, {}, { compose });
    expect((await postVoice(app, { projectId: project._id, runId: run._id, segments: [{ text: 'Một câu' }] })).statusCode).toBe(202);
    expect(compose.onVoiceSettled).not.toHaveBeenCalled();
    expect(state.clips[0]!.modelId).toBe('eleven_v4'); // provisional = ELEVENLABS_DEFAULT_MODEL
    expect(state.debugSteps).toHaveLength(0);
  });

  it('stub mode (debug + stub) is recorded on the clip; the worker later makes the mp3 without any network', async () => {
    const state = createState();
    const seeded = seed(state, { debug: true, stub: true });
    const app = makeApp(state, { ELEVENLABS_API_KEY: undefined });
    const { audioId } = await acceptAndRun(state, app, makeWorker(state, { ELEVENLABS_API_KEY: undefined }), seeded);
    expect(fetchCalls).toHaveLength(0);
    expect(state.clips[0]).toMatchObject({ _id: audioId, stub: true, costUsd: 0, status: 'succeeded', characters: CHARS });
    expect(state.clips[0]!.durationSec).toBeGreaterThan(0);
    expect(parseMp3(state.objects.get(state.clips[0]!.key!)!.data)).not.toBeNull();
  });

  it('a customer project never gets the stub: without the key the request fails fast', async () => {
    const state = createState();
    const customer = seed(state, { debug: false, stub: true });
    const app = makeApp(state, { ELEVENLABS_API_KEY: undefined });
    const res = await postVoice(app, { projectId: customer.project._id, runId: customer.run._id, segments: SEGMENTS });
    expect(res.statusCode).toBe(502);
    expect(fetchCalls).toHaveLength(0);
    expect(queuedJobs).toHaveLength(0);
  });

  it('allows ONE clip per run: a second call is GENERATION_EXISTS, even while the first is pending', async () => {
    const state = createState();
    const { project, run } = seed(state);
    const app = makeApp(state);
    const body = { projectId: project._id, runId: run._id, segments: [{ text: 'Một câu' }] };
    expect((await postVoice(app, body)).statusCode).toBe(202);
    const second = await postVoice(app, body);
    expect(second.statusCode).toBe(409);
    expect(second.json().error.code).toBe('GENERATION_EXISTS');
    expect(queuedJobs).toHaveLength(1);
    expect(state.clips).toHaveLength(1);
  });

  it('rejects bad input without queueing anything', async () => {
    const state = createState();
    const { project, run } = seed(state);
    const noVoice = seed(state, { template: 'no-voice' });
    const placeholder = seed(state, { template: 'vo-placeholder' });
    const stopped = seed(state, { runStatus: 'completed' });
    const app = makeApp(state);

    const empty = await postVoice(app, { projectId: project._id, runId: run._id, segments: [] });
    expect(empty.statusCode).toBe(400);
    expect(empty.json().error.code).toBe('INVALID_PARAMS');
    const tooLong = await postVoice(app, { projectId: project._id, runId: run._id, segments: [{ text: 'x'.repeat(501) }] });
    expect(tooLong.json().error.code).toBe('INVALID_PARAMS');
    const blank = await postVoice(app, { projectId: project._id, runId: run._id, segments: [{ text: '   ' }] });
    expect(blank.statusCode).toBe(400);
    expect(blank.json().error.code).toBe('INVALID_PARAMS');

    const plain = await postVoice(app, { projectId: noVoice.project._id, runId: noVoice.run._id, segments: SEGMENTS });
    expect(plain.statusCode).toBe(400);
    expect(plain.json().error.code).toBe('INVALID_PARAMS');

    const todo = await postVoice(app, { projectId: placeholder.project._id, runId: placeholder.run._id, segments: SEGMENTS });
    expect(todo.statusCode).toBe(422);
    expect(todo.json().error.code).toBe('TEMPLATE_INVALID');

    const inactive = await postVoice(app, { projectId: stopped.project._id, runId: stopped.run._id, segments: SEGMENTS });
    expect(inactive.statusCode).toBe(409);
    expect(inactive.json().error.code).toBe('RUN_NOT_ACTIVE');
    const mismatch = await postVoice(app, { projectId: noVoice.project._id, runId: run._id, segments: SEGMENTS });
    expect(mismatch.json().error.code).toBe('RUN_NOT_ACTIVE');

    expect(fetchCalls).toHaveLength(0);
    expect(queuedJobs).toHaveLength(0);
    expect(state.clips).toHaveLength(0); // invalid input never takes the run's slot
  });

  it('a queue failure fails the clip (no job, no cost), tells the join and answers INTERNAL', async () => {
    const state = createState();
    const { project, run } = seed(state, { debug: true });
    const compose = { onVoiceSettled: vi.fn(async () => { expect(state.clips[0]).toMatchObject({ status: 'failed' }); }) };
    const app = makeApp(state, {}, { compose });
    queueFails = true;
    const res = await postVoice(app, { projectId: project._id, runId: run._id, segments: SEGMENTS });
    expect(res.statusCode).toBe(500);
    expect(res.json().error.code).toBe('INTERNAL');
    expect(state.clips[0]).toMatchObject({ status: 'failed', key: null, costUsd: 0, error: { code: 'INTERNAL' } });
    expect(compose.onVoiceSettled).toHaveBeenCalledOnce();
    expect(state.debugSteps.map((x) => x.name)).toEqual(['voice_failed']);
  });

  it('without ELEVENLABS_API_KEY: PROVIDER_ERROR "chưa cấu hình", failed clip kept for audit, join told', async () => {
    const state = createState();
    const { project, run } = seed(state, { debug: true });
    const compose = { onVoiceSettled: vi.fn(async () => undefined) };
    const app = makeApp(state, { ELEVENLABS_API_KEY: undefined }, { compose });
    const res = await postVoice(app, { projectId: project._id, runId: run._id, segments: SEGMENTS });
    expect(res.statusCode).toBe(502);
    expect(res.json().error.code).toBe('PROVIDER_ERROR');
    expect(res.json().error.message).toMatch(/Chưa cấu hình giọng đọc/);
    expect(fetchCalls).toHaveLength(0);
    expect(queuedJobs).toHaveLength(0);
    expect(state.clips[0]).toMatchObject({ status: 'failed', key: null, costUsd: 0, characters: CHARS, error: { code: 'PROVIDER_ERROR' } });
    expect(state.debugSteps.map((s) => s.name)).toEqual(['voice_failed']);
    expect(compose.onVoiceSettled).toHaveBeenCalledOnce();
  });

  it('a request that never created a clip (invalid input) does not wake the join', async () => {
    const state = createState();
    const { project, run } = seed(state);
    const compose = { onVoiceSettled: vi.fn(async () => undefined) };
    const app = makeApp(state, {}, { compose });
    expect((await postVoice(app, { projectId: project._id, runId: run._id, segments: [] })).statusCode).toBe(400);
    expect(compose.onVoiceSettled).not.toHaveBeenCalled();
  });

  it('is refused (INTERNAL, failed clip) when no voice.generate producer is wired', async () => {
    const state = createState();
    const { project, run } = seed(state);
    const app = makeApp(state, {}, { queues: { agentRun: { add: vi.fn() }, mediaVideo: { forModel: () => ({ add: vi.fn() }) } } });
    const res = await postVoice(app, { projectId: project._id, runId: run._id, segments: SEGMENTS });
    expect(res.statusCode).toBe(500);
    expect(state.clips[0]).toMatchObject({ status: 'failed' });
  });
});

// --- the voice.generate worker (processJob) --------------------------------------------

describe('voice.generate worker: exact voice (T-928)', () => {
  it('Cuong (verified for vi with eleven_v4*): model eleven_v4, language_code vi, NO voice_settings; clip records the real model; cost x1', async () => {
    const state = createState();
    const seeded = seed(state, { template: 'vo-cuong', debug: true });
    const settled = vi.fn(async () => undefined);
    const app = makeApp(state);
    const worker = makeWorker(state, {}, { onClipSettled: settled });
    const { audioId } = await acceptAndRun(state, app, worker, seeded, [{ text: 'Xin chào các mẹ' }, { text: 'Sữa này bé nhà em rất thích' }]);

    const tts = fetchCalls.filter((c) => c.url.includes('/text-to-speech/'));
    expect(tts).toHaveLength(1); // no pause: one request
    expect(tts[0]!.url).toContain('/v1/text-to-speech/oDwTDN34TJi6YiaJ8uzb?');
    const sent = JSON.parse(String(tts[0]!.init.body)) as Record<string, unknown>;
    expect(sent).toMatchObject({ model_id: 'eleven_v4', language_code: 'vi' });
    expect(sent).not.toHaveProperty('voice_settings');
    expect((tts[0]!.init.headers as Record<string, string>)['xi-api-key']).toBe(XI_KEY);

    const chars = 'Xin chào các mẹ'.length + 'Sữa này bé nhà em rất thích'.length;
    const key = `projects/${seeded.project._id}/voice/${audioId}.mp3`;
    expect(state.objects.get(key)!.mime).toBe('audio/mpeg');
    expect(state.clips[0]).toMatchObject({
      _id: audioId, status: 'succeeded', key, voiceId: 'oDwTDN34TJi6YiaJ8uzb', modelId: 'eleven_v4', characters: chars,
      costUsd: voiceCostUsd(chars, 0.22, 1), error: null,
    });
    expect(parseMp3(state.objects.get(key)!.data)!.durationSec).toBeCloseTo(state.clips[0]!.durationSec!, 2);
    expect(settled).toHaveBeenCalledExactlyOnceWith(seeded.run._id);

    // debug timeline shows the model + voice really used
    expect(state.debugSteps.map((x) => x.name)).toEqual(['voice_queued', 'voice_started', 'voice_generated']);
    expect(stepOf(state, 'voice_started')).toMatchObject({
      voiceId: 'oDwTDN34TJi6YiaJ8uzb', modelId: 'eleven_v4', modelSource: 'voice_verified', languageCode: 'vi', voiceSettingsSent: [], costMultiplier: 1,
    });
    expect(stepOf(state, 'voice_generated')).toMatchObject({ audioId, voiceId: 'oDwTDN34TJi6YiaJ8uzb', modelId: 'eleven_v4', characters: chars, costUsd: state.clips[0]!.costUsd });
  });

  it('an override sends ONLY the overridden fields', async () => {
    const state = createState();
    const seeded = seed(state, { template: 'vo-cuong-speed' });
    await acceptAndRun(state, makeApp(state), makeWorker(state), seeded, [{ text: 'Một câu' }]);
    const sent = JSON.parse(String(fetchCalls.find((c) => c.url.includes('/text-to-speech/'))!.init.body)) as Record<string, unknown>;
    expect(sent).toEqual({ text: 'Một câu', model_id: 'eleven_v4', language_code: 'vi', voice_settings: { speed: 1.1 } });
  });

  it('template modelId wins; a 0.5x model halves the cost; the clip records that model', async () => {
    const state = createState();
    const seeded = seed(state, { template: 'vo-promo', debug: true }); // eleven_turbo_v2_5, stability 0.5
    // eleven_turbo_v2_5 is not in the fake /v1/models: the static multiplier table (x0.5) takes over
    await acceptAndRun(state, makeApp(state), makeWorker(state), seeded, SEGMENTS);
    const tts = fetchCalls.filter((c) => c.url.includes('/text-to-speech/'));
    expect(tts).toHaveLength(2); // a pause splits the lines
    for (const call of tts) {
      expect(JSON.parse(String(call.init.body))).toMatchObject({ model_id: 'eleven_turbo_v2_5', voice_settings: { stability: 0.5 } });
    }
    expect(state.clips[0]).toMatchObject({ status: 'succeeded', modelId: 'eleven_turbo_v2_5', characters: CHARS });
    expect(state.clips[0]!.costUsd).toBe(voiceCostUsd(CHARS, 0.22, 0.5));
    expect(stepOf(state, 'voice_started')).toMatchObject({ modelSource: 'template', voiceSettingsSent: ['stability'] });
  });

  it('only eleven_v4_turbo is usable for the voice -> that model, cost x0.5 (from /v1/models)', async () => {
    const state = createState();
    const seeded = seed(state, { template: 'vo-turbo-only' });
    await acceptAndRun(state, makeApp(state), makeWorker(state), seeded, [{ text: 'Một câu' }]);
    expect(JSON.parse(String(fetchCalls.find((c) => c.url.includes('/text-to-speech/'))!.init.body))).toMatchObject({ model_id: 'eleven_v4_turbo', language_code: 'vi' });
    expect(state.clips[0]).toMatchObject({ modelId: 'eleven_v4_turbo', costUsd: voiceCostUsd('Một câu'.length, 0.22, 0.5) });
  });

  it('a model without Vietnamese (eleven_multilingual_v2) is used as the template says but gets NO language_code', async () => {
    const state = createState();
    const seeded = seed(state, { template: 'vo-no-vi-model' });
    await acceptAndRun(state, makeApp(state), makeWorker(state), seeded, [{ text: 'Một câu' }]);
    const sent = JSON.parse(String(fetchCalls.find((c) => c.url.includes('/text-to-speech/'))!.init.body)) as Record<string, unknown>;
    expect(sent.model_id).toBe('eleven_multilingual_v2');
    expect(sent).not.toHaveProperty('language_code');
  });

  it('ELEVENLABS_LANGUAGE_CODE=off never sends language_code', async () => {
    const state = createState();
    const seeded = seed(state, { template: 'vo-cuong' });
    await acceptAndRun(state, makeApp(state), makeWorker(state, { ELEVENLABS_LANGUAGE_CODE: 'off' }), seeded, [{ text: 'Một câu' }]);
    expect(JSON.parse(String(fetchCalls.find((c) => c.url.includes('/text-to-speech/'))!.init.body))).not.toHaveProperty('language_code');
  });

  it('voice lookup failure falls back to the default model (eleven_v4) and the clip still succeeds', async () => {
    const state = createState();
    const seeded = seed(state, { template: 'vo-default-model' });
    fetchHandler = (call) => (call.url.includes('/v1/voices/') ? new Response('boom', { status: 500 }) : defaultFetch(call));
    const logger = { warn: vi.fn(), error: vi.fn() };
    await acceptAndRun(state, makeApp(state), makeWorker(state, {}, { logger }), seeded, [{ text: 'Một câu' }]);
    expect(JSON.parse(String(fetchCalls.find((c) => c.url.includes('/text-to-speech/'))!.init.body))).toMatchObject({ model_id: 'eleven_v4', language_code: 'vi' });
    expect(state.clips[0]).toMatchObject({ status: 'succeeded', modelId: 'eleven_v4' });
    expect(logger.warn).toHaveBeenCalledWith(expect.objectContaining({ voiceId: 'voice_real' }), expect.stringContaining('voice detail lookup failed'));
  });

  it('/v1/models failure: the static table gives model, language and the x0.5 multiplier', async () => {
    const state = createState();
    const seeded = seed(state, { template: 'vo-turbo-only' });
    fetchHandler = (call) => (call.url.endsWith('/v1/models') ? new Response('{}', { status: 500 }) : defaultFetch(call));
    await acceptAndRun(state, makeApp(state), makeWorker(state), seeded, [{ text: 'Một câu' }]);
    expect(state.clips[0]).toMatchObject({ status: 'succeeded', modelId: 'eleven_v4_turbo', costUsd: voiceCostUsd('Một câu'.length, 0.22, 0.5) });
    expect(JSON.parse(String(fetchCalls.find((c) => c.url.includes('/text-to-speech/'))!.init.body)).language_code).toBe('vi');
  });

  it('caches the voice detail and the model list between clips', async () => {
    const state = createState();
    const worker = makeWorker(state);
    const app = makeApp(state);
    for (let i = 0; i < 3; i += 1) {
      await acceptAndRun(state, app, worker, seed(state, { template: 'vo-cuong' }), [{ text: 'Một câu' }]);
    }
    expect(fetchCalls.filter((c) => c.url.includes('/v1/voices/'))).toHaveLength(1);
    expect(fetchCalls.filter((c) => c.url.endsWith('/v1/models'))).toHaveLength(1);
    expect(fetchCalls.filter((c) => c.url.includes('/text-to-speech/'))).toHaveLength(3);
  });

  it('stub: no network at all, cost 0, no lookups', async () => {
    const state = createState();
    const seeded = seed(state, { template: 'vo-cuong', debug: true, stub: true });
    await acceptAndRun(state, makeApp(state), makeWorker(state), seeded);
    expect(fetchCalls).toHaveLength(0);
    expect(state.clips[0]).toMatchObject({ status: 'succeeded', costUsd: 0, stub: true });
  });

  it('ElevenLabs failure: clip failed (no cost, no object), key never leaks, join told', async () => {
    const state = createState();
    const seeded = seed(state, { template: 'vo-cuong', debug: true });
    fetchHandler = (call) =>
      call.url.includes('/text-to-speech/')
        ? new Response(JSON.stringify({ detail: { status: 'invalid_api_key', message: `bad ${XI_KEY}` } }), { status: 401 })
        : defaultFetch(call);
    const settled = vi.fn(async () => undefined);
    await acceptAndRun(state, makeApp(state), makeWorker(state, {}, { onClipSettled: settled }), seeded, [{ text: 'Một câu' }]);
    expect(state.clips[0]).toMatchObject({ status: 'failed', key: null, costUsd: 0, error: { code: 'PROVIDER_ERROR' } });
    expect(JSON.stringify(state.clips[0])).not.toContain(XI_KEY);
    expect(JSON.stringify(state.debugSteps)).not.toContain(XI_KEY);
    expect(state.objects.size).toBe(0);
    expect(settled).toHaveBeenCalledOnce();
    expect(state.debugSteps.map((x) => x.name)).toEqual(['voice_queued', 'voice_started', 'voice_failed']);
  });

  it('retries transient failures inside the adapter (ELEVENLABS_MAX_RETRIES) and then succeeds', async () => {
    const state = createState();
    const seeded = seed(state, { template: 'vo-cuong' });
    let n = 0;
    fetchHandler = (call) => (call.url.includes('/text-to-speech/') && ++n < 2 ? new Response('{"detail":"busy"}', { status: 503 }) : defaultFetch(call));
    await acceptAndRun(state, makeApp(state), makeWorker(state, { ELEVENLABS_MAX_RETRIES: 1 }), seeded, [{ text: 'Một câu' }]);
    expect(fetchCalls.filter((c) => c.url.includes('/text-to-speech/'))).toHaveLength(2);
    expect(state.clips[0]!.status).toBe('succeeded');
  }, 15_000);

  it('a request that keeps timing out maps to TIMEOUT', async () => {
    const state = createState();
    const seeded = seed(state, { template: 'vo-cuong' });
    fetchHandler = (call) => (call.url.includes('/text-to-speech/') ? Promise.reject(Object.assign(new Error('t'), { name: 'TimeoutError' })) : defaultFetch(call));
    await acceptAndRun(state, makeApp(state), makeWorker(state), seeded, [{ text: 'Một câu' }]);
    expect(state.clips[0]).toMatchObject({ status: 'failed', error: { code: 'TIMEOUT' } });
  });

  it('a storage failure fails the clip as INTERNAL (no cost)', async () => {
    const state = createState();
    const seeded = seed(state, { template: 'vo-cuong' });
    const app = makeApp(state);
    const res = await postVoice(app, { projectId: seeded.project._id, runId: seeded.run._id, segments: [{ text: 'Một câu' }] });
    expect(res.statusCode).toBe(202);
    state.storage.putObject = async () => {
      throw new Error('minio down');
    };
    await makeWorker(state).processJob(queuedJobs.at(-1));
    expect(state.clips[0]).toMatchObject({ status: 'failed', costUsd: 0, error: { code: 'INTERNAL' } });
  });

  it('the run is no longer running when the job starts: clip failed, ElevenLabs is not called (no money spent)', async () => {
    const state = createState();
    const seeded = seed(state, { template: 'vo-cuong' });
    const app = makeApp(state);
    await postVoice(app, { projectId: seeded.project._id, runId: seeded.run._id, segments: [{ text: 'Một câu' }] });
    seeded.run.status = 'failed';
    const out = await makeWorker(state).processJob(queuedJobs.at(-1));
    expect(out.status).toBe('failed');
    expect(fetchCalls).toHaveLength(0);
    expect(state.clips[0]).toMatchObject({ status: 'failed', error: { code: 'RUN_NOT_ACTIVE' } });
  });

  it('a duplicate delivery (clip already settled) is skipped without a second request', async () => {
    const state = createState();
    const seeded = seed(state, { template: 'vo-cuong' });
    const worker = makeWorker(state);
    await acceptAndRun(state, makeApp(state), worker, seeded, [{ text: 'Một câu' }]);
    const before = fetchCalls.length;
    const again = await worker.processJob(queuedJobs.at(-1));
    expect(again).toMatchObject({ status: 'skipped' });
    expect(fetchCalls).toHaveLength(before);
    expect(await worker.processJob({ ...queuedJobs.at(-1)!, audioId: newId() })).toMatchObject({ status: 'skipped', reason: 'unknown clip' });
  });

  it('a result that arrives after the clip was timed out is dropped (clip stays failed) and traced as voice_late', async () => {
    const state = createState();
    const seeded = seed(state, { template: 'vo-cuong', debug: true });
    const app = makeApp(state);
    await postVoice(app, { projectId: seeded.project._id, runId: seeded.run._id, segments: [{ text: 'Một câu' }] });
    const settled = vi.fn(async () => undefined);
    fetchHandler = (call) => {
      if (call.url.includes('/text-to-speech/')) {
        // the join/watchdog gives up on the clip while ElevenLabs is still answering
        Object.assign(state.clips[0]!, { status: 'failed', error: { code: 'TIMEOUT', message: 'x' } });
      }
      return defaultFetch(call);
    };
    const out = await makeWorker(state, {}, { onClipSettled: settled }).processJob(queuedJobs.at(-1));
    expect(out).toMatchObject({ status: 'skipped' });
    expect(state.clips[0]!.status).toBe('failed');
    expect(settled).not.toHaveBeenCalled();
    expect(stepOf(state, 'voice_late')).toMatchObject({ costUsd: expect.any(Number) });
  });

  it('without a key the worker fails the clip as "chưa cấu hình" (no network)', async () => {
    const state = createState();
    const seeded = seed(state, { template: 'vo-cuong' });
    await postVoice(makeApp(state), { projectId: seeded.project._id, runId: seeded.run._id, segments: [{ text: 'Một câu' }] });
    await makeWorker(state, { ELEVENLABS_API_KEY: undefined }).processJob(queuedJobs.at(-1));
    expect(state.clips[0]).toMatchObject({ status: 'failed', error: { code: 'PROVIDER_ERROR' } });
    expect(fetchCalls).toHaveLength(0);
  });

  it('aborts the provider call at the clip deadline (counted from the enqueue)', async () => {
    const state = createState();
    const seeded = seed(state, { template: 'vo-cuong' });
    await postVoice(makeApp(state), { projectId: seeded.project._id, runId: seeded.run._id, segments: [{ text: 'Một câu' }] });
    let aborted = false;
    vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit) => {
      const call = { url: String(input), init: init ?? {} };
      fetchCalls.push(call);
      if (call.url.includes('/text-to-speech/')) {
        await new Promise<void>((resolve) => {
          init?.signal?.addEventListener('abort', () => {
            aborted = true;
            resolve();
          });
        });
        throw Object.assign(new Error('aborted'), { name: 'TimeoutError' });
      }
      return defaultFetch(call);
    });
    // 179.5 s have passed since the clip was queued: ~1 s (the minimum) is left
    const t0 = Date.now();
    await makeWorker(state, { VOICE_GENERATE_TIMEOUT_MS: 180_000 }, { now: () => t0 + 179_500 + (Date.now() - t0) }).processJob(queuedJobs.at(-1));
    expect(aborted).toBe(true);
    expect(state.clips[0]).toMatchObject({ status: 'failed', error: { code: 'TIMEOUT' } });
  }, 15_000);
});

// --- GET /api/admin/voices ------------------------------------------------------------

describe('GET /api/admin/voices', () => {
  const VOICES = {
    voices: [
      { voice_id: 'v1', name: 'Linh', labels: { gender: 'female' }, preview_url: 'https://cdn.example/linh.mp3' },
      { voice_id: 'v2', name: 'Nam', labels: {}, preview_url: null },
      CUONG_DETAIL,
    ],
  };
  const voicesFetch = (call: FetchCall): Response => (call.url.endsWith('/v1/voices') ? new Response(JSON.stringify(VOICES), { status: 200 }) : defaultFetch(call));

  it('lists voices with their Vietnamese models + a suggestion, the models that speak Vietnamese, and caches', async () => {
    const state = createState();
    fetchHandler = voicesFetch;
    const app = makeApp(state);
    const first = await app.inject({ method: 'GET', url: '/api/admin/voices' });
    expect(first.statusCode).toBe(200);
    const body = first.json() as {
      voices: { voiceId: string; verifiedModels?: string[]; suggestedModelId: string }[];
      models: { modelId: string; costMultiplier: number }[];
      defaultModelId: string;
    };
    expect(body.voices[0]).toEqual({ voiceId: 'v1', name: 'Linh', labels: { gender: 'female' }, previewUrl: 'https://cdn.example/linh.mp3', suggestedModelId: 'eleven_v4' });
    expect(body.voices[1]).toEqual({ voiceId: 'v2', name: 'Nam', previewUrl: null, suggestedModelId: 'eleven_v4' });
    // eval/exp/hq/post_trained variants are not public models: only eleven_v4 and eleven_v4_turbo remain
    expect(body.voices[2]).toMatchObject({ voiceId: 'oDwTDN34TJi6YiaJ8uzb', verifiedModels: ['eleven_v4', 'eleven_v4_turbo'], suggestedModelId: 'eleven_v4' });
    // only models that support Vietnamese (eleven_multilingual_v2 is NOT offered)
    expect(body.models.map((m) => m.modelId)).toEqual(['eleven_v4', 'eleven_v4_turbo', 'eleven_v3', 'eleven_flash_v2_5']);
    expect(body.models.find((m) => m.modelId === 'eleven_v4_turbo')!.costMultiplier).toBe(0.5);
    expect(body.defaultModelId).toBe('eleven_v4');

    const second = await app.inject({ method: 'GET', url: '/api/admin/voices' });
    expect(second.json()).toEqual(first.json());
    expect(fetchCalls.filter((c) => c.url.endsWith('/v1/voices'))).toHaveLength(1);
  });

  it('without a key: PROVIDER_ERROR with a Vietnamese message, no network', async () => {
    const app = makeApp(createState(), { ELEVENLABS_API_KEY: undefined });
    const res = await app.inject({ method: 'GET', url: '/api/admin/voices' });
    expect(res.statusCode).toBe(502);
    expect(res.json().error.code).toBe('PROVIDER_ERROR');
    expect(res.json().error.message).toMatch(/Chưa cấu hình giọng đọc/);
    expect(fetchCalls).toHaveLength(0);
  });

  it('an ElevenLabs failure is not cached', async () => {
    fetchHandler = () => new Response('{}', { status: 401 });
    const app = makeApp(createState());
    expect((await app.inject({ method: 'GET', url: '/api/admin/voices' })).statusCode).toBe(502);
    fetchHandler = voicesFetch;
    expect((await app.inject({ method: 'GET', url: '/api/admin/voices' })).statusCode).toBe(200);
  });
});

// --- GET /api/admin/voices/:voiceId ---------------------------------------------------

describe('GET /api/admin/voices/:voiceId', () => {
  it('returns the model to auto-fill and the voice saved settings', async () => {
    const app = makeApp(createState());
    const res = await app.inject({ method: 'GET', url: '/api/admin/voices/oDwTDN34TJi6YiaJ8uzb' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      voiceId: 'oDwTDN34TJi6YiaJ8uzb',
      name: 'Cuong - Southern Vietnamese Cinematic',
      verifiedModels: ['eleven_v4', 'eleven_v4_turbo'],
      suggestedModelId: 'eleven_v4',
      source: 'voice_verified',
      settings: { stability: 0.5, similarityBoost: 0.75, style: 0, speed: 1, useSpeakerBoost: true },
    });
  });

  it('an unknown voice resolves to the default model (never an error); a bad id is 400; no key is 502', async () => {
    const app = makeApp(createState());
    const unknown = await app.inject({ method: 'GET', url: '/api/admin/voices/not_a_voice' });
    expect(unknown.statusCode).toBe(200);
    expect(unknown.json()).toMatchObject({ suggestedModelId: 'eleven_v4', source: 'default', verifiedModels: [] });
    expect((await app.inject({ method: 'GET', url: '/api/admin/voices/bad%20id' })).statusCode).toBe(400);
    const noKey = makeApp(createState(), { ELEVENLABS_API_KEY: undefined });
    expect((await noKey.inject({ method: 'GET', url: '/api/admin/voices/abc' })).statusCode).toBe(502);
  });
});

// --- POST /api/admin/voices/preview ---------------------------------------------------

describe('POST /api/admin/voices/preview ("Nghe thử đúng cấu hình")', () => {
  const preview = (app: FastifyInstance, payload: unknown) =>
    app.inject({ method: 'POST', url: '/api/admin/voices/preview', payload: payload as Record<string, unknown> });

  it('uses the real synthesis path: resolved model, language_code, only overridden settings; returns the mp3 + the model', async () => {
    const app = makeApp(createState());
    const res = await preview(app, { voice: { provider: 'elevenlabs', voiceId: 'oDwTDN34TJi6YiaJ8uzb', stability: 0.3 }, text: 'Xin chào các mẹ' });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toBe('audio/mpeg');
    expect(res.headers['x-voice-model']).toBe('eleven_v4');
    expect(parseMp3(res.rawPayload)).not.toBeNull();
    const tts = fetchCalls.filter((c) => c.url.includes('/text-to-speech/'));
    expect(tts).toHaveLength(1);
    expect(JSON.parse(String(tts[0]!.init.body))).toEqual({
      text: 'Xin chào các mẹ',
      model_id: 'eleven_v4',
      language_code: 'vi',
      voice_settings: { stability: 0.3 },
    });
  });

  it('with no overrides it sends no voice_settings; with a typed modelId it uses it; the default text is used without text', async () => {
    const app = makeApp(createState());
    await preview(app, { voice: { provider: 'elevenlabs', voiceId: 'oDwTDN34TJi6YiaJ8uzb' } });
    const first = JSON.parse(String(fetchCalls.find((c) => c.url.includes('/text-to-speech/'))!.init.body)) as Record<string, unknown>;
    expect(first).not.toHaveProperty('voice_settings');
    expect(String(first.text).length).toBeGreaterThan(0);
    expect(String(first.text).length).toBeLessThanOrEqual(120);
    fetchCalls.length = 0;
    const res = await preview(app, { voice: { provider: 'elevenlabs', voiceId: 'oDwTDN34TJi6YiaJ8uzb', modelId: 'eleven_v4_turbo' }, text: 'Một' });
    expect(res.headers['x-voice-model']).toBe('eleven_v4_turbo');
    expect(JSON.parse(String(fetchCalls.find((c) => c.url.includes('/text-to-speech/'))!.init.body))).toMatchObject({ model_id: 'eleven_v4_turbo' });
  });

  it('refuses text over 120 characters, a placeholder voice and a missing key — without calling ElevenLabs', async () => {
    const app = makeApp(createState());
    expect((await preview(app, { voice: { provider: 'elevenlabs', voiceId: 'abc' }, text: 'x'.repeat(121) })).statusCode).toBe(400);
    expect((await preview(app, { voice: { provider: 'elevenlabs', voiceId: 'CHON_GIONG_O_ADMIN' } })).statusCode).toBe(422);
    expect((await preview(app, {})).statusCode).toBe(400);
    const noKey = makeApp(createState(), { ELEVENLABS_API_KEY: undefined });
    expect((await preview(noKey, { voice: { provider: 'elevenlabs', voiceId: 'abc' } })).statusCode).toBe(502);
    expect(fetchCalls).toHaveLength(0);
  });

  it('is rate limited (429 + Retry-After) and the refused call costs nothing', async () => {
    const app = makeApp(createState());
    for (let i = 0; i < 6; i += 1) {
      expect((await preview(app, { voice: { provider: 'elevenlabs', voiceId: 'oDwTDN34TJi6YiaJ8uzb' } })).statusCode).toBe(200);
    }
    const before = fetchCalls.filter((c) => c.url.includes('/text-to-speech/')).length;
    const limited = await preview(app, { voice: { provider: 'elevenlabs', voiceId: 'oDwTDN34TJi6YiaJ8uzb' } });
    expect(limited.statusCode).toBe(429);
    expect(limited.json().error.code).toBe('RATE_LIMITED');
    expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0);
    expect(fetchCalls.filter((c) => c.url.includes('/text-to-speech/')).length).toBe(before);
  });

  it('an ElevenLabs failure is a Vietnamese PROVIDER_ERROR and never leaks the key', async () => {
    fetchHandler = (call) => (call.url.includes('/text-to-speech/') ? new Response(`{"detail":"bad ${XI_KEY}"}`, { status: 401 }) : defaultFetch(call));
    const res = await preview(makeApp(createState()), { voice: { provider: 'elevenlabs', voiceId: 'oDwTDN34TJi6YiaJ8uzb' } });
    expect(res.statusCode).toBe(502);
    expect(res.body).not.toContain(XI_KEY);
  });
});

// --- GET /api/admin/debug/runs/:runId/voice -------------------------------------------

describe('GET /api/admin/debug/runs/:runId/voice', () => {
  async function withClip(state: State, debug = true) {
    const seeded = seed(state, { debug, template: 'vo-cuong' });
    const app = makeApp(state);
    const { audioId } = await acceptAndRun(state, app, makeWorker(state), seeded);
    return { ...seeded, app, audioId };
  }

  it('streams the mp3 of a debug run and supports Range', async () => {
    const state = createState();
    const { app, run, project, audioId } = await withClip(state);
    const data = state.objects.get(`projects/${project._id}/voice/${audioId}.mp3`)!.data;

    const full = await app.inject({ method: 'GET', url: `/api/admin/debug/runs/${run._id}/voice` });
    expect(full.statusCode).toBe(200);
    expect(full.headers['content-type']).toBe('audio/mpeg');
    expect(full.headers['accept-ranges']).toBe('bytes');
    expect(Number(full.headers['content-length'])).toBe(data.length);
    expect(Buffer.compare(full.rawPayload, data)).toBe(0);

    const part = await app.inject({
      method: 'GET',
      url: `/api/admin/debug/runs/${run._id}/voice`,
      headers: { range: 'bytes=0-99' },
    });
    expect(part.statusCode).toBe(206);
    expect(part.headers['content-range']).toBe(`bytes 0-99/${data.length}`);
    expect(part.rawPayload.length).toBe(100);
  });

  it('404 for a customer run, an unknown run, a run without a clip, a pending clip and a failed clip', async () => {
    const state = createState();
    const customer = await withClip(state, false);
    expect((await customer.app.inject({ method: 'GET', url: `/api/admin/debug/runs/${customer.run._id}/voice` })).statusCode).toBe(404);

    const app = makeApp(state);
    expect((await app.inject({ method: 'GET', url: `/api/admin/debug/runs/${newId()}/voice` })).statusCode).toBe(404);

    const bare = seed(state, { debug: true });
    expect((await app.inject({ method: 'GET', url: `/api/admin/debug/runs/${bare.run._id}/voice` })).statusCode).toBe(404);

    const waiting = seed(state, { debug: true, template: 'vo-cuong' });
    expect((await postVoice(app, { projectId: waiting.project._id, runId: waiting.run._id, segments: [{ text: 'x' }] })).statusCode).toBe(202);
    expect(state.clips.find((c) => c.runId === waiting.run._id)!.status).toBe('pending');
    expect((await app.inject({ method: 'GET', url: `/api/admin/debug/runs/${waiting.run._id}/voice` })).statusCode).toBe(404);

    const failing = seed(state, { debug: true, template: 'vo-cuong' });
    fetchHandler = (call) => (call.url.includes('/text-to-speech/') ? new Response('{}', { status: 500 }) : defaultFetch(call));
    await acceptAndRun(state, app, makeWorker(state), failing, [{ text: 'x' }]);
    expect(state.clips.find((c) => c.runId === failing.run._id)!.status).toBe('failed');
    expect((await app.inject({ method: 'GET', url: `/api/admin/debug/runs/${failing.run._id}/voice` })).statusCode).toBe(404);
  });
});
