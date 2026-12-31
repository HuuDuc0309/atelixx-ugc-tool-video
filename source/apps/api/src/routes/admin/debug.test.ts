// Admin debug E2E (T-911): real Fastify server + real workspace loader on a temp work_space,
// in-memory repositories, a fake MinIO, a stub Redis publisher. No Mongo/Redis/MinIO/provider.
//
// The load-bearing rules:
//   * the debug route creates a `debug: true` project and submits it through the normal flow;
//   * a stub submit reserves no credit and queues `media.video` with stub=true;
//   * the public API can neither set stub nor see a debug project (GET/list/video/images);
//   * the timeline endpoint only answers for a debug run.
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import {
  AppError,
  DebugRunStatusDtoSchema,
  ListDebugEventsResSchema,
  ProjectSchema,
  type Generation,
  type Project,
  type Run,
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
    description: '',
    enabled: true,
    order: 1,
    inputSchema: {
      textFields: [{ key: 'storeName', label: 'Tên cửa hàng', required: true, maxLength: 60 }],
      imageSlots: [{ key: 'product', label: 'Ảnh sản phẩm', min: 1, max: 3 }],
    },
    video: { provider: 'gemini', model: 'gemini-omni-1.1-flash', params: { durationSec: 8 } },
    ...overrides,
  };
}

const SAMPLE_IMAGE = Buffer.from([0xff, 0xd8, 0xff, 1, 2, 3]);

let workSpaceRoot: string;

beforeAll(async () => {
  workSpaceRoot = await mkdtemp(join(tmpdir(), 'ugc-api-debug-'));
  const dir = join(workSpaceRoot, 'templates', 'counter-promo');
  await mkdir(dir, { recursive: true });
  await mkdir(join(workSpaceRoot, 'config'), { recursive: true });
  await writeFile(join(dir, 'template.json'), JSON.stringify(templateJson()));
  await writeFile(join(dir, 'instructions.md'), '# Hướng dẫn\n');
  // T-911: the debug screen reads sample images from the template folder.
  await writeFile(join(dir, 'product.jpg'), SAMPLE_IMAGE);
  await writeFile(
    join(workSpaceRoot, 'config', 'agent.json'),
    JSON.stringify({ defaultModel: 'config-model' }),
  );
});

afterAll(async () => {
  await rm(workSpaceRoot, { recursive: true, force: true });
});

// --- fake state -----------------------------------------------------------------------

type State = {
  projects: Project[];
  runs: Run[];
  generations: Generation[];
  debugEvents: {
    projectId: string;
    runId: string;
    kind: string;
    name: string | null;
    input?: string | null;
    output?: string | null;
    toolUseId?: string | null;
    isError?: boolean;
  }[];
  publishes: { channel: string; payload: Record<string, unknown> }[];
  /** T-927: voice clips + MinIO objects, so the debug routes can be checked for a voice-over run. */
  clips: { _id: string; runId: string; [key: string]: unknown }[];
  objects: Map<string, Buffer>;
  repos: Record<string, unknown>;
  storage: Record<string, unknown>;
  agentRunAdd: ReturnType<typeof vi.fn>;
  mediaVideoAdd: ReturnType<typeof vi.fn>;
  balance: number;
};

