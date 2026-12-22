// Voice routes + service (T-923): POST /internal/voice, GET /api/admin/voices,
// GET /api/admin/debug/runs/:runId/voice. Real Fastify server + real workspace loader + the real
// ElevenLabs adapter, but `fetch` is replaced by a fake: ElevenLabs is never contacted. In-memory repos.
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { AppError, ProjectSchema, type Project, type Run, type VoiceClip, voiceCostUsd } from '@ugc/core';
import { newId } from '@ugc/db';
import { parseMp3, silentMp3Frames } from '@ugc/providers';
import type { FastifyInstance } from 'fastify';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createServer, type ApiContext } from '../server.js';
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

beforeEach(() => {
  fetchCalls = [];
  fetchHandler = () => mp3Response();
  vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const call = { url: String(input), init: init ?? {} };
    fetchCalls.push(call);
    return fetchHandler(call);
  });
});

const openApps: FastifyInstance[] = [];

function makeApp(state: State, config: Record<string, unknown> = {}, extra: Record<string, unknown> = {}): FastifyInstance {
  const ctx = {
    config: {
      WEB_ORIGIN: 'http://localhost:3000',
      SERVICE_TOKEN: TOKEN,
      RATE_VIDEO_PER_MIN: 100,
      VIDEO_PRICING: {},
      ELEVENLABS_API_KEY: XI_KEY,
      ELEVENLABS_USD_PER_1K_CHARS: 0.22,
      ELEVENLABS_DEFAULT_MODEL: 'eleven_multilingual_v2',
      ELEVENLABS_MAX_RETRIES: 0,
      ...config,
    },
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn(), fatal: vi.fn(), child: vi.fn() },
    db: { command: vi.fn() },
    redis: { ping: vi.fn(), publish: vi.fn(async () => 1) },
    repos: state.repos,
    storage: state.storage,
    workspace: createWorkspace(workSpaceRoot),
    queues: { agentRun: { add: vi.fn() }, mediaVideo: { forModel: () => ({ add: vi.fn() }) } },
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

// --- POST /internal/voice -------------------------------------------------------------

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
  });

  it('synthesizes with the template voice, stores the mp3 + clip and returns the tool output with cost in USD', async () => {
    const state = createState();
    const { project, run } = seed(state, { debug: true });
    const app = makeApp(state);

    const res = await postVoice(app, { projectId: project._id, runId: run._id, segments: SEGMENTS });
    expect(res.statusCode).toBe(200);
    const body = res.json() as { audioId: string; durationSec: number; characters: number; costUsd: number };
    expect(body.characters).toBe(CHARS);
    expect(body.costUsd).toBe(voiceCostUsd(CHARS, 0.22));
    expect(body.costUsd).toBeCloseTo((CHARS * 0.22) / 1000, 6);
    // 2 TTS requests (a pause splits the lines) + exact-length silence between them.
    expect(fetchCalls).toHaveLength(2);
    expect(fetchCalls[0]!.url).toContain('/v1/text-to-speech/voice_real?');
    expect(JSON.parse(String(fetchCalls[0]!.init.body))).toMatchObject({
      model_id: 'eleven_turbo_v2_5',
      voice_settings: { stability: 0.5 },
    });
    expect((fetchCalls[0]!.init.headers as Record<string, string>)['xi-api-key']).toBe(XI_KEY);

    const key = `projects/${project._id}/voice/${body.audioId}.mp3`;
    const stored = state.objects.get(key)!;
    expect(stored.mime).toBe('audio/mpeg');
    expect(parseMp3(stored.data)!.durationSec).toBeCloseTo(body.durationSec, 2);
    expect(state.clips).toHaveLength(1);
    expect(state.clips[0]).toMatchObject({
      _id: body.audioId,
      projectId: project._id,
      runId: run._id,
      key,
      status: 'succeeded',
      voiceId: 'voice_real',
      modelId: 'eleven_turbo_v2_5',
      characters: CHARS,
      costUsd: body.costUsd,
      stub: false,
    });
    // Debug timeline (debug project only).
    expect(state.debugSteps.map((s) => s.name)).toEqual(['voice_started', 'voice_generated']);
  });

  it('records the default model when the template has none, and writes no debug step for a customer project', async () => {
    const state = createState();
    const { project, run } = seed(state, { template: 'vo-default-model' });
    const res = await postVoice(makeApp(state, { ELEVENLABS_DEFAULT_MODEL: 'eleven_flash_v2_5' }), {
      projectId: project._id,
      runId: run._id,
      segments: [{ text: 'Một câu' }],
    });
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(String(fetchCalls[0]!.init.body)).model_id).toBe('eleven_flash_v2_5');
    expect(state.clips[0]!.modelId).toBe('eleven_flash_v2_5');
    expect(state.debugSteps).toHaveLength(0);
  });

  it('stub mode (debug + stub): no network, real characters, costUsd 0, valid mp3', async () => {
    const state = createState();
    const { project, run } = seed(state, { debug: true, stub: true });
    const res = await postVoice(makeApp(state), { projectId: project._id, runId: run._id, segments: SEGMENTS });
    expect(res.statusCode).toBe(200);
    const body = res.json() as { audioId: string; durationSec: number; characters: number; costUsd: number };
    expect(fetchCalls).toHaveLength(0);
    expect(body).toMatchObject({ characters: CHARS, costUsd: 0 });
    expect(body.durationSec).toBeGreaterThan(0);
    expect(state.clips[0]).toMatchObject({ stub: true, costUsd: 0, status: 'succeeded' });
    expect(parseMp3(state.objects.get(state.clips[0]!.key!)!.data)).not.toBeNull();
  });

  it('stub mode works without an ElevenLabs key, but a customer project never gets the stub', async () => {
    const state = createState();
    const stubbed = seed(state, { debug: true, stub: true });
    const app = makeApp(state, { ELEVENLABS_API_KEY: undefined });
    expect((await postVoice(app, { projectId: stubbed.project._id, runId: stubbed.run._id, segments: SEGMENTS })).statusCode).toBe(200);
    // stub=true on a NON-debug project is ignored: it needs the (missing) key.
    const customer = seed(state, { debug: false, stub: true });
    const res = await postVoice(app, { projectId: customer.project._id, runId: customer.run._id, segments: SEGMENTS });
    expect(res.statusCode).toBe(502);
    expect(fetchCalls).toHaveLength(0);
  });

  it('allows ONE clip per run: a second call is GENERATION_EXISTS and costs nothing', async () => {
    const state = createState();
    const { project, run } = seed(state);
    const app = makeApp(state);
    const body = { projectId: project._id, runId: run._id, segments: [{ text: 'Một câu' }] };
    expect((await postVoice(app, body)).statusCode).toBe(200);
    const second = await postVoice(app, body);
    expect(second.statusCode).toBe(409);
    expect(second.json().error.code).toBe('GENERATION_EXISTS');
    expect(fetchCalls).toHaveLength(1);
    expect(state.clips).toHaveLength(1);
  });

  it('blocks a parallel second call while the first is still synthesizing', async () => {
    const state = createState();
    const { project, run } = seed(state);
    const app = makeApp(state);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    fetchHandler = async () => {
      await gate;
      return mp3Response();
    };
    const body = { projectId: project._id, runId: run._id, segments: [{ text: 'Một câu' }] };
    const first = postVoice(app, body);
    await vi.waitFor(() => expect(fetchCalls).toHaveLength(1));
    const second = await postVoice(app, body);
    expect(second.statusCode).toBe(409);
    expect(second.json().error.code).toBe('GENERATION_EXISTS');
    release();
    expect((await first).statusCode).toBe(200);
    expect(fetchCalls).toHaveLength(1);
    expect(state.clips).toHaveLength(1);
  });

  it('rejects bad input without calling ElevenLabs', async () => {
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
    expect(state.clips).toHaveLength(0); // invalid input never takes the run's slot
  });

  it('T-927: tells the voice + video join once the clip row exists — success and failure alike', async () => {
    const ok = createState();
    const seededOk = seed(ok);
    const compose = { onVoiceSettled: vi.fn(async () => { expect(ok.clips).toHaveLength(1); }) };
    const appOk = makeApp(ok, {}, { compose });
    expect((await postVoice(appOk, { projectId: seededOk.project._id, runId: seededOk.run._id, segments: SEGMENTS })).statusCode).toBe(200);
    expect(compose.onVoiceSettled).toHaveBeenCalledOnce();
    expect(compose.onVoiceSettled).toHaveBeenCalledWith(seededOk.run._id);

    const bad = createState();
    const seededBad = seed(bad);
    const composeBad = { onVoiceSettled: vi.fn(async () => { expect(bad.clips[0]).toMatchObject({ status: 'failed' }); }) };
    fetchHandler = () => new Response('boom', { status: 500 });
    const appBad = makeApp(bad, {}, { compose: composeBad });
    expect((await postVoice(appBad, { projectId: seededBad.project._id, runId: seededBad.run._id, segments: SEGMENTS })).statusCode).toBe(502);
    expect(composeBad.onVoiceSettled).toHaveBeenCalledOnce();
  });

  it('T-927: a request that never created a clip (invalid input) does not wake the join', async () => {
    const state = createState();
    const { project, run } = seed(state);
    const compose = { onVoiceSettled: vi.fn(async () => undefined) };
    const app = makeApp(state, {}, { compose });
    expect((await postVoice(app, { projectId: project._id, runId: run._id, segments: [] })).statusCode).toBe(400);
    expect(compose.onVoiceSettled).not.toHaveBeenCalled();
  });

  it('without ELEVENLABS_API_KEY: PROVIDER_ERROR "chưa cấu hình", failed clip kept for audit', async () => {
    const state = createState();
    const { project, run } = seed(state, { debug: true });
    const app = makeApp(state, { ELEVENLABS_API_KEY: undefined });
    const res = await postVoice(app, { projectId: project._id, runId: run._id, segments: SEGMENTS });
    expect(res.statusCode).toBe(502);
    expect(res.json().error.code).toBe('PROVIDER_ERROR');
    expect(res.json().error.message).toMatch(/Chưa cấu hình giọng đọc/);
    expect(fetchCalls).toHaveLength(0);
    expect(state.clips[0]).toMatchObject({ status: 'failed', key: null, costUsd: 0, characters: CHARS, error: { code: 'PROVIDER_ERROR' } });
    expect(state.debugSteps.map((s) => s.name)).toEqual(['voice_started', 'voice_failed']);
  });

  it('ElevenLabs failure: PROVIDER_ERROR, failed clip, key never leaks', async () => {
    const state = createState();
    const { project, run } = seed(state);
    fetchHandler = () =>
      new Response(JSON.stringify({ detail: { status: 'invalid_api_key', message: `bad ${XI_KEY}` } }), { status: 401 });
    const app = makeApp(state);
    const res = await postVoice(app, { projectId: project._id, runId: run._id, segments: [{ text: 'Một câu' }] });
    expect(res.statusCode).toBe(502);
    expect(res.json().error.code).toBe('PROVIDER_ERROR');
    expect(res.body).not.toContain(XI_KEY);
    expect(state.clips[0]).toMatchObject({ status: 'failed', key: null, costUsd: 0 });
    expect(JSON.stringify(state.clips[0])).not.toContain(XI_KEY);
    expect(state.objects.size).toBe(0);
    // the slot is taken even by a failed clip
    const again = await postVoice(app, { projectId: project._id, runId: run._id, segments: [{ text: 'Một câu' }] });
    expect(again.json().error.code).toBe('GENERATION_EXISTS');
  });

  it('retries transient failures (ELEVENLABS_MAX_RETRIES) and then succeeds', async () => {
    const state = createState();
    const { project, run } = seed(state);
    let n = 0;
    fetchHandler = () => (++n < 2 ? new Response('{"detail":"busy"}', { status: 503 }) : mp3Response());
    const app = makeApp(state, { ELEVENLABS_MAX_RETRIES: 1 });
    const res = await postVoice(app, { projectId: project._id, runId: run._id, segments: [{ text: 'Một câu' }] });
    expect(res.statusCode).toBe(200);
    expect(fetchCalls).toHaveLength(2);
  }, 15_000);

  it('a request that keeps timing out maps to TIMEOUT', async () => {
    const state = createState();
    const { project, run } = seed(state);
    fetchHandler = () => Promise.reject(Object.assign(new Error('t'), { name: 'TimeoutError' }));
    const res = await postVoice(makeApp(state), { projectId: project._id, runId: run._id, segments: [{ text: 'Một câu' }] });
    expect(res.statusCode).toBe(504);
    expect(res.json().error.code).toBe('TIMEOUT');
    expect(state.clips[0]!.status).toBe('failed');
  });

  it('a storage failure is INTERNAL and keeps a failed clip (no cost)', async () => {
    const state = createState();
    const { project, run } = seed(state);
    state.storage.putObject = async () => {
      throw new Error('minio down');
    };
    const res = await postVoice(makeApp(state), { projectId: project._id, runId: run._id, segments: [{ text: 'Một câu' }] });
    expect(res.statusCode).toBe(500);
    expect(res.json().error.code).toBe('INTERNAL');
    expect(state.clips[0]).toMatchObject({ status: 'failed', costUsd: 0 });
  });
});

