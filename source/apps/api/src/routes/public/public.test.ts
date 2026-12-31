// Public API tests (T-012): real Fastify server + real workspace loader on a temp
// work_space, in-memory repositories and a fake MinIO. No Mongo/Redis/MinIO needed.
// Covers contract 04 DTOs, submit validation, the "upload fails midway ⇒ no lock" rule,
// double submit → 409 and `Range` → 206.
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import {
  AppError,
  GetProjectResSchema,
  ProjectSchema,
  TemplateSchema,
  type Generation,
  type Project,
  type Run,
  type Template,
} from '@ugc/core';
import { newId } from '@ugc/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createServer, type ApiContext } from '../../server.js';
import { createWorkspace } from '../../workspace/index.js';
import { parseRange, RangeUnsatisfiable } from './media.js';

// --- fixtures ------------------------------------------------------------------------

function templateJson(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    slug: 'counter-promo',
    name: 'Video giới thiệu tại quầy',
    description: 'Nhân viên giới thiệu sản phẩm tại quầy.',
    cover: 'cover.jpg',
    preview: 'preview.mp4',
    enabled: true,
    order: 1,
    inputSchema: {
      textFields: [
        { key: 'storeName', label: 'Tên cửa hàng', required: true, maxLength: 60 },
        { key: 'deal', label: 'Ưu đãi', required: false, maxLength: 120 },
      ],
      imageSlots: [
        { key: 'product', label: 'Ảnh sản phẩm', min: 1, max: 3 },
        { key: 'character', label: 'Ảnh nhân viên', min: 1, max: 2 },
      ],
    },
    video: { provider: 'gemini', model: 'gemini-omni-1.1-flash', params: { durationSec: 8 } },
    ...overrides,
  };
}

const COVER_BYTES = Buffer.from('fake-jpeg-cover');
const PREVIEW_BYTES = Buffer.from('0123456789abcdefghij'); // 20 bytes, easy to range over

let workSpaceRoot: string;

beforeAll(async () => {
  workSpaceRoot = await mkdtemp(join(tmpdir(), 'ugc-api-public-'));
  const templates = join(workSpaceRoot, 'templates');
  await mkdir(join(templates, 'counter-promo'), { recursive: true });
  await mkdir(join(templates, 'no-cover'), { recursive: true });
  await mkdir(join(templates, 'hidden'), { recursive: true });
  await writeFile(
    join(templates, 'counter-promo', 'template.json'),
    JSON.stringify(templateJson()),
  );
  await writeFile(join(templates, 'counter-promo', 'cover.jpg'), COVER_BYTES);
  await writeFile(join(templates, 'counter-promo', 'preview.mp4'), PREVIEW_BYTES);
  await writeFile(
    join(templates, 'no-cover', 'template.json'),
    JSON.stringify(
      templateJson({ slug: 'no-cover', name: 'Mẫu không bìa', cover: undefined, preview: undefined, order: 2 }),
    ),
  );
  await writeFile(
    join(templates, 'hidden', 'template.json'),
    JSON.stringify(templateJson({ slug: 'hidden', name: 'Mẫu ẩn', enabled: false, order: 3 })),
  );
});

afterAll(async () => {
  await rm(workSpaceRoot, { recursive: true, force: true });
});

// --- fake repositories / storage ------------------------------------------------------

type FakeRepos = {
  projects: Project[];
  messages: { _id: string; projectId: string; role: string; text: string; runId: string | null; createdAt: Date }[];
  runs: Run[];
  generations: Generation[];
  events: { projectId: string; seq: number; type: string; payload: unknown; runId: string | null }[];
  publishes: { channel: string; payload: unknown }[];
  repos: Record<string, unknown>;
  storage: Record<string, unknown>;
  putObjectCalls: number;
};

