// Internal API tests (T-014): real Fastify server + real workspace loader on a temp
// work_space, in-memory repositories, fake Redis publisher. No Mongo/Redis/MinIO needed.
// Covers contract 06: token guard, context DTO, queued → running once (409 twice), and an
// idempotent finish (repeat call writes/emits nothing).
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  AppError,
  ProjectContextDtoSchema,
  ProjectSchema,
  type Project,
  type Run,
  type RunEventType,
} from '@ugc/core';
import { newId } from '@ugc/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createServer, type ApiContext } from '../../server.js';
import { createWorkspace } from '../../workspace/index.js';

// --- fixtures -------------------------------------------------------------------------

function templateJson(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    slug: 'counter-promo',
    name: 'Video giới thiệu tại quầy',
    description: 'Nhân viên giới thiệu sản phẩm tại quầy.',
    enabled: true,
    order: 1,
    inputSchema: {
      textFields: [{ key: 'storeName', label: 'Tên cửa hàng', required: true, maxLength: 60 }],
      imageSlots: [
        { key: 'product', label: 'Ảnh sản phẩm', min: 1, max: 3 },
        { key: 'character', label: 'Ảnh nhân viên', min: 1, max: 2 },
      ],
    },
    video: { provider: 'gemini', model: 'gemini-omni-1.1-flash', params: { durationSec: 8 } },
    agent: { model: 'template-model' },
    rules: ['abbott-content.md'],
    ...overrides,
  };
}

let workSpaceRoot: string;

beforeAll(async () => {
  workSpaceRoot = await mkdtemp(join(tmpdir(), 'ugc-api-internal-'));
  const templates = join(workSpaceRoot, 'templates');
  await mkdir(join(templates, 'counter-promo'), { recursive: true });
  await mkdir(join(workSpaceRoot, 'config'), { recursive: true });
  await mkdir(join(workSpaceRoot, 'rules'), { recursive: true });
  await writeFile(join(templates, 'counter-promo', 'template.json'), JSON.stringify(templateJson()));
  await writeFile(join(templates, 'counter-promo', 'instructions.md'), '# Hướng dẫn\nViết prompt.');
  await writeFile(join(workSpaceRoot, 'rules', 'abbott-content.md'), 'Không hiện chữ trên video.');
  await writeFile(
    join(workSpaceRoot, 'config', 'agent.json'),
    JSON.stringify({ defaultModel: 'config-model', maxTurns: 20, extraSystemPrompt: '' }),
  );
});

afterAll(async () => {
  await rm(workSpaceRoot, { recursive: true, force: true });
});

// --- fake repositories / redis --------------------------------------------------------

type FakeState = {
  projects: Project[];
  runs: Run[];
  messages: { _id: string; projectId: string; role: string; text: string; runId: string | null; createdAt: Date }[];
  events: { projectId: string; runId: string | null; seq: number; type: RunEventType; payload: unknown }[];
  publishes: { channel: string; payload: Record<string, unknown> }[];
  repos: Record<string, unknown>;
};