// --- GET /api/admin/voices ------------------------------------------------------------

describe('GET /api/admin/voices', () => {
  const VOICES = {
    voices: [
      { voice_id: 'v1', name: 'Linh', labels: { gender: 'female' }, preview_url: 'https://cdn.example/linh.mp3' },
      { voice_id: 'v2', name: 'Nam', labels: {}, preview_url: null },
    ],
  };

  it('lists voices and caches them (one upstream call)', async () => {
    const state = createState();
    fetchHandler = () => new Response(JSON.stringify(VOICES), { status: 200 });
    const app = makeApp(state);
    const first = await app.inject({ method: 'GET', url: '/api/admin/voices' });
    expect(first.statusCode).toBe(200);
    expect(first.json()).toEqual({
      voices: [
        { voiceId: 'v1', name: 'Linh', labels: { gender: 'female' }, previewUrl: 'https://cdn.example/linh.mp3' },
        { voiceId: 'v2', name: 'Nam', previewUrl: null },
      ],
    });
    const second = await app.inject({ method: 'GET', url: '/api/admin/voices' });
    expect(second.json()).toEqual(first.json());
    expect(fetchCalls).toHaveLength(1);
    expect(fetchCalls[0]!.url).toBe('https://api.elevenlabs.io/v1/voices');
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
    fetchHandler = () => new Response(JSON.stringify(VOICES), { status: 200 });
    expect((await app.inject({ method: 'GET', url: '/api/admin/voices' })).statusCode).toBe(200);
  });
});