function createFakeRepos(opts: { failPutAt?: number } = {}): FakeRepos {
  const state: FakeRepos = {
    projects: [],
    messages: [],
    runs: [],
    generations: [],
    events: [],
    publishes: [],
    repos: {},
    storage: {},
    putObjectCalls: 0,
  };

  const projects = {
    async create(input: { title: string; templateSlug: string; templateVersion: string | null }) {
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
    async list({ limit = 20, cursor = null }: { limit?: number; cursor?: Date | null }) {
      const sorted = [...state.projects].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      const filtered = cursor ? sorted.filter((p) => p.createdAt < cursor) : sorted;
      const items = filtered.slice(0, limit);
      return {
        items,
        nextCursor: filtered.length > limit ? items[items.length - 1]!.createdAt : null,
      };
    },
    async setStatus(id: string, status: string, o?: { expectedStatus?: string }) {
      const project = state.projects.find((p) => p._id === id);
      if (!project) return false;
      if (o?.expectedStatus && project.status !== o.expectedStatus) return false;
      project.status = status as Project['status'];
      return true;
    },
  };

  const collections = {
    projects: {
      async updateOne(filter: { _id: string; status?: string }, update: { $set: Record<string, unknown> }) {
        const project = state.projects.find((p) => p._id === filter._id);
        if (!project || (filter.status && project.status !== filter.status)) {
          return { matchedCount: 0, modifiedCount: 0 };
        }
        Object.assign(project, update.$set);
        return { matchedCount: 1, modifiedCount: 1 };
      },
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
    async listByProject(projectId: string) {
      return state.messages.filter((m) => m.projectId === projectId);
    },
  };

  const runs = {
    async create(input: { _id: string; projectId: string; trigger?: string }) {
      const now = new Date();
      const run: Run = {
        _id: input._id,
        projectId: input.projectId,
        trigger: (input.trigger ?? 'create') as Run['trigger'],
        status: 'queued',
        agentModel: null,
        error: null,
        createdAt: now,
        startedAt: null,
        finishedAt: null,
      };
      state.runs.push(run);
      return run;
    },
    async latestForProject(projectId: string) {
      return state.runs.filter((r) => r.projectId === projectId).at(-1) ?? null;
    },
    async finish(id: string, result: { status: 'completed' | 'failed'; error?: unknown }) {
      const run = state.runs.find((r) => r._id === id);
      if (!run || !['queued', 'running'].includes(run.status)) return null;
      run.status = result.status;
      run.error = (result.error as Run['error']) ?? null;
      run.finishedAt = new Date();
      return run;
    },
  };

  const generations = {
    async latestForProject(projectId: string) {
      return state.generations.filter((g) => g.projectId === projectId).at(-1) ?? null;
    },
  };

  const events = {
    async insert(input: { projectId: string; runId: string | null; type: string; payload: unknown }) {
      const seq = state.events.filter((e) => e.projectId === input.projectId).length + 1;
      const doc = {
        _id: newId(),
        projectId: input.projectId,
        runId: input.runId,
        seq,
        type: input.type,
        payload: input.payload,
        createdAt: new Date(),
      };
      state.events.push(doc);
      return doc;
    },
    async lastSeq(projectId: string) {
      const seqs = state.events.filter((e) => e.projectId === projectId).map((e) => e.seq);
      return seqs.length > 0 ? Math.max(...seqs) : 0;
    },
  };

  const credit = {
    async getBalance() {
      return 42;
    },
  };

  // Fake MinIO: objects in memory; `failPutAt` makes the Nth putObject throw (partial upload).
  const objects = new Map<string, { data: Buffer; mime: string }>();
  const storage = {
    async putObject(key: string, data: Buffer, mime: string) {
      state.putObjectCalls += 1;
      if (opts.failPutAt !== undefined && state.putObjectCalls === opts.failPutAt) {
        throw new Error('minio unavailable');
      }
      objects.set(key, { data, mime });
    },
    async getObject(key: string) {
      const object = objects.get(key);
      if (!object) throw new Error(`missing object ${key}`);
      return Readable.from(object.data);
    },
    async statObject(key: string) {
      const object = objects.get(key);
      if (!object) throw new Error(`missing object ${key}`);
      return { size: object.data.length } as unknown as { size: number };
    },
    async getRange(key: string, start: number, end: number) {
      const object = objects.get(key);
      if (!object) throw new Error(`missing object ${key}`);
      return Readable.from(object.data.subarray(start, end + 1));
    },
  };

  state.repos = {
    collections,
    projects,
    messages,
    runs,
    generations,
    events,
    credit,
  };
  state.storage = storage;
  return state;
}

// --- app harness ----------------------------------------------------------------------

const openApps: FastifyInstance[] = [];

function makeApp(state: FakeRepos, overrides: Partial<ApiContext> = {}): FastifyInstance {
  const ctx = {
    config: { WEB_ORIGIN: 'http://localhost:3000', SERVICE_TOKEN: 'test-token', AUTH_REQUIRED: false },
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
        state.publishes.push({ channel, payload: JSON.parse(payload) });
        return 1;
      }),
    },
    repos: state.repos,
    storage: state.storage,
    workspace: createWorkspace(workSpaceRoot),
    queues: { agentRun: { add: vi.fn().mockResolvedValue(undefined) }, mediaVideo: { forModel: () => ({ add: vi.fn() }) } },
    ...overrides,
  } as unknown as ApiContext;
  const app = createServer(ctx);
  openApps.push(app);
  return app;
}

afterEach(async () => {
  await Promise.all(openApps.splice(0).map((app) => app.close()));
});

/** Minimal multipart body: text fields + files, as the web client sends them. */
function multipartBody(
  fields: Record<string, string>,
  files: { field: string; filename: string; mime: string; data: Buffer }[],
): { payload: Buffer; headers: Record<string, string> } {
  const boundary = '----ugc-test-boundary';
  const chunks: Buffer[] = [];
  for (const [name, value] of Object.entries(fields)) {
    chunks.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`,
      ),
    );
  }
  for (const file of files) {
    chunks.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${file.field}"; filename="${file.filename}"\r\nContent-Type: ${file.mime}\r\n\r\n`,
      ),
      file.data,
      Buffer.from('\r\n'),
    );
  }
  chunks.push(Buffer.from(`--${boundary}--\r\n`));
  return {
    payload: Buffer.concat(chunks),
    headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
  };
}