function createFakeState(): FakeState {
  const state: FakeState = {
    projects: [],
    runs: [],
    messages: [],
    events: [],
    publishes: [],
    repos: {},
  };

  const projects = {
    async get(id: string) {
      return state.projects.find((p) => p._id === id) ?? null;
    },
    async getOrThrow(id: string) {
      const project = await projects.get(id);
      if (!project) throw new AppError('NOT_FOUND');
      return project;
    },
    async setStatus(id: string, status: Project['status'], o: { expectedStatus?: string | string[] } = {}) {
      const project = state.projects.find((p) => p._id === id);
      if (!project) return false;
      if (o.expectedStatus !== undefined) {
        const expected = Array.isArray(o.expectedStatus) ? o.expectedStatus : [o.expectedStatus];
        if (!expected.includes(project.status)) return false;
      }
      project.status = status;
      project.updatedAt = new Date();
      if (status === 'completed' || status === 'failed') project.completedAt = new Date();
      return true;
    },
  };

  const runs = {
    async get(id: string) {
      return state.runs.find((r) => r._id === id) ?? null;
    },
    async start(id: string, agentModel: string) {
      const run = state.runs.find((r) => r._id === id);
      if (!run || run.status !== 'queued') throw new AppError(run ? 'RUN_NOT_ACTIVE' : 'NOT_FOUND');
      run.status = 'running';
      run.agentModel = agentModel;
      run.startedAt = new Date();
      return run;
    },
    async finish(id: string, result: { status: 'completed' | 'failed'; error?: Run['error'] }) {
      const run = state.runs.find((r) => r._id === id);
      if (!run || !['queued', 'running'].includes(run.status)) return null;
      run.status = result.status;
      run.error = result.status === 'failed' ? (result.error ?? null) : null;
      run.finishedAt = new Date();
      return run;
    },
    async markAgentFinished(id: string) {
      const run = state.runs.find((r) => r._id === id);
      if (!run || run.status !== 'running' || run.agentFinishedAt) return null;
      run.agentFinishedAt = new Date();
      return run;
    },
  };

  const messages = {
    async insert(input: { projectId: string; role: string; text: string; runId?: string | null }) {
      const doc = {
        _id: newId(),
        projectId: input.projectId,
        role: input.role,
        text: input.text,
        runId: input.runId ?? null,
        createdAt: new Date(),
      };
      state.messages.push(doc);
      return doc;
    },
  };

  const events = {
    async insert(input: { projectId: string; runId: string | null; type: RunEventType; payload: unknown }) {
      const seq = state.events.filter((e) => e.projectId === input.projectId).length + 1;
      const doc = { ...input, seq, createdAt: new Date() };
      state.events.push({ ...doc, _id: newId() } as FakeState['events'][0]);
      return doc;
    },
  };

  state.repos = { projects, runs, messages, events };
  return state;
}

function seedProject(
  state: FakeState,
  overrides: Partial<Project> = {},
): { project: Project; run: Run } {
  const now = new Date();
  const runId = newId();
  const project = ProjectSchema.parse({
    _id: newId(),
    title: 'Video giới thiệu tại quầy – 17/12/2026',
    templateSlug: 'counter-promo',
    templateVersion: '2026-12-17T00:00:00.000Z',
    status: 'running',
    inputValues: { storeName: 'Shop sữa Mẹ Bông' },
    note: 'Làm nhanh giúp em',
    referenceImages: [
      {
        id: newId(),
        slot: 'product',
        mime: 'image/jpeg',
        size: 10,
        key: 'projects/p1/inputs/i1.jpg',
        createdAt: now,
      },
    ],
    creditAccountId: 'default',
    activeRunId: runId,
    createdAt: now,
    updatedAt: now,
    completedAt: null,
    ...overrides,
  });
  const run: Run = {
    _id: runId,
    projectId: project._id,
    trigger: 'create',
    status: 'queued',
    agentModel: null,
    error: null,
    createdAt: now,
    startedAt: null,
    finishedAt: null,
  };
  state.projects.push(project);
  state.runs.push(run);
  return { project, run };
}

// --- app harness ----------------------------------------------------------------------

const openApps: FastifyInstance[] = [];
const TOKEN = 'test-token';

function makeApp(state: FakeState, extra: Record<string, unknown> = {}): FastifyInstance {
  const ctx = {
    config: { WEB_ORIGIN: 'http://localhost:3000', SERVICE_TOKEN: TOKEN, AUTH_REQUIRED: false },
    logger: {
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
      debug: vi.fn(),
      fatal: vi.fn(),
      child: vi.fn(),
    },
    db: { command: vi.fn().mockResolvedValue({ ok: 1 }) },
    redis: {
      ping: vi.fn().mockResolvedValue('PONG'),
      publish: vi.fn(async (channel: string, payload: string) => {
        state.publishes.push({ channel, payload: JSON.parse(payload) as Record<string, unknown> });
        return 1;
      }),
    },
    repos: state.repos,
    storage: {},
    workspace: createWorkspace(workSpaceRoot),
    queues: { agentRun: { add: vi.fn() }, mediaVideo: { forModel: () => ({ add: vi.fn() }) } },
    ...extra,
  } as unknown as ApiContext;
  const app = createServer(ctx);
  openApps.push(app);
  return app;
}

afterEach(async () => {
  await Promise.all(openApps.splice(0).map((app) => app.close()));
});

const auth = { 'x-service-token': TOKEN };

// --- tests ----------------------------------------------------------------------------