function createState(): State {
  const state: State = {
    projects: [],
    runs: [],
    generations: [],
    debugEvents: [],
    publishes: [],
    clips: [],
    objects: new Map(),
    repos: {},
    storage: {},
    agentRunAdd: vi.fn().mockResolvedValue(undefined),
    mediaVideoAdd: vi.fn().mockResolvedValue(undefined),
    balance: 100,
  };

  const projects = {
    async create(input: { title: string; templateSlug: string; templateVersion: string | null; debug?: boolean; stub?: boolean }) {
      const now = new Date();
      const doc = ProjectSchema.parse({
        _id: newId(),
        title: input.title,
        templateSlug: input.templateSlug,
        templateVersion: input.templateVersion,
        status: 'draft',
        inputValues: {},
        note: '',
        referenceImages: [],
        creditAccountId: 'default',
        activeRunId: null,
        debug: input.debug ?? false,
        stub: input.stub ?? false,
        createdAt: now,
        updatedAt: now,
        completedAt: null,
      });
      state.projects.push(doc);
      return doc;
    },
    async get(id: string) {
      return state.projects.find((p) => p._id === id) ?? null;
    },
    async getOrThrow(id: string) {
      const project = await projects.get(id);
      if (!project) throw new AppError('NOT_FOUND');
      return project;
    },
    async list({ limit = 20, cursor = null, debug }: { limit?: number; cursor?: Date | null; debug?: boolean }) {
      const filtered = state.projects
        .filter((p) => (debug === undefined ? true : debug === false ? p.debug !== true : p.debug === true))
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
        .filter((p) => (cursor ? p.createdAt < cursor : true));
      const items = filtered.slice(0, limit);
      return { items, nextCursor: filtered.length > limit ? items[items.length - 1]!.createdAt : null };
    },
    async setStatus(id: string, status: string, o?: { expectedStatus?: string }) {
      const project = state.projects.find((p) => p._id === id);
      if (!project) return false;
      if (o?.expectedStatus && project.status !== o.expectedStatus) return false;
      project.status = status as Project['status'];
      return true;
    },
  };

  const runs = {
    async create(input: { _id: string; projectId: string; trigger?: string }) {
      const run: Run = {
        _id: input._id,
        projectId: input.projectId,
        trigger: (input.trigger ?? 'create') as Run['trigger'],
        status: 'queued',
        agentModel: null,
        error: null,
        createdAt: new Date(),
        startedAt: null,
        finishedAt: null,
      };
      state.runs.push(run);
      return run;
    },
    async get(id: string) {
      return state.runs.find((r) => r._id === id) ?? null;
    },
    async latestForProject(projectId: string) {
      return state.runs.filter((r) => r.projectId === projectId).at(-1) ?? null;
    },
  };

  const messages = {
    async insert(input: { projectId: string; role: string; text: string; runId?: string | null }) {
      return { _id: newId(), ...input, runId: input.runId ?? null, createdAt: new Date() };
    },
  };

  const events = {
    async insert(input: { projectId: string; type: string; payload: unknown }) {
      return { _id: newId(), ...input, seq: 1, createdAt: new Date() };
    },
    async lastSeq() {
      return 0;
    },
  };

  const debugEvents = {
    async insert(input: State['debugEvents'][number]) {
      state.debugEvents.push(input);
      return { _id: newId(), ...input, seq: state.debugEvents.length, at: new Date(), createdAt: new Date() };
    },
    async listByRun(runId: string) {
      return state.debugEvents
        .filter((e) => e.runId === runId)
        .map((e, i) => ({
          _id: `d${i}`,
          ...e,
          seq: i + 1,
          input: e.input ?? null,
          output: e.output ?? null,
          toolUseId: e.toolUseId ?? null,
          isError: e.isError === true,
          at: new Date(),
          createdAt: new Date(),
        }));
    },
  };

  const generations = {
    async getByRunId(runId: string) {
      return state.generations.find((g) => g.runId === runId) ?? null;
    },
    async latestForProject(projectId: string) {
      return state.generations.filter((g) => g.projectId === projectId).at(-1) ?? null;
    },
  };

  const collections = {
    projects: {
      async updateOne(filter: { _id: string }, update: { $set: Record<string, unknown> }) {
        const project = state.projects.find((p) => p._id === filter._id);
        if (!project) return { matchedCount: 0, modifiedCount: 0 };
        Object.assign(project, update.$set);
        return { matchedCount: 1, modifiedCount: 1 };
      },
    },
  };

  const objects = state.objects;
  const storage = {
    async putObject(key: string, data: Buffer) {
      objects.set(key, data);
    },
    async getObject(key: string) {
      const data = objects.get(key);
      if (!data) throw new Error(`missing ${key}`);
      return Readable.from(data);
    },
    async statObject(key: string) {
      const data = objects.get(key);
      if (!data) throw new Error(`missing ${key}`);
      return { size: data.length };
    },
    async getRange(key: string, start: number, end: number) {
      const data = objects.get(key);
      if (!data) throw new Error(`missing ${key}`);
      return Readable.from(data.subarray(start, end + 1));
    },
  };

  state.repos = {
    collections,
    projects,
    runs,
    messages,
    events,
    debugEvents,
    generations,
    voiceClips: {
      async getByRunId(runId: string) {
        return state.clips.find((clip) => clip.runId === runId) ?? null;
      },
    },
    credit: {
      async getBalance() {
        return state.balance;
      },
      async reserve(cost: number) {
        state.balance -= cost;
        return { balance: state.balance };
      },
      async refund(amount: number) {
        state.balance += amount;
        return { balance: state.balance };
      },
    },
    async createGenerationWithReserve(input: {
      runId: string;
      estimatedCost: number;
      stub?: boolean;
      projectId: string;
      templateSlug: string;
      params: Generation['params'];
      masterPrompt: string;
      referenceImageIds: string[];
      provider: Generation['provider'];
      model: string;
    }) {
      if (input.estimatedCost > 0) state.balance -= input.estimatedCost;
      const generation: Generation = {
        _id: newId(),
        projectId: input.projectId,
        runId: input.runId,
        templateSlug: input.templateSlug,
        templateVersion: null,
        provider: input.provider,
        model: input.model,
        agentModel: null,
        masterPrompt: input.masterPrompt,
        referenceImageIds: input.referenceImageIds,
        params: input.params,
        status: 'queued',
        error: null,
        estimatedCost: input.estimatedCost,
        actualCost: null,
        output: null,
        providerJobId: null,
        stub: input.stub ?? false,
        createdAt: new Date(),
        startedAt: null,
        finishedAt: null,
      };
      state.generations.push(generation);
      return { generation, balance: state.balance };
    },
  };
  state.storage = storage;
  return state;
}