const IMG = (n = 1): Buffer => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(n, 7)]);

/** Valid counter-promo submission (2 required image slots, required storeName). */
function validSubmission(note?: string) {
  return multipartBody(
    {
      inputValues: JSON.stringify({ storeName: 'Shop sữa Mẹ Bông', deal: 'Mua 2 tặng 1' }),
      ...(note !== undefined ? { note } : {}),
    },
    [
      { field: 'images[product]', filename: 'product.jpg', mime: 'image/jpeg', data: IMG(16) },
      { field: 'images[character]', filename: 'staff.png', mime: 'image/png', data: IMG(8) },
    ],
  );
}

async function createProject(app: FastifyInstance): Promise<string> {
  const res = await app.inject({
    method: 'POST',
    url: '/api/projects',
    payload: { templateSlug: 'counter-promo' },
  });
  expect(res.statusCode).toBe(201);
  return res.json().project.id as string;
}

// --- templates ------------------------------------------------------------------------

describe('GET /api/templates', () => {
  it('lists enabled templates with their cover URL, in template order', async () => {
    const app = makeApp(createFakeRepos());
    const res = await app.inject({ method: 'GET', url: '/api/templates' });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.templates.map((t: { slug: string }) => t.slug)).toEqual(['counter-promo', 'no-cover']);
    expect(body.templates[0]).toMatchObject({
      slug: 'counter-promo',
      name: 'Video giới thiệu tại quầy',
      coverUrl: '/api/templates/counter-promo/cover',
      previewUrl: '/api/templates/counter-promo/preview',
      previewDurationSec: 8,
    });
    expect(body.templates[1]).toMatchObject({ previewUrl: null, previewDurationSec: null });
    // Disabled templates never reach the customer screen.
    expect(body.templates.some((t: { slug: string }) => t.slug === 'hidden')).toBe(false);
  });
});

describe('GET /api/templates/:slug/cover', () => {
  it('streams the cover file from work_space', async () => {
    const app = makeApp(createFakeRepos());
    const res = await app.inject({ method: 'GET', url: '/api/templates/counter-promo/cover' });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toBe('image/jpeg');
    expect(res.rawPayload.equals(COVER_BYTES)).toBe(true);
  });

  it('404 when the template has no cover or does not exist', async () => {
    const app = makeApp(createFakeRepos());
    for (const url of ['/api/templates/no-cover/cover', '/api/templates/missing/cover']) {
      const res = await app.inject({ method: 'GET', url });
      expect(res.statusCode).toBe(404);
      expect(res.json().error.code).toBe('NOT_FOUND');
    }
  });
});

describe('GET /api/templates/:slug/preview', () => {
  it('streams the whole preview video with Accept-Ranges', async () => {
    const app = makeApp(createFakeRepos());
    const res = await app.inject({ method: 'GET', url: '/api/templates/counter-promo/preview' });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toBe('video/mp4');
    expect(res.headers['accept-ranges']).toBe('bytes');
    expect(res.rawPayload.equals(PREVIEW_BYTES)).toBe(true);
  });

  it('serves a single byte range as 206 and rejects an unsatisfiable one with 416', async () => {
    const app = makeApp(createFakeRepos());
    const url = '/api/templates/counter-promo/preview';
    const partial = await app.inject({ method: 'GET', url, headers: { range: 'bytes=5-9' } });
    expect(partial.statusCode).toBe(206);
    expect(partial.headers['content-range']).toBe('bytes 5-9/20');
    expect(partial.headers['content-length']).toBe('5');
    expect(partial.rawPayload.toString()).toBe('56789');
    const tail = await app.inject({ method: 'GET', url, headers: { range: 'bytes=15-' } });
    expect(tail.statusCode).toBe(206);
    expect(tail.rawPayload.toString()).toBe('fghij');
    const bad = await app.inject({ method: 'GET', url, headers: { range: 'bytes=99-120' } });
    expect(bad.statusCode).toBe(416);
    expect(bad.headers['content-range']).toBe('bytes */20');
  });

  it('404 when the template has no preview or does not exist', async () => {
    const app = makeApp(createFakeRepos());
    for (const url of ['/api/templates/no-cover/preview', '/api/templates/missing/preview']) {
      const res = await app.inject({ method: 'GET', url });
      expect(res.statusCode).toBe(404);
      expect(res.json().error.code).toBe('NOT_FOUND');
    }
  });
});

// --- projects -------------------------------------------------------------------------