describe('service token guard', () => {
  it('401 without a token or with the wrong one, on every internal endpoint', async () => {
    const state = createFakeState();
    const { project, run } = seedProject(state);
    const app = makeApp(state);

    const calls: { method: 'GET' | 'POST'; url: string; payload?: Record<string, unknown> }[] = [
      { method: 'GET', url: `/internal/projects/${project._id}/context` },
      { method: 'POST', url: `/internal/runs/${run._id}/start`, payload: { agentModel: 'm' } },
      { method: 'POST', url: `/internal/runs/${run._id}/finish`, payload: { status: 'completed' } },
      { method: 'POST', url: `/internal/runs/${run._id}/handoff`, payload: {} },
      {
        method: 'POST',
        url: '/internal/events',
        payload: {
          projectId: project._id,
          runId: run._id,
          type: 'status',
          payload: { step: 'prompt', state: 'running', message: 'x' },
        },
      },
    ];

    for (const call of calls) {
      const missing = await app.inject({ ...call });
      expect(missing.statusCode).toBe(401);
      expect(missing.json().error.code).toBe('UNAUTHORIZED');

      const wrong = await app.inject({ ...call, headers: { 'x-service-token': 'nope' } });
      expect(wrong.statusCode).toBe(401);
    }
    // Nothing ran: the run is still queued and no events were written.
    expect(state.runs[0]!.status).toBe('queued');
    expect(state.events).toHaveLength(0);
  });
});