// --- GET /api/admin/debug/runs/:runId/voice -------------------------------------------

describe('GET /api/admin/debug/runs/:runId/voice', () => {
  async function withClip(state: State, debug = true) {
    const seeded = seed(state, { debug });
    const app = makeApp(state);
    const res = await postVoice(app, { projectId: seeded.project._id, runId: seeded.run._id, segments: SEGMENTS });
    expect(res.statusCode).toBe(200);
    return { ...seeded, app, audioId: (res.json() as { audioId: string }).audioId };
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

  it('404 for a customer run, an unknown run, a run without a clip and a failed clip', async () => {
    const state = createState();
    const customer = await withClip(state, false);
    expect((await customer.app.inject({ method: 'GET', url: `/api/admin/debug/runs/${customer.run._id}/voice` })).statusCode).toBe(404);

    const app = makeApp(state);
    expect((await app.inject({ method: 'GET', url: `/api/admin/debug/runs/${newId()}/voice` })).statusCode).toBe(404);

    const bare = seed(state, { debug: true });
    expect((await app.inject({ method: 'GET', url: `/api/admin/debug/runs/${bare.run._id}/voice` })).statusCode).toBe(404);

    const failing = seed(state, { debug: true });
    fetchHandler = () => new Response('{}', { status: 500 });
    await postVoice(app, { projectId: failing.project._id, runId: failing.run._id, segments: [{ text: 'x' }] });
    expect(state.clips.find((c) => c.runId === failing.run._id)!.status).toBe('failed');
    expect((await app.inject({ method: 'GET', url: `/api/admin/debug/runs/${failing.run._id}/voice` })).statusCode).toBe(404);
  });
});