describe('POST /api/projects', () => {
  it('creates a draft project titled "<template name> – dd/mm/yyyy"', async () => {
    const app = makeApp(createFakeRepos());
    const res = await app.inject({
      method: 'POST',
      url: '/api/projects',
      payload: { templateSlug: 'counter-promo' },
    });
    expect(res.statusCode).toBe(201);
    const project = res.json().project;
    expect(project).toMatchObject({
      templateSlug: 'counter-promo',
      status: 'draft',
      inputValues: {},
      note: '',
      referenceImages: [],
      completedAt: null,
    });
    expect(project.title).toMatch(/^Video giới thiệu tại quầy – \d{2}\/\d{2}\/\d{4}$/);
  });

  it('404 for an unknown or disabled template, 400 without a slug', async () => {
    const app = makeApp(createFakeRepos());
    for (const templateSlug of ['nope', 'hidden']) {
      const res = await app.inject({
        method: 'POST',
        url: '/api/projects',
        payload: { templateSlug },
      });
      expect(res.statusCode).toBe(404);
      expect(res.json().error.code).toBe('NOT_FOUND');
    }
    const bad = await app.inject({ method: 'POST', url: '/api/projects', payload: {} });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error.code).toBe('INVALID_PARAMS');
  });
});

describe('GET /api/projects', () => {
  it('pages newest first and returns the cover only once the video exists', async () => {
    const state = createFakeRepos();
    const app = makeApp(state);
    const first = await createProject(app);
    const second = await createProject(app);
    // Mark the older project completed so thumbnailUrl has something to show.
    const older = state.projects.find((p) => p._id === first)!;
    older.status = 'completed';

    const res = await app.inject({ method: 'GET', url: '/api/projects?limit=1' });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.projects).toHaveLength(1);
    expect(body.projects[0].id).toBe(second);
    expect(body.projects[0].thumbnailUrl).toBeNull();
    expect(typeof body.nextCursor).toBe('string');

    const page2 = await app.inject({
      method: 'GET',
      url: `/api/projects?limit=1&cursor=${encodeURIComponent(body.nextCursor)}`,
    });
    expect(page2.json().projects[0]).toMatchObject({
      id: first,
      status: 'completed',
      thumbnailUrl: '/api/templates/counter-promo/cover',
    });
    expect(page2.json().nextCursor).toBeNull();
  });

  it('400 for a malformed cursor', async () => {
    const app = makeApp(createFakeRepos());
    const res = await app.inject({ method: 'GET', url: '/api/projects?cursor=not-a-date' });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('INVALID_PARAMS');
  });
});

describe('GET /api/projects/:id', () => {
  it('returns the project DTO with template, messages, run, result and lastEventSeq', async () => {
    const state = createFakeRepos();
    const app = makeApp(state);
    const id = await createProject(app);
    state.events.push({ projectId: id, seq: 1, type: 'run.started', payload: {}, runId: null });

    const res = await app.inject({ method: 'GET', url: `/api/projects/${id}` });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.project).toMatchObject({ id, status: 'draft' });
    expect(body.template).toMatchObject({
      slug: 'counter-promo',
      coverUrl: '/api/templates/counter-promo/cover',
    });
    expect(body.template.inputSchema.imageSlots).toHaveLength(2);
    expect(body.messages).toEqual([]);
    expect(body.run).toBeNull();
    expect(body.result).toBeNull();
    expect(body.lastEventSeq).toBe(1);
  });

  it('still opens a project whose template was deleted (T-916), named from its stored title', async () => {
    const state = createFakeRepos();
    const app = makeApp(state);
    const id = await createProject(app);
    const project = state.projects.find((p) => p._id === id)!;
    project.templateSlug = 'tmp-t916-deleted';
    project.title = 'Video giới thiệu tại quầy – 17/12/2026';

    const res = await app.inject({ method: 'GET', url: `/api/projects/${id}` });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.project).toMatchObject({ id, templateSlug: 'tmp-t916-deleted' });
    expect(body.template).toMatchObject({
      slug: 'tmp-t916-deleted',
      name: 'Video giới thiệu tại quầy',
      coverUrl: null,
      previewUrl: null,
    });
    expect(GetProjectResSchema.safeParse(body).success).toBe(true);
  });

  it('404 for an unknown project', async () => {
    const app = makeApp(createFakeRepos());
    const res = await app.inject({ method: 'GET', url: `/api/projects/${newId()}` });
    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe('NOT_FOUND');
  });
});

// --- submit ---------------------------------------------------------------------------

describe('POST /api/projects/:id/submit — reference image limit per model (T-944)', () => {
  const path = () => join(workSpaceRoot, 'templates', 'counter-promo', 'template.json');
  afterEach(async () => {
    await writeFile(path(), JSON.stringify(templateJson()));
  });

  async function submit(provider: string, model: string) {
    await writeFile(
      path(),
      JSON.stringify(
        templateJson({
          inputSchema: { textFields: [], imageSlots: [{ key: 'product', label: 'Ảnh', min: 1, max: 14 }] },
          video: { provider, model, params: { durationSec: 8 } },
        }),
      ),
    );
    const state = createFakeRepos();
    const app = makeApp(state);
    const id = await createProject(app);
    // ~2.8 MB in total: more than the JSON body limit, which must not apply to multipart.
    const { payload, headers } = multipartBody(
      { inputValues: '{}' },
      Array.from({ length: 14 }, (_, i) => ({
        field: 'images[product]',
        filename: `p${i}.jpg`,
        mime: 'image/jpeg',
        data: IMG(200_000),
      })),
    );
    const res = await app.inject({ method: 'POST', url: `/api/projects/${id}/submit`, payload, headers });
    return { res, state, id };
  }

  it('accepts 14 images when the model allows 50', async () => {
    const { res, state, id } = await submit('higgsfield', 'alibaba/happy-wan/reference-to-video');
    expect(res.statusCode).toBe(202);
    expect(state.projects.find((p) => p._id === id)!.referenceImages).toHaveLength(14);
  });

  it('rejects 14 images for a model that takes 10, naming the limit', async () => {
    const { res, state } = await submit('tein', 'magi-2');
    expect(res.statusCode).toBe(400);
    expect(res.json().error.message).toContain('Tối đa 10 ảnh.');
    expect(state.putObjectCalls).toBe(0);
  });
});