describe('GET /internal/projects/:id/context', () => {
  it('returns the full template, instructions, rules, slot labels, resolved model and config', async () => {
    const state = createFakeState();
    const { project, run } = seedProject(state);
    const app = makeApp(state);

    const res = await app.inject({
      method: 'GET',
      url: `/internal/projects/${project._id}/context`,
      headers: auth,
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    // The response is exactly the contract DTO.
    expect(ProjectContextDtoSchema.safeParse(body).success).toBe(true);

    expect(body).toMatchObject({
      project: {
        id: project._id,
        status: 'running',
        inputValues: { storeName: 'Shop sữa Mẹ Bông' },
        note: 'Làm nhanh giúp em',
        templateVersion: '2026-12-17T00:00:00.000Z',
      },
      run: { id: run._id, status: 'queued' },
      instructions: '# Hướng dẫn\nViết prompt.',
      rules: [{ name: 'abbott-content.md', content: 'Không hiện chữ trên video.' }],
      referenceImages: [
        { id: project.referenceImages[0]!.id, slot: 'product', slotLabel: 'Ảnh sản phẩm', mime: 'image/jpeg' },
      ],
      // template.agent.model wins over config/agent.json defaultModel (contract 01).
      agentModel: 'template-model',
      agentConfig: { defaultModel: 'config-model', maxTurns: 20, extraSystemPrompt: '' },
    });
    // Full template (internal fields included), not the public DTO.
    expect(body.template).toMatchObject({
      slug: 'counter-promo',
      rules: ['abbott-content.md'],
      video: { provider: 'gemini', model: 'gemini-omni-1.1-flash' },
    });
  });

  it('falls back to the config default model and the raw slot key', async () => {
    const state = createFakeState();
    const now = new Date();
    const { project } = seedProject(state, {
      referenceImages: [
        { id: newId(), slot: 'removedSlot', mime: 'image/png', size: 3, key: 'k', createdAt: now },
      ],
    });
    // Remove the template's own model: config/agent.json defaultModel applies.
    await writeFile(
      join(workSpaceRoot, 'templates', 'counter-promo', 'template.json'),
      JSON.stringify(templateJson({ agent: { model: null } })),
    );
    const app = makeApp(state);

    const res = await app.inject({
      method: 'GET',
      url: `/internal/projects/${project._id}/context`,
      headers: auth,
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      agentModel: 'config-model',
      referenceImages: [{ slot: 'removedSlot', slotLabel: 'removedSlot' }],
    });

    // Restore the shared fixture for the remaining tests.
    await writeFile(
      join(workSpaceRoot, 'templates', 'counter-promo', 'template.json'),
      JSON.stringify(templateJson()),
    );
  });

  it('lists the template fixed images as fixed:<key> with role + the model limits (T-917)', async () => {
    const state = createFakeState();
    const { project } = seedProject(state);
    await writeFile(
      join(workSpaceRoot, 'templates', 'counter-promo', 'template.json'),
      JSON.stringify(
        templateJson({
          fixedReferences: [
            { key: 'sizeRef', file: 'ref-size.png', label: 'Cỡ hộp', role: 'size reference: the 4-pack in a real adult hand' },
            { key: 'look', file: 'look.webp', label: 'Phong cách', role: 'look reference' },
          ],
        }),
      ),
    );
    const app = makeApp(state);
    const res = await app.inject({
      method: 'GET',
      url: `/internal/projects/${project._id}/context`,
      headers: auth,
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(ProjectContextDtoSchema.safeParse(body).success).toBe(true);
    expect(body.fixedReferences).toEqual([
      { id: 'fixed:sizeRef', key: 'sizeRef', label: 'Cỡ hộp', role: 'size reference: the 4-pack in a real adult hand', mime: 'image/png' },
      { id: 'fixed:look', key: 'look', label: 'Phong cách', role: 'look reference', mime: 'image/webp' },
    ]);
    // Customer images keep their plain ids; Gemini documents no prompt limit → 20 000; max 6 images.
    expect(body.referenceImages[0].id).toBe(project.referenceImages[0]!.id);
    expect(body.videoLimits).toEqual({ maxPromptChars: 20000, maxRefImages: 6 });

    await writeFile(
      join(workSpaceRoot, 'templates', 'counter-promo', 'template.json'),
      JSON.stringify(templateJson()),
    );
  });

  it('a template without fixedReferences returns an empty list (backward compatible)', async () => {
    const state = createFakeState();
    const { project } = seedProject(state);
    const res = await makeApp(state).inject({
      method: 'GET',
      url: `/internal/projects/${project._id}/context`,
      headers: auth,
    });
    expect(res.json().fixedReferences).toEqual([]);
  });

  it('never hands the slot example image to the agent (T-936)', async () => {
    const state = createFakeState();
    const { project } = seedProject(state);
    const base = templateJson() as { inputSchema: { imageSlots: Record<string, unknown>[] } };
    base.inputSchema.imageSlots[0]!.example = 'example-product.jpg';
    const file = join(workSpaceRoot, 'templates', 'counter-promo', 'template.json');
    await writeFile(file, JSON.stringify(base));
    try {
      const res = await makeApp(state).inject({
        method: 'GET',
        url: `/internal/projects/${project._id}/context`,
        headers: auth,
      });
      expect(res.statusCode).toBe(200);
      expect(res.body).not.toContain('example-product');
      expect(res.json().template.inputSchema.imageSlots[0]).not.toHaveProperty('example');
    } finally {
      await writeFile(file, JSON.stringify(templateJson()));
    }
  });

  it('404 for an unknown project', async () => {
    const app = makeApp(createFakeState());
    const res = await app.inject({
      method: 'GET',
      url: `/internal/projects/${newId()}/context`,
      headers: auth,
    });
    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe('NOT_FOUND');
  });
});

describe('POST /internal/runs/:runId/start', () => {
  it('queued → running, stores the agent model and emits status agent/running', async () => {
    const state = createFakeState();
    const { project, run } = seedProject(state);
    const app = makeApp(state);

    const res = await app.inject({
      method: 'POST',
      url: `/internal/runs/${run._id}/start`,
      headers: auth,
      payload: { agentModel: 'chang-chanh' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true });

    expect(state.runs[0]).toMatchObject({ status: 'running', agentModel: 'chang-chanh' });
    expect(state.runs[0]!.startedAt).toBeInstanceOf(Date);

    expect(state.events).toHaveLength(1);
    expect(state.events[0]).toMatchObject({
      projectId: project._id,
      runId: run._id,
      type: 'status',
      payload: { step: 'agent', state: 'running', message: 'Đang đọc mẫu video và thông tin của bạn…' },
    });
    expect(state.publishes[0]!.channel).toBe(`project:${project._id}`);
  });

  it('409 RUN_NOT_ACTIVE on a second start, without a second event', async () => {
    const state = createFakeState();
    const { run } = seedProject(state);
    const app = makeApp(state);

    const body = { agentModel: 'chang-chanh' };
    const first = await app.inject({
      method: 'POST',
      url: `/internal/runs/${run._id}/start`,
      headers: auth,
      payload: body,
    });
    expect(first.statusCode).toBe(200);

    const second = await app.inject({
      method: 'POST',
      url: `/internal/runs/${run._id}/start`,
      headers: auth,
      payload: body,
    });
    expect(second.statusCode).toBe(409);
    expect(second.json().error.code).toBe('RUN_NOT_ACTIVE');
    expect(state.events).toHaveLength(1);
  });

  it('400 without agentModel, 404 for an unknown run', async () => {
    const state = createFakeState();
    const { run } = seedProject(state);
    const app = makeApp(state);

    const bad = await app.inject({
      method: 'POST',
      url: `/internal/runs/${run._id}/start`,
      headers: auth,
      payload: {},
    });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error.code).toBe('INVALID_PARAMS');

    const missing = await app.inject({
      method: 'POST',
      url: `/internal/runs/${newId()}/start`,
      headers: auth,
      payload: { agentModel: 'm' },
    });
    expect(missing.statusCode).toBe(404);
  });
});

describe('POST /internal/runs/:runId/finish', () => {
  it('completed: stores the assistant message, settles run + project, emits run.completed + run.locked', async () => {
    const state = createFakeState();
    const { project, run } = seedProject(state);
    state.runs[0]!.status = 'running';
    const app = makeApp(state);

    const res = await app.inject({
      method: 'POST',
      url: `/internal/runs/${run._id}/finish`,
      headers: auth,
      payload: { status: 'completed', assistantMessage: 'Video của bạn đã sẵn sàng.' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true });

    expect(state.runs[0]).toMatchObject({ status: 'completed', error: null });
    expect(state.runs[0]!.finishedAt).toBeInstanceOf(Date);
    expect(state.projects[0]).toMatchObject({ status: 'completed' });
    expect(state.projects[0]!.completedAt).toBeInstanceOf(Date);
    expect(state.messages).toHaveLength(1);
    expect(state.messages[0]).toMatchObject({
      projectId: project._id,
      role: 'assistant',
      text: 'Video của bạn đã sẵn sàng.',
      runId: run._id,
    });

    expect(state.events.map((e) => e.type)).toEqual(['run.completed', 'run.locked']);
    expect(state.events[0]!.payload).toEqual({ runId: run._id });
    expect(state.publishes.map((p) => p.payload.type)).toEqual(['run.completed', 'run.locked']);
  });

  it('failed: stores the error on the run and emits run.error + run.locked', async () => {
    const state = createFakeState();
    const { run } = seedProject(state);
    state.runs[0]!.status = 'running';
    const app = makeApp(state);

    const res = await app.inject({
      method: 'POST',
      url: `/internal/runs/${run._id}/finish`,
      headers: auth,
      payload: { status: 'failed', error: { code: 'PROVIDER_ERROR', message: 'Mô hình lỗi.' } },
    });
    expect(res.statusCode).toBe(200);

    expect(state.runs[0]).toMatchObject({
      status: 'failed',
      error: { code: 'PROVIDER_ERROR', message: 'Mô hình lỗi.' },
    });
    expect(state.projects[0]!.status).toBe('failed');
    expect(state.events.map((e) => e.type)).toEqual(['run.error', 'run.locked']);
    expect(state.events[0]!.payload).toEqual({
      runId: run._id,
      code: 'PROVIDER_ERROR',
      message: 'Mô hình lỗi.',
    });
  });

  it('is idempotent: a second finish answers 200 without writing or emitting again', async () => {
    const state = createFakeState();
    const { run } = seedProject(state);
    state.runs[0]!.status = 'running';
    const app = makeApp(state);

    const body = { status: 'completed', assistantMessage: 'Xong.' };
    const first = await app.inject({
      method: 'POST',
      url: `/internal/runs/${run._id}/finish`,
      headers: auth,
      payload: body,
    });
    expect(first.statusCode).toBe(200);

    const finishedAt = state.runs[0]!.finishedAt;
    const eventCount = state.events.length;
    const publishCount = state.publishes.length;
    const messageCount = state.messages.length;

    const second = await app.inject({
      method: 'POST',
      url: `/internal/runs/${run._id}/finish`,
      headers: auth,
      payload: body,
    });
    expect(second.statusCode).toBe(200);
    expect(second.json()).toEqual({ ok: true });

    // The winning call's state is untouched: no duplicate message, event or publish.
    expect(state.runs[0]!.finishedAt).toEqual(finishedAt);
    expect(state.events).toHaveLength(eventCount);
    expect(state.publishes).toHaveLength(publishCount);
    expect(state.messages).toHaveLength(messageCount);
  });

  it('is idempotent across different terminal bodies (failed after completed)', async () => {
    const state = createFakeState();
    const { run } = seedProject(state);
    state.runs[0]!.status = 'running';
    const app = makeApp(state);

    await app.inject({
      method: 'POST',
      url: `/internal/runs/${run._id}/finish`,
      headers: auth,
      payload: { status: 'completed' },
    });
    const late = await app.inject({
      method: 'POST',
      url: `/internal/runs/${run._id}/finish`,
      headers: auth,
      payload: { status: 'failed', error: { code: 'TIMEOUT', message: 'late watchdog' } },
    });
    expect(late.statusCode).toBe(200);
    // First writer wins; the run is not flipped back to failed.
    expect(state.runs[0]).toMatchObject({ status: 'completed', error: null });
    expect(state.projects[0]!.status).toBe('completed');
    expect(state.events).toHaveLength(2);
  });

  it('400 for an invalid body, 404 for an unknown run', async () => {
    const state = createFakeState();
    const { run } = seedProject(state);
    const app = makeApp(state);

    const bad = await app.inject({
      method: 'POST',
      url: `/internal/runs/${run._id}/finish`,
      headers: auth,
      payload: { status: 'running' },
    });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error.code).toBe('INVALID_PARAMS');
    expect(state.runs[0]!.status).toBe('queued');

    const missing = await app.inject({
      method: 'POST',
      url: `/internal/runs/${newId()}/finish`,
      headers: auth,
      payload: { status: 'completed' },
    });
    expect(missing.statusCode).toBe(404);
  });
});

describe('POST /internal/runs/:runId/handoff (T-920)', () => {
  const handoff = (app: FastifyInstance, runId: string, payload: unknown = {}) =>
    app.inject({ method: 'POST', url: `/internal/runs/${runId}/handoff`, headers: auth, payload: payload as object });

  it('stamps agentFinishedAt and leaves run + project running, with no message and no events', async () => {
    const state = createFakeState();
    const { run } = seedProject(state);
    state.runs[0]!.status = 'running';
    const app = makeApp(state);

    const res = await handoff(app, run._id, { generationId: newId() });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true });

    expect(state.runs[0]!.agentFinishedAt).toBeInstanceOf(Date);
    expect(state.runs[0]).toMatchObject({ status: 'running', finishedAt: null, error: null });
    expect(state.projects[0]!.status).toBe('running');
    expect(state.messages).toHaveLength(0);
    expect(state.events).toHaveLength(0); // no run.completed / run.locked
    expect(state.publishes).toHaveLength(0);
  });

  it('T-927: wakes the voice + video join once, only for the call that really stamped the hand-off', async () => {
    const state = createFakeState();
    const { run } = seedProject(state);
    state.runs[0]!.status = 'running';
    const compose = { onAgentHandedOff: vi.fn(async () => undefined) };
    const app = makeApp(state, { compose });

    await handoff(app, run._id);
    await handoff(app, run._id); // repeat: nothing stamped, nothing to wake
    expect(compose.onAgentHandedOff).toHaveBeenCalledTimes(1);
    expect(compose.onAgentHandedOff).toHaveBeenCalledWith(run._id);
  });

  it('T-927: a run already closed by the media worker does not wake the join', async () => {
    const state = createFakeState();
    const { run } = seedProject(state);
    state.runs[0]!.status = 'completed';
    const compose = { onAgentHandedOff: vi.fn(async () => undefined) };
    const app = makeApp(state, { compose });
    expect((await handoff(app, run._id)).statusCode).toBe(200);
    expect(compose.onAgentHandedOff).not.toHaveBeenCalled();
  });

  it('is idempotent: a repeat call keeps the first timestamp', async () => {
    const state = createFakeState();
    const { run } = seedProject(state);
    state.runs[0]!.status = 'running';
    const app = makeApp(state);

    await handoff(app, run._id);
    const first = state.runs[0]!.agentFinishedAt;
    const again = await handoff(app, run._id);
    expect(again.statusCode).toBe(200);
    expect(state.runs[0]!.agentFinishedAt).toBe(first);
  });

  it('race: the media worker closed the run first → handoff is a no-op and the closed run is untouched', async () => {
    const state = createFakeState();
    const { run } = seedProject(state);
    state.runs[0]!.status = 'running';
    const app = makeApp(state);

    // The worker's finalizer (same code the api uses) wins the transition...
    await app.inject({
      method: 'POST',
      url: `/internal/runs/${run._id}/finish`,
      headers: auth,
      payload: { status: 'completed', assistantMessage: 'Video của bạn đã sẵn sàng.' },
    });
    const events = state.events.length;
    // ...then the agent's handoff arrives late.
    const res = await handoff(app, run._id);
    expect(res.statusCode).toBe(200);
    expect(state.runs[0]).toMatchObject({ status: 'completed' });
    expect(state.runs[0]!.agentFinishedAt ?? null).toBeNull();
    expect(state.events).toHaveLength(events);
  });

  it('a handed-off run is still closed once by the next finish (and only once)', async () => {
    const state = createFakeState();
    const { run } = seedProject(state);
    state.runs[0]!.status = 'running';
    const app = makeApp(state);

    await handoff(app, run._id);
    for (let i = 0; i < 2; i += 1) {
      await app.inject({
        method: 'POST',
        url: `/internal/runs/${run._id}/finish`,
        headers: auth,
        payload: { status: 'completed', assistantMessage: 'Xong.' },
      });
    }
    expect(state.runs[0]).toMatchObject({ status: 'completed' });
    expect(state.events.map((e) => e.type)).toEqual(['run.completed', 'run.locked']);
    expect(state.messages).toHaveLength(1);
  });

  it('400 for a malformed generationId, 404 for an unknown run', async () => {
    const state = createFakeState();
    const { run } = seedProject(state);
    state.runs[0]!.status = 'running';
    const app = makeApp(state);

    expect((await handoff(app, run._id, { generationId: 'nope' })).statusCode).toBe(400);
    expect(state.runs[0]!.agentFinishedAt ?? null).toBeNull();
    expect((await handoff(app, newId())).statusCode).toBe(404);
  });
});

describe('per-customer script memory over HTTP (T-934)', () => {
  const meta = { template: 'A', chain: ['open_rush', 'sell_show'], claims: ['d3_k2'], lineIds: ['1a2b3c4d'], seed: 4 };

  /** Fake `generations` + `scriptUsages` repos on top of the base fake state. */
  function withMemory(state: FakeState, generationId: string, runId: string, projectId: string) {
    const usages: { userId: string; templateSlug: string; runId: string; meta: unknown; createdAt: Date }[] = [];
    Object.assign(state.repos, {
      generations: { getByRunId: async (id: string) => (id === runId ? { _id: generationId, runId, projectId, stub: false } : null) },
      scriptUsages: {
        record: async (i: { userId: string; templateSlug: string; runId: string; meta: unknown }) => {
          if (usages.some((u) => u.runId === i.runId)) return { created: false };
          usages.push({ ...i, createdAt: new Date() });
          return { created: true };
        },
        recent: async (userId: string, templateSlug: string, o: { limit: number; since: Date }) =>
          usages.filter((u) => u.userId === userId && u.templateSlug === templateSlug && u.createdAt >= o.since).slice(0, o.limit),
      },
    });
    return usages;
  }
  const memoryConfig = { WEB_ORIGIN: 'http://localhost:3000', SERVICE_TOKEN: TOKEN, AUTH_REQUIRED: false, SCRIPT_MEMORY_SIZE: 5, SCRIPT_MEMORY_TTL_DAYS: 7 };

  it('hand-off with scriptMeta remembers the owner\'s video; the next context returns it', async () => {
    const state = createFakeState();
    const { project, run } = seedProject(state, { userId: 'user-1' });
    state.runs[0]!.status = 'running';
    const generationId = newId();
    const usages = withMemory(state, generationId, run._id, project._id);
    const app = makeApp(state, { config: memoryConfig });

    const res = await app.inject({
      method: 'POST',
      url: `/internal/runs/${run._id}/handoff`,
      headers: auth,
      payload: { generationId, scriptMeta: meta },
    });
    expect(res.statusCode).toBe(200);
    expect(usages).toHaveLength(1);
    expect(usages[0]).toMatchObject({ userId: 'user-1', templateSlug: 'counter-promo', runId: run._id, meta });

    const ctx = await app.inject({ method: 'GET', url: `/internal/projects/${project._id}/context`, headers: auth });
    expect(ProjectContextDtoSchema.safeParse(ctx.json()).success).toBe(true);
    expect(ctx.json().recentScripts).toEqual([meta]);
  });

  it('SCRIPT_MEMORY_SIZE=0: nothing written, context has an empty list', async () => {
    const state = createFakeState();
    const { project, run } = seedProject(state, { userId: 'user-1' });
    state.runs[0]!.status = 'running';
    const generationId = newId();
    const usages = withMemory(state, generationId, run._id, project._id);
    const app = makeApp(state, { config: { ...memoryConfig, SCRIPT_MEMORY_SIZE: 0 } });
    await app.inject({ method: 'POST', url: `/internal/runs/${run._id}/handoff`, headers: auth, payload: { generationId, scriptMeta: meta } });
    expect(usages).toHaveLength(0);
    const ctx = await app.inject({ method: 'GET', url: `/internal/projects/${project._id}/context`, headers: auth });
    expect(ctx.json().recentScripts).toEqual([]);
  });

  it('a garbage scriptMeta never turns the hand-off into a 400', async () => {
    const state = createFakeState();
    const { project, run } = seedProject(state, { userId: 'user-1' });
    state.runs[0]!.status = 'running';
    const generationId = newId();
    const usages = withMemory(state, generationId, run._id, project._id);
    const app = makeApp(state, { config: memoryConfig });
    const res = await app.inject({
      method: 'POST',
      url: `/internal/runs/${run._id}/handoff`,
      headers: auth,
      payload: { generationId, scriptMeta: { chain: 'not-an-array' } },
    });
    expect(res.statusCode).toBe(200);
    expect(usages).toHaveLength(0);
    expect(state.runs[0]!.agentFinishedAt).toBeInstanceOf(Date);
  });

  it('a project without memory repos / without config behaves as before (recentScripts = [])', async () => {
    const state = createFakeState();
    const { project } = seedProject(state);
    const app = makeApp(state);
    const ctx = await app.inject({ method: 'GET', url: `/internal/projects/${project._id}/context`, headers: auth });
    expect(ctx.statusCode).toBe(200);
    expect(ctx.json().recentScripts).toEqual([]);
  });
});

describe('POST /internal/events', () => {
  it('204 and persists + publishes an allowed status event', async () => {
    const state = createFakeState();
    const { project, run } = seedProject(state);
    state.runs[0]!.status = 'running';
    const app = makeApp(state);

    const res = await app.inject({
      method: 'POST',
      url: '/internal/events',
      headers: auth,
      payload: {
        projectId: project._id,
        runId: run._id,
        type: 'status',
        payload: { step: 'prompt', state: 'running', message: 'Đang viết kịch bản hình ảnh cho video…' },
      },
    });
    expect(res.statusCode).toBe(204);
    expect(state.events).toHaveLength(1);
    expect(state.events[0]).toMatchObject({
      projectId: project._id,
      runId: run._id,
      type: 'status',
      payload: { step: 'prompt', state: 'running' },
    });
    expect(state.publishes[0]!.channel).toBe(`project:${project._id}`);
  });

  it('204 for assistant.message', async () => {
    const state = createFakeState();
    const { project, run } = seedProject(state);
    const app = makeApp(state);

    const res = await app.inject({
      method: 'POST',
      url: '/internal/events',
      headers: auth,
      payload: {
        projectId: project._id,
        runId: run._id,
        type: 'assistant.message',
        payload: { text: 'Đang tạo video.' },
      },
    });
    expect(res.statusCode).toBe(204);
    expect(state.events[0]).toMatchObject({ type: 'assistant.message', payload: { text: 'Đang tạo video.' } });
  });

  it('400 for an event type the agent may not send', async () => {
    const state = createFakeState();
    const { project, run } = seedProject(state);
    const app = makeApp(state);

    for (const type of ['run.completed', 'artifact.created', 'run.locked']) {
      const res = await app.inject({
        method: 'POST',
        url: '/internal/events',
        headers: auth,
        payload: { projectId: project._id, runId: run._id, type, payload: { runId: run._id } },
      });
      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe('INVALID_PARAMS');
    }
    expect(state.events).toHaveLength(0);
  });

  it('404 when the run does not belong to the project', async () => {
    const state = createFakeState();
    const { project, run } = seedProject(state);
    const other = seedProject(state);
    const app = makeApp(state);

    const res = await app.inject({
      method: 'POST',
      url: '/internal/events',
      headers: auth,
      payload: {
        projectId: project._id,
        runId: other.run._id,
        type: 'status',
        payload: { step: 'prompt', state: 'running', message: 'x' },
      },
    });
    expect(res.statusCode).toBe(404);
    expect(state.events).toHaveLength(0);
    void run;
  });
});