const openApps: FastifyInstance[] = [];
const TOKEN = 'test-token';

function makeApp(state: State): FastifyInstance {
  const ctx = {
    config: {
      WEB_ORIGIN: 'http://localhost:3000',
      // T-933: these tests exercise the routes, not the login (see auth/auth.test.ts).
      AUTH_REQUIRED: false,
      SERVICE_TOKEN: TOKEN,
      RATE_VIDEO_PER_MIN: 100,
      VIDEO_PRICING: { 'gemini:gemini-omni-1.1-flash': { perSec: 1 } },
    },
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn(), fatal: vi.fn(), child: vi.fn() },
    db: { command: vi.fn() },
    redis: {
      ping: vi.fn(),
      incr: vi.fn(async () => 1),
      expire: vi.fn(async () => 1),
      ttl: vi.fn(async () => 30),
      publish: vi.fn(async (channel: string, payload: string) => {
        state.publishes.push({ channel, payload: JSON.parse(payload) as Record<string, unknown> });
        return 1;
      }),
    },
    repos: state.repos,
    storage: state.storage,
    workspace: createWorkspace(workSpaceRoot),
    queues: { agentRun: { add: state.agentRunAdd }, mediaVideo: { forModel: () => ({ add: state.mediaVideoAdd }) } },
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

describe('POST /api/admin/debug/runs', () => {
  it('creates a debug project, copies the template sample image, submits with stub and queues the run', async () => {
    const state = createState();
    const app = makeApp(state);

    const res = await app.inject({
      method: 'POST',
      url: '/api/admin/debug/runs',
      payload: { templateSlug: 'counter-promo', inputValues: { storeName: 'Shop A' }, stub: true },
    });
    expect(res.statusCode).toBe(201);
    const body = res.json() as { projectId: string; runId: string };
    expect(body.runId).toBeTruthy();

    const project = state.projects.find((p) => p._id === body.projectId)!;
    expect(project).toMatchObject({ debug: true, stub: true, status: 'running' });
    // The sample image from the template folder is the run's reference image.
    expect(project.referenceImages).toHaveLength(1);
    expect(project.referenceImages[0]).toMatchObject({ slot: 'product', mime: 'image/jpeg' });
    // The debug marker keeps it out of any customer-facing copy of the note.
    expect(project.note).toContain('[debug-run]');

    expect(state.runs).toHaveLength(1);
    expect(state.agentRunAdd).toHaveBeenCalledWith(
      'agent.run',
      expect.objectContaining({ runId: body.runId, projectId: body.projectId }),
      expect.objectContaining({ jobId: body.runId }),
    );
    // A stub submit reserves nothing.
    expect(state.balance).toBe(100);
  });

  it('400 when a required slot has no sample image in the template folder', async () => {
    const state = createState();
    const app = makeApp(state);
    const dir = join(workSpaceRoot, 'templates', 'counter-promo');
    const backup = await (await import('node:fs/promises')).readFile(join(dir, 'product.jpg'));
    await rm(join(dir, 'product.jpg'));
    try {
      const res = await app.inject({
        method: 'POST',
        url: '/api/admin/debug/runs',
        payload: { templateSlug: 'counter-promo', inputValues: { storeName: 'Shop A' } },
      });
      expect(res.statusCode).toBe(400);
      expect(res.json().error.message).toContain('ảnh mẫu');
    } finally {
      await writeFile(join(dir, 'product.jpg'), backup);
    }
  });
});

// --- slot example images (T-936) --------------------------------------------------------

describe('a debug run never takes a slot example image as input', () => {
  const dir = () => join(workSpaceRoot, 'templates', 'counter-promo');
  const withExample = () =>
    templateJson({
      inputSchema: {
        textFields: [{ key: 'storeName', label: 'Tên cửa hàng', required: true, maxLength: 60 }],
        imageSlots: [{ key: 'product', label: 'Ảnh sản phẩm', min: 1, max: 3, example: 'example-product.png' }],
      },
    });
  const run = (state: State) =>
    makeApp(state).inject({
      method: 'POST',
      url: '/api/admin/debug/runs',
      payload: { templateSlug: 'counter-promo', inputValues: { storeName: 'Shop A' } },
    });

  beforeAll(async () => {
    await writeFile(join(dir(), 'template.json'), JSON.stringify(withExample()));
    await writeFile(join(dir(), 'example-product.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 1]));
  });
  afterAll(async () => {
    await writeFile(join(dir(), 'template.json'), JSON.stringify(templateJson()));
    await rm(join(dir(), 'example-product.png'), { force: true });
  });

  it('uses the sample image, not the example', async () => {
    const state = createState();
    const res = await run(state);
    expect(res.statusCode).toBe(201);
    expect(state.projects[0]!.referenceImages).toHaveLength(1);
    expect(state.projects[0]!.referenceImages[0]!.mime).toBe('image/jpeg'); // product.jpg
  });

  it('400 when the folder only has the example (no sample image)', async () => {
    await rm(join(dir(), 'product.jpg'));
    try {
      const state = createState();
      const res = await run(state);
      expect(res.statusCode).toBe(400);
      expect(state.projects).toEqual([]);
    } finally {
      await writeFile(join(dir(), 'product.jpg'), SAMPLE_IMAGE);
    }
  });
});

// --- multipart (T-913) ----------------------------------------------------------------

const BOUNDARY = '----ugc-debug-run-boundary';

function multipartBody(
  fields: Record<string, string>,
  files: { name: string; filename: string; type: string; data: Buffer }[] = [],
): Buffer {
  const parts: Buffer[] = [];
  for (const [name, value] of Object.entries(fields)) {
    parts.push(
      Buffer.from(`--${BOUNDARY}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`),
    );
  }
  for (const file of files) {
    parts.push(
      Buffer.from(
        `--${BOUNDARY}\r\nContent-Disposition: form-data; name="${file.name}"; filename="${file.filename}"\r\nContent-Type: ${file.type}\r\n\r\n`,
      ),
      file.data,
      Buffer.from('\r\n'),
    );
  }
  parts.push(Buffer.from(`--${BOUNDARY}--\r\n`));
  return Buffer.concat(parts);
}

const multipartHeaders = { 'content-type': `multipart/form-data; boundary=${BOUNDARY}` };
const UPLOADED_IMAGE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 9, 9, 9]);

describe('POST /api/admin/debug/runs (multipart, T-913)', () => {
  const fields = {
    templateSlug: 'counter-promo',
    inputValues: JSON.stringify({ storeName: 'Shop A' }),
    note: 'thử upload',
    stub: 'true',
  };

  it('uses the uploaded image of a slot instead of the sample file', async () => {
    const state = createState();
    const app = makeApp(state);
    const res = await app.inject({
      method: 'POST',
      url: '/api/admin/debug/runs',
      headers: multipartHeaders,
      payload: multipartBody(fields, [
        { name: 'images[product]', filename: 'mine.png', type: 'image/png', data: UPLOADED_IMAGE },
      ]),
    });
    expect(res.statusCode).toBe(201);
    const project = state.projects.find((p) => p._id === res.json().projectId)!;
    expect(project).toMatchObject({ debug: true, stub: true, status: 'running' });
    // The upload, not the jpg sample from the template folder.
    expect(project.referenceImages).toHaveLength(1);
    expect(project.referenceImages[0]).toMatchObject({ slot: 'product', mime: 'image/png', size: UPLOADED_IMAGE.length });
    expect(project.note).toContain('[debug-run]');
    expect(project.note).toContain('thử upload');
    expect(project.inputValues).toEqual({ storeName: 'Shop A' });
  });

  it('falls back to the sample image when the slot has no upload', async () => {
    const state = createState();
    const app = makeApp(state);
    const res = await app.inject({
      method: 'POST',
      url: '/api/admin/debug/runs',
      headers: multipartHeaders,
      payload: multipartBody({ ...fields, stub: 'false' }),
    });
    expect(res.statusCode).toBe(201);
    const project = state.projects.find((p) => p._id === res.json().projectId)!;
    expect(project.referenceImages[0]).toMatchObject({ slot: 'product', mime: 'image/jpeg' });
    expect(project.stub).toBe(false);
  });

  it('400 naming the missing slot when there is no upload and no sample (no project left behind)', async () => {
    const state = createState();
    const app = makeApp(state);
    const dir = join(workSpaceRoot, 'templates', 'counter-promo');
    const backup = await (await import('node:fs/promises')).readFile(join(dir, 'product.jpg'));
    await rm(join(dir, 'product.jpg'));
    try {
      const res = await app.inject({
        method: 'POST',
        url: '/api/admin/debug/runs',
        headers: multipartHeaders,
        payload: multipartBody(fields),
      });
      expect(res.statusCode).toBe(400);
      expect(res.json().error.message).toContain('Ảnh sản phẩm');
      expect(state.projects).toHaveLength(0);
    } finally {
      await writeFile(join(dir, 'product.jpg'), backup);
    }
  });

  it('400 for a file part that is not images[<slot>] and for a non-image upload', async () => {
    const state = createState();
    const app = makeApp(state);
    const stray = await app.inject({
      method: 'POST',
      url: '/api/admin/debug/runs',
      headers: multipartHeaders,
      payload: multipartBody(fields, [
        { name: 'file', filename: 'x.png', type: 'image/png', data: UPLOADED_IMAGE },
      ]),
    });
    expect(stray.statusCode).toBe(400);

    const notImage = await app.inject({
      method: 'POST',
      url: '/api/admin/debug/runs',
      headers: multipartHeaders,
      payload: multipartBody(fields, [
        { name: 'images[product]', filename: 'x.pdf', type: 'application/pdf', data: UPLOADED_IMAGE },
      ]),
    });
    expect(notImage.statusCode).toBe(400);
  });

  it('accepts more files than the app-wide multipart cap (several slots)', async () => {
    const state = createState();
    const app = makeApp(state);
    // 3 uploads for a slot with max 3 (+ nothing else): still under the cap, proves the
    // per-request override does not break the normal path; 4 → slot max error from submit.
    const files = Array.from({ length: 4 }, (_, i) => ({
      name: 'images[product]',
      filename: `p${i}.png`,
      type: 'image/png',
      data: UPLOADED_IMAGE,
    }));
    const res = await app.inject({
      method: 'POST',
      url: '/api/admin/debug/runs',
      headers: multipartHeaders,
      payload: multipartBody(fields, files),
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('INVALID_PARAMS');
  });
});

describe('debug project stays invisible to the customer API', () => {
  it('GET /api/projects hides it, GET /api/projects/:id, video and images answer 404', async () => {
    const state = createState();
    const app = makeApp(state);
    const created = (
      await app.inject({
        method: 'POST',
        url: '/api/admin/debug/runs',
        payload: { templateSlug: 'counter-promo', inputValues: { storeName: 'Shop A' } },
      })
    ).json() as { projectId: string; runId: string };

    const list = await app.inject({ method: 'GET', url: '/api/projects' });
    expect(list.statusCode).toBe(200);
    expect(list.json().projects).toEqual([]);

    const detail = await app.inject({ method: 'GET', url: `/api/projects/${created.projectId}` });
    expect(detail.statusCode).toBe(404);

    const video = await app.inject({ method: 'GET', url: `/api/projects/${created.projectId}/video` });
    expect(video.statusCode).toBe(404);

    const project = state.projects[0]!;
    const image = await app.inject({
      method: 'GET',
      url: `/api/projects/${created.projectId}/images/${project.referenceImages[0]!.id}`,
    });
    expect(image.statusCode).toBe(404);
  });

  it('the public submit rejects a `stub` part', async () => {
    const state = createState();
    const app = makeApp(state);
    const project = await state.repos.projects as { create: (i: unknown) => Promise<Project> };
    const doc = await project.create({ title: 't', templateSlug: 'counter-promo', templateVersion: null });

    const boundary = '----ugc-debug-boundary';
    const chunks = [
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="stub"\r\n\r\ntrue\r\n`),
      Buffer.from(`--${boundary}--\r\n`),
    ];
    const res = await app.inject({
      method: 'POST',
      url: `/api/projects/${doc._id}/submit`,
      payload: Buffer.concat(chunks),
      headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
    });
    expect(res.statusCode).toBe(400);
  });
});

describe('debug timeline', () => {
  it('stores a debug event from the agent and lists it for a debug run only', async () => {
    const state = createState();
    const app = makeApp(state);
    const created = (
      await app.inject({
        method: 'POST',
        url: '/api/admin/debug/runs',
        payload: { templateSlug: 'counter-promo', inputValues: { storeName: 'Shop A' } },
      })
    ).json() as { projectId: string; runId: string };

    const posted = await app.inject({
      method: 'POST',
      url: '/internal/events',
      headers: auth,
      payload: {
        projectId: created.projectId,
        runId: created.runId,
        type: 'debug',
        payload: { kind: 'tool_call', name: 'mcp__app__generate_video', input: '{"prompt":"x"}', output: null, at: new Date().toISOString() },
      },
    });
    expect(posted.statusCode).toBe(204);
    expect(state.debugEvents).toHaveLength(1);
    // The debug event goes to the admin channel only — never the project channel customers
    // subscribe to (the earlier `project:` publish is `run.started` from the submit).
    expect(state.publishes.at(-1)?.channel).toBe(`debug:${created.runId}`);
    expect(
      state.publishes.filter((p) => p.channel === `project:${created.projectId}`).map((p) => p.payload.type),
    ).not.toContain('debug');

    const listed = await app.inject({ method: 'GET', url: `/api/admin/debug/runs/${created.runId}/events` });
    expect(listed.statusCode).toBe(200);
    const body = ListDebugEventsResSchema.parse(listed.json());
    expect(body.events[0]).toMatchObject({ kind: 'tool_call', name: 'mcp__app__generate_video' });

    // T-913: pairing id + error flag survive the round trip (stored, listed).
    await app.inject({
      method: 'POST',
      url: '/internal/events',
      headers: auth,
      payload: {
        projectId: created.projectId,
        runId: created.runId,
        type: 'debug',
        payload: {
          kind: 'tool_result',
          name: 'Read',
          output: 'x'.repeat(60_000),
          toolUseId: 'toolu_42',
          isError: true,
          at: new Date().toISOString(),
        },
      },
    });
    const again = ListDebugEventsResSchema.parse(
      (await app.inject({ method: 'GET', url: `/api/admin/debug/runs/${created.runId}/events` })).json(),
    );
    expect(again.events.at(-1)).toMatchObject({ kind: 'tool_result', toolUseId: 'toolu_42', isError: true });
    expect(again.events.at(-1)!.output).toHaveLength(60_000);

    const status = await app.inject({ method: 'GET', url: `/api/admin/debug/runs/${created.runId}` });
    expect(status.statusCode).toBe(200);
    const parsed = DebugRunStatusDtoSchema.parse(status.json());
    expect(parsed).toMatchObject({
      projectId: created.projectId,
      runId: created.runId,
      projectStatus: 'running',
    });
    // The video route is admin-only (the public one 404s a debug project); null while no
    // generation exists yet (the agent has not called generate_video in this test).
    expect(parsed.videoUrl).toBeNull();
    expect(parsed.generation).toBeNull();
  });

  it('refuses a debug event on a non-debug project (404, nothing stored)', async () => {
    const state = createState();
    const app = makeApp(state);
    const projects = state.repos.projects as { create: (i: unknown) => Promise<Project> };
    const doc = await projects.create({ title: 't', templateSlug: 'counter-promo', templateVersion: null });
    const runs = state.repos.runs as { create: (i: unknown) => Promise<Run> };
    const run = await runs.create({ _id: newId(), projectId: doc._id });
    state.runs.push(run);
    doc.status = 'running';

    const res = await app.inject({
      method: 'POST',
      url: '/internal/events',
      headers: auth,
      payload: {
        projectId: doc._id,
        runId: run._id,
        type: 'debug',
        payload: { kind: 'step', name: 'x', input: null, output: null, at: new Date().toISOString() },
      },
    });
    expect(res.statusCode).toBe(404);
    expect(state.debugEvents).toHaveLength(0);
  });
});

// --- T-927: voice-over run on the debug screen (clip, compose, costs, warnings, original video) ---------

describe('debug status + video for a voice-over run (T-927)', () => {
  /** A succeeded debug run whose video was replaced by the composed one. */
  function seedComposedRun(state: State, opts: { composed: boolean; legacyCost?: boolean }) {
    const now = new Date();
    const project = ProjectSchema.parse({
      _id: newId(), title: 'Video', templateSlug: 'counter-promo', templateVersion: null, status: 'completed',
      inputValues: {}, note: '', referenceImages: [], creditAccountId: 'default', activeRunId: null,
      debug: true, stub: false, createdAt: now, updatedAt: now, completedAt: now,
    });
    const run = { _id: newId(), projectId: project._id, trigger: 'create', status: 'completed', agentModel: 'm', error: null, createdAt: now, startedAt: now, finishedAt: now } as Run;
    const rawKey = `projects/${project._id}/generations/g1/video.mp4`;
    const composedKey = `projects/${project._id}/generations/g1/composed.mp4`;
    state.objects.set(rawKey, Buffer.from('RAW-VIDEO-NO-VOICE'));
    state.objects.set(composedKey, Buffer.from('COMPOSED-VIDEO-WITH-VOICE!'));
    const raw = { key: rawKey, mime: 'video/mp4', durationSec: 8, sizeBytes: 18 };
    const composed = { key: composedKey, mime: 'video/mp4', durationSec: 8, sizeBytes: 26 };
    const generation: Generation = {
      _id: 'g1', projectId: project._id, runId: run._id, templateSlug: 'counter-promo', templateVersion: null,
      provider: 'gemini', model: 'gemini-omni-1.1-flash', agentModel: 'm', masterPrompt: 'p', referenceImageIds: [],
      params: { durationSec: 8, aspectRatio: '9:16' }, status: 'succeeded', error: null, estimatedCost: 800,
      actualCost: 200, output: opts.composed ? composed : raw, providerJobId: null, stub: false,
      providerCost: opts.legacyCost ? null : { amount: 0.2, currency: 'USD' },
      costs: { videoUsd: 0.2, voiceUsd: 0.0066, totalUsd: 0.2066 },
      warnings: [{ code: 'VOICE_FAILED', message: 'x' }],
      compose: opts.composed
        ? { status: 'succeeded', outputKey: composedKey, fitApplied: { removedSec: 0.3, gaps: 2 } }
        : { status: 'failed', error: { code: 'COMPOSE_FAILED', message: 'ffmpeg exited 1' } },
      ...(opts.composed ? { rawOutput: raw } : {}),
      createdAt: now, startedAt: now, finishedAt: now,
    };
    state.projects.push(project);
    state.runs.push(run);
    state.generations.push(generation);
    state.clips.push({
      _id: 'a1', projectId: project._id, runId: run._id, key: `projects/${project._id}/voice/a1.mp3`, mime: 'audio/mpeg',
      durationSec: 6.5, characters: 30, costUsd: 0.0066, voiceId: 'v1', modelId: 'eleven_multilingual_v2',
      segments: [{ text: 'Xin chào' }], status: 'succeeded', error: null, stub: false, createdAt: now,
    });
    return { project, run };
  }

  it('shows a pre-T-955 RapidStory cost as VND / FX, and keeps the USD of the other models', async () => {
    const state = createState();
    const { run } = seedComposedRun(state, { composed: true, legacyCost: true });
    const url = `/api/admin/debug/runs/${run._id}`;
    const app = makeApp(state);
    // gemini was priced at 1000 credit = 1 USD: credit / 1000 really was USD.
    expect((await app.inject({ method: 'GET', url })).json().generation).toMatchObject({
      estimatedCostUsd: 0.8,
      actualCostUsd: 0.2,
      costs: { videoUsd: 0.2, voiceUsd: 0.0066, totalUsd: 0.2066 },
    });
    state.generations[0]!.provider = 'rapidstory';
    expect((await app.inject({ method: 'GET', url })).json().generation).toMatchObject({
      estimatedCostUsd: 0.030769,
      actualCostUsd: 0.007692,
      costs: { videoUsd: 0.007692, voiceUsd: 0.0066, totalUsd: 0.014292 },
    });
  });

  it('fills voiceUrl, voice, rawVideoUrl, costs, warnings and compose on the status', async () => {
    const state = createState();
    const { run } = seedComposedRun(state, { composed: true });
    const app = makeApp(state);

    const res = await app.inject({ method: 'GET', url: `/api/admin/debug/runs/${run._id}` });
    expect(res.statusCode).toBe(200);
    const parsed = DebugRunStatusDtoSchema.parse(res.json());
    expect(parsed.videoUrl).toBe(`/api/admin/debug/runs/${run._id}/video`);
    expect(parsed.voiceUrl).toBe(`/api/admin/debug/runs/${run._id}/voice`);
    expect(parsed.voice).toMatchObject({ id: 'a1', status: 'succeeded', durationSec: 6.5, characters: 30, costUsd: 0.0066, stub: false });
    expect(parsed.generation).toMatchObject({
      rawVideoUrl: `/api/admin/debug/runs/${run._id}/video?raw=1`,
      costs: { videoUsd: 0.2, voiceUsd: 0.0066, totalUsd: 0.2066 },
      warnings: [{ code: 'VOICE_FAILED' }],
      compose: { status: 'succeeded', fitApplied: { removedSec: 0.3, gaps: 2 } },
    });
  });

  it('streams the composed video by default and the ORIGINAL one with ?raw=1 (Range works)', async () => {
    const state = createState();
    const { run } = seedComposedRun(state, { composed: true });
    const app = makeApp(state);

    const final = await app.inject({ method: 'GET', url: `/api/admin/debug/runs/${run._id}/video` });
    expect(final.statusCode).toBe(200);
    expect(final.body).toBe('COMPOSED-VIDEO-WITH-VOICE!');

    const raw = await app.inject({ method: 'GET', url: `/api/admin/debug/runs/${run._id}/video?raw=1` });
    expect(raw.statusCode).toBe(200);
    expect(raw.body).toBe('RAW-VIDEO-NO-VOICE');

    const ranged = await app.inject({ method: 'GET', url: `/api/admin/debug/runs/${run._id}/video?raw=1`, headers: { range: 'bytes=0-2' } });
    expect(ranged.statusCode).toBe(206);
    expect(ranged.body).toBe('RAW');
  });

  it('404 for ?raw=1 when no composed video replaced the original; no raw url either (compose failed)', async () => {
    const state = createState();
    const { run } = seedComposedRun(state, { composed: false });
    const app = makeApp(state);

    expect((await app.inject({ method: 'GET', url: `/api/admin/debug/runs/${run._id}/video?raw=1` })).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: `/api/admin/debug/runs/${run._id}/video` })).body).toBe('RAW-VIDEO-NO-VOICE');
    const parsed = DebugRunStatusDtoSchema.parse(
      (await app.inject({ method: 'GET', url: `/api/admin/debug/runs/${run._id}` })).json(),
    );
    expect(parsed.generation?.rawVideoUrl ?? null).toBeNull();
    expect(parsed.generation?.compose).toMatchObject({ status: 'failed', error: { code: 'COMPOSE_FAILED' } });
  });

  it('a customer (non-debug) run never exposes ?raw=1', async () => {
    const state = createState();
    const { project, run } = seedComposedRun(state, { composed: true });
    project.debug = false;
    const app = makeApp(state);
    expect((await app.inject({ method: 'GET', url: `/api/admin/debug/runs/${run._id}/video?raw=1` })).statusCode).toBe(404);
  });
});