describe('POST /api/projects/:id/submit — validation', () => {
  it('400 when a required text field is missing, project stays draft', async () => {
    const state = createFakeRepos();
    const app = makeApp(state);
    const id = await createProject(app);

    const { payload, headers } = multipartBody({ inputValues: JSON.stringify({ deal: 'x' }) }, [
      { field: 'images[product]', filename: 'p.jpg', mime: 'image/jpeg', data: IMG() },
      { field: 'images[character]', filename: 'c.jpg', mime: 'image/jpeg', data: IMG() },
    ]);
    const res = await app.inject({
      method: 'POST',
      url: `/api/projects/${id}/submit`,
      payload,
      headers,
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('INVALID_PARAMS');
    expect(res.json().error.message).toContain('Tên cửa hàng');

    expect(state.projects.find((p) => p._id === id)!.status).toBe('draft');
    expect(state.runs).toHaveLength(0);
    expect(state.putObjectCalls).toBe(0);
  });

  it('400 when a required image slot has no image', async () => {
    const state = createFakeRepos();
    const app = makeApp(state);
    const id = await createProject(app);

    const { payload, headers } = multipartBody(
      { inputValues: JSON.stringify({ storeName: 'Shop' }) },
      [{ field: 'images[product]', filename: 'p.jpg', mime: 'image/jpeg', data: IMG() }],
    );
    const res = await app.inject({
      method: 'POST',
      url: `/api/projects/${id}/submit`,
      payload,
      headers,
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.message).toContain('Ảnh nhân viên');
    expect(state.projects.find((p) => p._id === id)!.status).toBe('draft');
  });

  it('400 for a mime outside JPG/PNG/WEBP', async () => {
    const state = createFakeRepos();
    const app = makeApp(state);
    const id = await createProject(app);

    const { payload, headers } = multipartBody(
      { inputValues: JSON.stringify({ storeName: 'Shop' }) },
      [
        { field: 'images[product]', filename: 'p.gif', mime: 'image/gif', data: IMG() },
        { field: 'images[character]', filename: 'c.jpg', mime: 'image/jpeg', data: IMG() },
      ],
    );
    const res = await app.inject({
      method: 'POST',
      url: `/api/projects/${id}/submit`,
      payload,
      headers,
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.message).toContain('JPG, PNG hoặc WEBP');
    expect(state.projects.find((p) => p._id === id)!.status).toBe('draft');
  });

  it('400 when inputValues is not a JSON object of strings', async () => {
    const state = createFakeRepos();
    const app = makeApp(state);
    const id = await createProject(app);

    const { payload, headers } = multipartBody({ inputValues: 'not-json' }, [
      { field: 'images[product]', filename: 'p.jpg', mime: 'image/jpeg', data: IMG() },
      { field: 'images[character]', filename: 'c.jpg', mime: 'image/jpeg', data: IMG() },
    ]);
    const res = await app.inject({
      method: 'POST',
      url: `/api/projects/${id}/submit`,
      payload,
      headers,
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('INVALID_PARAMS');
  });

  it('400 when the body is not multipart', async () => {
    const app = makeApp(createFakeRepos());
    const id = await createProject(app);
    const res = await app.inject({
      method: 'POST',
      url: `/api/projects/${id}/submit`,
      payload: { inputValues: { storeName: 'Shop' } },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('INVALID_PARAMS');
  });

  it('rejects a file part that is not an image slot', async () => {
    const app = makeApp(createFakeRepos());
    const id = await createProject(app);
    const { payload, headers } = multipartBody({}, [
      { field: 'video', filename: 'v.mp4', mime: 'video/mp4', data: IMG() },
    ]);
    const res = await app.inject({
      method: 'POST',
      url: `/api/projects/${id}/submit`,
      payload,
      headers,
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('INVALID_PARAMS');
  });
});

describe('POST /api/projects/:id/submit — select fields and fixed images (T-917)', () => {
  const dir = () => join(workSpaceRoot, 'templates', 'select-demo');
  beforeAll(async () => {
    await mkdir(dir(), { recursive: true });
    await writeFile(
      join(dir(), 'template.json'),
      JSON.stringify(
        templateJson({
          slug: 'select-demo',
          name: 'Mẫu có ô chọn',
          cover: undefined,
          preview: undefined,
          order: 9,
          enabled: false, // keeps the public template list of the other tests unchanged
          inputSchema: {
            textFields: [
              {
                key: 'style',
                label: 'Phong cách',
                type: 'select',
                required: true,
                options: [
                  { value: 'warm', label: 'Ấm áp' },
                  { value: 'fun', label: 'Vui nhộn' },
                ],
              },
            ],
            imageSlots: [],
          },
          fixedReferences: [{ key: 'size', file: 'ref-size.jpg', label: 'Cỡ hộp', role: 'size reference' }],
        }),
      ),
    );
    await writeFile(join(dir(), 'ref-size.jpg'), IMG(4));
  });
  afterAll(async () => {
    await rm(dir(), { recursive: true, force: true });
  });

  /** The fixture is disabled (hidden from the list other tests count); enable it only around a submit. */
  async function enable(enabled: boolean): Promise<void> {
    const file = join(dir(), 'template.json');
    const json = JSON.parse(await readFile(file, 'utf8')) as Record<string, unknown>;
    json.enabled = enabled;
    await writeFile(file, JSON.stringify(json));
  }

  async function submit(inputValues: Record<string, string>) {
    await enable(true);
    const state = createFakeRepos();
    const app = makeApp(state);
    const created = await app.inject({ method: 'POST', url: '/api/projects', payload: { templateSlug: 'select-demo' } });
    const id = created.json().project.id as string;
    const { payload, headers } = multipartBody({ inputValues: JSON.stringify(inputValues) }, []);
    const res = await app.inject({ method: 'POST', url: `/api/projects/${id}/submit`, payload, headers });
    await enable(false);
    return { res, state, id };
  }

  it('accepts a listed option; a template with no customer image slot submits with 0 images', async () => {
    const { res, state, id } = await submit({ style: 'warm' });
    expect(res.statusCode).toBe(202);
    expect(state.projects.find((p) => p._id === id)).toMatchObject({
      status: 'running',
      inputValues: { style: 'warm' },
      referenceImages: [],
    });
  });

  it('400 when the select is empty or the value is not an option, project stays draft', async () => {
    const empty = await submit({});
    expect(empty.res.statusCode).toBe(400);
    expect(empty.res.json().error.message).toContain('Vui lòng chọn "Phong cách"');
    const wrong = await submit({ style: 'sad' });
    expect(wrong.res.statusCode).toBe(400);
    expect(wrong.res.json().error.message).toContain('lựa chọn không hợp lệ');
    expect(wrong.state.projects.find((p) => p._id === wrong.id)!.status).toBe('draft');
    expect(wrong.state.runs).toHaveLength(0);
  });
});

describe('POST /api/projects/:id/submit — upload failure', () => {
  it('fails without locking the project when an upload breaks midway', async () => {
    // Second putObject throws: the first image is already in MinIO when it does.
    const state = createFakeRepos({ failPutAt: 2 });
    const app = makeApp(state);
    const id = await createProject(app);

    const { payload, headers } = validSubmission();
    const res = await app.inject({
      method: 'POST',
      url: `/api/projects/${id}/submit`,
      payload,
      headers,
    });

    expect(res.statusCode).toBe(500);
    expect(res.json().error.code).toBe('INTERNAL');
    const project = state.projects.find((p) => p._id === id)!;
    expect(project.status).toBe('draft');
    expect(project.activeRunId).toBeNull();
    expect(project.referenceImages).toEqual([]);
    expect(project.inputValues).toEqual({});
    expect(state.runs).toHaveLength(0);
    expect(state.events).toHaveLength(0);
    expect(state.putObjectCalls).toBe(2);

    // The draft is still usable: the customer can submit again.
    const retry = await app.inject({
      method: 'POST',
      url: `/api/projects/${id}/submit`,
      ...validSubmission(),
    });
    expect(retry.statusCode).toBe(202);
  });
});

describe('POST /api/projects/:id/submit — success', () => {
  it('uploads, locks, queues the run and emits run.started', async () => {
    const state = createFakeRepos();
    const agentRunAdd = vi.fn().mockResolvedValue(undefined);
    const app = makeApp(state, {
      queues: { agentRun: { add: agentRunAdd }, mediaVideo: { forModel: () => ({ add: vi.fn() }) } },
    } as unknown as Partial<ApiContext>);
    const id = await createProject(app);

    const { payload, headers } = validSubmission('Làm nhanh giúp em');
    const res = await app.inject({
      method: 'POST',
      url: `/api/projects/${id}/submit`,
      payload,
      headers,
    });

    expect(res.statusCode).toBe(202);
    const { runId } = res.json();
    expect(typeof runId).toBe('string');

    const project = state.projects.find((p) => p._id === id)!;
    expect(project.status).toBe('running');
    expect(project.activeRunId).toBe(runId);
    expect(project.inputValues).toEqual({ storeName: 'Shop sữa Mẹ Bông', deal: 'Mua 2 tặng 1' });
    expect(project.note).toBe('Làm nhanh giúp em');
    expect(project.referenceImages).toHaveLength(2);
    expect(project.referenceImages.map((img) => img.slot)).toEqual(['product', 'character']);
    expect(project.referenceImages[0]!.key).toMatch(
      new RegExp(`^projects/${id}/inputs/[^/]+\\.jpg$`),
    );
    expect(project.referenceImages[1]!.key).toMatch(/\.png$/);

    // Run queued with the same id, enqueued with jobId = runId.
    expect(state.runs).toHaveLength(1);
    expect(state.runs[0]).toMatchObject({ _id: runId, projectId: id, status: 'queued' });
    expect(agentRunAdd).toHaveBeenCalledWith(
      'agent.run',
      expect.objectContaining({ runId, projectId: id, trigger: 'create' }),
      expect.objectContaining({ jobId: runId, attempts: 1 }),
    );

    // User note stored as a message tied to the run.
    expect(state.messages).toHaveLength(1);
    expect(state.messages[0]).toMatchObject({
      projectId: id,
      role: 'user',
      text: 'Làm nhanh giúp em',
      runId,
    });

    // run.started persisted + published on the project channel.
    expect(state.events).toHaveLength(1);
    expect(state.events[0]).toMatchObject({ projectId: id, type: 'run.started', runId });
    expect(state.publishes).toHaveLength(1);
    expect(state.publishes[0]!.channel).toBe(`project:${id}`);
    expect(state.publishes[0]!.payload).toMatchObject({ type: 'run.started', runId, seq: 1 });

    // The project DTO now exposes the running state and the new lastEventSeq.
    const detail = await app.inject({ method: 'GET', url: `/api/projects/${id}` });
    expect(detail.json()).toMatchObject({
      project: { status: 'running' },
      run: { id: runId, status: 'queued' },
      lastEventSeq: 1,
    });
  });

  it('does not create a message when the note is empty', async () => {
    const state = createFakeRepos();
    const app = makeApp(state);
    const id = await createProject(app);
    const res = await app.inject({
      method: 'POST',
      url: `/api/projects/${id}/submit`,
      ...validSubmission(),
    });
    expect(res.statusCode).toBe(202);
    expect(state.messages).toHaveLength(0);
  });

  it('409 on a second submit and leaves the first run untouched', async () => {
    const state = createFakeRepos();
    const app = makeApp(state);
    const id = await createProject(app);

    const first = await app.inject({
      method: 'POST',
      url: `/api/projects/${id}/submit`,
      ...validSubmission(),
    });
    expect(first.statusCode).toBe(202);

    const second = await app.inject({
      method: 'POST',
      url: `/api/projects/${id}/submit`,
      ...validSubmission(),
    });
    expect(second.statusCode).toBe(409);
    expect(second.json().error.code).toBe('PROJECT_LOCKED');
    expect(state.runs).toHaveLength(1);
    expect(state.projects.find((p) => p._id === id)!.referenceImages).toHaveLength(2);
  });

  it('compensates (run failed, project failed) when the queue is unreachable', async () => {
    const state = createFakeRepos();
    // Producer for `agent.run` rejects: the job never reaches Redis.
    const failing = makeApp(state, {
      queues: {
        agentRun: { add: vi.fn().mockRejectedValue(new Error('redis down')) },
        mediaVideo: { forModel: () => ({ add: vi.fn() }) },
      },
    } as unknown as Partial<ApiContext>);
    const id = await createProject(failing);
    const res = await failing.inject({
      method: 'POST',
      url: `/api/projects/${id}/submit`,
      ...validSubmission(),
    });

    expect(res.statusCode).toBe(500);
    expect(state.projects.find((p) => p._id === id)!.status).toBe('failed');
    expect(state.runs[0]!.status).toBe('failed');
    expect(state.events).toHaveLength(0);
  });
});

// --- media ----------------------------------------------------------------------------

const VIDEO = Buffer.from('0123456789abcdef');

describe('GET /api/projects/:id/video', () => {
  function withVideo(state: FakeRepos, projectId: string, status: Generation['status']): void {
    state.generations.push({
      _id: newId(),
      projectId,
      runId: newId(),
      templateSlug: 'counter-promo',
      templateVersion: null,
      provider: 'gemini',
      model: 'gemini-omni-1.1-flash',
      agentModel: null,
      masterPrompt: 'prompt',
      referenceImageIds: [],
      params: { durationSec: 8, aspectRatio: '9:16' },
      status,
      error: null,
      estimatedCost: 1,
      actualCost: null,
      stub: false,
      output:
        status === 'succeeded'
          ? { key: `projects/${projectId}/generations/g1/video.mp4`, mime: 'video/mp4', durationSec: 8, sizeBytes: VIDEO.length }
          : null,
      providerJobId: null,
      createdAt: new Date(),
      startedAt: null,
      finishedAt: null,
    } as Generation);
  }

  it('streams the whole file with 200 and accept-ranges', async () => {
    const state = createFakeRepos();
    const app = makeApp(state);
    const id = await createProject(app);
    withVideo(state, id, 'succeeded');
    // Seed the fake MinIO with the object the generation points at.
    await (state.storage.putObject as (k: string, d: Buffer, m: string) => Promise<void>)(
      `projects/${id}/generations/g1/video.mp4`,
      VIDEO,
      'video/mp4',
    );

    const res = await app.inject({ method: 'GET', url: `/api/projects/${id}/video` });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toBe('video/mp4');
    expect(res.headers['accept-ranges']).toBe('bytes');
    expect(res.headers['content-length']).toBe(String(VIDEO.length));
    expect(res.rawPayload.equals(VIDEO)).toBe(true);
  });

  it('answers a byte Range with 206 and content-range', async () => {
    const state = createFakeRepos();
    const app = makeApp(state);
    const id = await createProject(app);
    withVideo(state, id, 'succeeded');
    await (state.storage.putObject as (k: string, d: Buffer, m: string) => Promise<void>)(
      `projects/${id}/generations/g1/video.mp4`,
      VIDEO,
      'video/mp4',
    );

    const res = await app.inject({
      method: 'GET',
      url: `/api/projects/${id}/video`,
      headers: { range: 'bytes=4-9' },
    });
    expect(res.statusCode).toBe(206);
    expect(res.headers['content-range']).toBe(`bytes 4-9/${VIDEO.length}`);
    expect(res.headers['content-length']).toBe('6');
    expect(res.rawPayload.toString()).toBe('456789');
  });

  it('416 when the range cannot be served', async () => {
    const state = createFakeRepos();
    const app = makeApp(state);
    const id = await createProject(app);
    withVideo(state, id, 'succeeded');
    await (state.storage.putObject as (k: string, d: Buffer, m: string) => Promise<void>)(
      `projects/${id}/generations/g1/video.mp4`,
      VIDEO,
      'video/mp4',
    );

    const res = await app.inject({
      method: 'GET',
      url: `/api/projects/${id}/video`,
      headers: { range: 'bytes=999-' },
    });
    expect(res.statusCode).toBe(416);
    expect(res.headers['content-range']).toBe(`bytes */${VIDEO.length}`);
  });

  it('404 until a generation succeeds', async () => {
    const state = createFakeRepos();
    const app = makeApp(state);
    const id = await createProject(app);

    const none = await app.inject({ method: 'GET', url: `/api/projects/${id}/video` });
    expect(none.statusCode).toBe(404);

    withVideo(state, id, 'running');
    const pending = await app.inject({ method: 'GET', url: `/api/projects/${id}/video` });
    expect(pending.statusCode).toBe(404);
    expect(pending.json().error.message).toBe('Video chưa sẵn sàng.');
  });
});

describe('GET /api/projects/:id/images/:imageId', () => {
  it('streams a reference image and 404s for an unknown id', async () => {
    const state = createFakeRepos();
    const app = makeApp(state);
    const id = await createProject(app);
    await app.inject({ method: 'POST', url: `/api/projects/${id}/submit`, ...validSubmission() });
    const image = state.projects.find((p) => p._id === id)!.referenceImages[0]!;

    const res = await app.inject({ method: 'GET', url: `/api/projects/${id}/images/${image.id}` });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toBe('image/jpeg');
    expect(res.rawPayload.length).toBe(image.size);

    const missing = await app.inject({
      method: 'GET',
      url: `/api/projects/${id}/images/${newId()}`,
    });
    expect(missing.statusCode).toBe(404);
  });
});

describe('GET /api/credit', () => {
  it('returns the default account balance', async () => {
    const app = makeApp(createFakeRepos());
    const res = await app.inject({ method: 'GET', url: '/api/credit' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ accountId: 'default', balance: 42 });
  });
});

// --- helpers --------------------------------------------------------------------------

describe('parseRange', () => {
  it('handles the forms a browser sends', () => {
    expect(parseRange(undefined, 100)).toBeNull();
    expect(parseRange('bytes=0-', 100)).toEqual({ start: 0, end: 99 });
    expect(parseRange('bytes=10-19', 100)).toEqual({ start: 10, end: 19 });
    expect(parseRange('bytes=10-999', 100)).toEqual({ start: 10, end: 99 });
    expect(parseRange('bytes=-10', 100)).toEqual({ start: 90, end: 99 });
    expect(parseRange('bytes=-999', 100)).toEqual({ start: 0, end: 99 });
    // Multi-range and non-bytes units are ignored (full 200 response).
    expect(parseRange('bytes=0-1,4-5', 100)).toBeNull();
    expect(parseRange('items=0-1', 100)).toBeNull();
    expect(parseRange('bytes=-', 100)).toBeNull();
  });

  it('throws for ranges that cannot be satisfied', () => {
    expect(() => parseRange('bytes=100-', 100)).toThrow(RangeUnsatisfiable);
    expect(() => parseRange('bytes=9-4', 100)).toThrow(RangeUnsatisfiable);
    expect(() => parseRange('bytes=-0', 100)).toThrow(RangeUnsatisfiable);
  });
});

describe('template fixtures stay valid', () => {
  it('parses with the core schema', () => {
    expect(TemplateSchema.safeParse(templateJson()).success).toBe(true);
    const parsed: Template = TemplateSchema.parse(templateJson());
    expect(parsed.inputSchema.imageSlots).toHaveLength(2);
  });
});
