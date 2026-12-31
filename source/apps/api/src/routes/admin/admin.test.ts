// Admin API (T-017, contracts/05): real Fastify server + real workspace loader on a temp
// work_space, in-memory repositories, a fake 9router. No Mongo/Redis/MinIO.
// The load-bearing rules: path traversal is blocked, a bad template.json → 422 with no write,
// every write backs up the old version first, and restore puts back the exact bytes.
import { mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  CreateTemplateResSchema,
  DeleteTemplateResSchema,
  defineVideoModelInfo,
  FileHistoryResSchema,
  GenerationDetailDtoSchema,
  GenerationSchema,
  ListAdminTemplatesResSchema,
  ListGenerationsResSchema,
  ListLlmModelsResSchema,
  ListVideoModelsResSchema,
  ProjectSchema,
  ReadFileResSchema,
  TemplateSchema,
  type Generation,
  type WorkspaceVersion,
} from '@ugc/core';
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
    cover: 'cover.jpg',
    enabled: true,
    order: 1,
    inputSchema: {
      textFields: [{ key: 'storeName', label: 'Tên cửa hàng', required: true }],
      imageSlots: [{ key: 'product', label: 'Ảnh sản phẩm', min: 1, max: 3 }],
    },
    video: { provider: 'gemini', model: 'gemini-omni-1.1-flash', params: { durationSec: 8 } },
    skills: ['video-prompt-writing'],
    rules: ['abbott-content.md'],
    ...overrides,
  };
}

const COVER_BYTES = Buffer.from('fake-jpeg-cover');
const PNG_BYTES = Buffer.from('fake-png');

const VIDEO_MODELS = [
  {
    ...defineVideoModelInfo({
      provider: 'gemini',
      model: 'gemini-omni-1.1-flash',
      label: 'Gemini Omni',
      durations: { min: 3, max: 10 },
      aspectRatios: ['9:16', '16:9'],
      maxRefImages: 6,
      minRefImages: 1,
    }),
    configured: true,
  },
];

let root: string;

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'ugc-api-admin-'));
  await mkdir(join(root, 'templates', 'counter-promo'), { recursive: true });
  await mkdir(join(root, 'templates', 'broken'), { recursive: true });
  await mkdir(join(root, 'templates', 'empty'), { recursive: true });
  await mkdir(join(root, 'rules'), { recursive: true });
  await mkdir(join(root, 'config'), { recursive: true });
  await mkdir(join(root, '.claude', 'skills', 'video-prompt-writing'), { recursive: true });
  await writeFile(join(root, 'templates', 'counter-promo', 'template.json'), JSON.stringify(templateJson()));
  await writeFile(join(root, 'templates', 'counter-promo', 'instructions.md'), '# Hướng dẫn\n');
  await writeFile(join(root, 'templates', 'counter-promo', 'cover.jpg'), COVER_BYTES);
  await writeFile(join(root, 'templates', 'broken', 'template.json'), '{ not json');
  await writeFile(join(root, 'rules', 'abbott-content.md'), '# Rule\n');
  await writeFile(join(root, 'config', 'agent.json'), JSON.stringify({ defaultModel: 'prompt-writer' }));
  await writeFile(join(root, '.claude', 'skills', 'video-prompt-writing', 'SKILL.md'), '# Skill\n');
});

afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

// --- harness --------------------------------------------------------------------------

type Harness = {
  app: FastifyInstance;
  versions: WorkspaceVersion[];
  generations: Generation[];
  project: ReturnType<typeof ProjectSchema.parse>;
  calls: { url: string; headers: Record<string, string> }[];
  llm: { ok: boolean; body: unknown };
  adjust: ReturnType<typeof vi.fn>;
  /** T-916: templates with a project/run in flight, and one-shot answers that win over it. */
  active: Set<string>;
  activeAnswers: boolean[];
};

function harness(): Harness {
  const now = new Date('2026-12-17T10:00:00.000Z');
  const project = ProjectSchema.parse({
    _id: '11111111-1111-4111-8111-111111111111',
    title: 'Video – 17/12/2026',
    templateSlug: 'counter-promo',
    templateVersion: null,
    status: 'completed',
    inputValues: { storeName: 'Shop sữa' },
    note: 'ghi chú',
    referenceImages: [
      {
        id: '22222222-2222-4222-8222-222222222222',
        slot: 'product',
        mime: 'image/jpeg',
        size: 10,
        key: 'k',
        createdAt: now,
      },
    ],
    creditAccountId: 'default',
    activeRunId: null,
    createdAt: now,
    updatedAt: now,
    completedAt: now,
  });
  const generation: Generation = GenerationSchema.parse({
    _id: '33333333-3333-4333-8333-333333333333',
    projectId: project._id,
    runId: '44444444-4444-4444-8444-444444444444',
    templateSlug: 'counter-promo',
    templateVersion: '2026-12-17T09:00:00.000Z',
    provider: 'gemini',
    model: 'gemini-omni-1.1-flash',
    agentModel: 'prompt-writer',
    masterPrompt: 'Vertical UGC video…',
    referenceImageIds: [project.referenceImages[0]!.id],
    params: { durationSec: 8, aspectRatio: '9:16' },
    status: 'succeeded',
    error: null,
    estimatedCost: 8,
    actualCost: 8,
    output: { key: 'video', mime: 'video/mp4', durationSec: 8, sizeBytes: 1 },
    providerJobId: null,
    createdAt: now,
    startedAt: now,
    finishedAt: new Date('2026-12-17T10:02:00.000Z'),
  });

  const state: Harness = {
    app: null as unknown as FastifyInstance,
    versions: [],
    generations: [generation],
    project,
    calls: [],
    llm: { ok: true, body: { data: [{ id: 'prompt-writer', owned_by: 'combo' }, { id: 'claude-sonnet-4-5' }] } },
    adjust: vi.fn(async () => ({ balance: 120, ledger: { _id: 'l' } })),
    active: new Set<string>(),
    activeAnswers: [],
  };

  const repos = {
    collections: {},
    workspaceVersions: {
      async insert(input: { path: string; backupPath: string }) {
        const doc: WorkspaceVersion = {
          _id: `v-${state.versions.length + 1}`,
          path: input.path,
          backupPath: input.backupPath,
          createdAt: new Date('2026-12-17T10:00:00.000Z'),
        };
        state.versions.push(doc);
        return doc;
      },
      async listByPath(path: string) {
        return state.versions.filter((v) => v.path === path).reverse();
      },
      async deleteByTemplate(slug: string) {
        const keep = state.versions.filter((v) => !v.path.startsWith(`templates/${slug}/`));
        const removed = state.versions.length - keep.length;
        state.versions.splice(0, state.versions.length, ...keep);
        return removed;
      },
    },
    generations: {
      async list(opts: { limit?: number }) {
        return { items: state.generations, nextCursor: null };
      },
      async get(id: string) {
        return state.generations.find((g) => g._id === id) ?? null;
      },
    },
    projects: {
      async hasActiveForTemplate(slug: string) {
        return state.activeAnswers.length > 0 ? state.activeAnswers.shift()! : state.active.has(slug);
      },
      async get(id: string) {
        return id === project._id ? project : null;
      },
      async getOrThrow(id: string) {
        if (id !== project._id) throw new Error('missing');
        return project;
      },
    },
    messages: {
      async listByProject() {
        return [
          { _id: 'm1', projectId: project._id, role: 'user', text: 'ghi chú', runId: null, createdAt: now },
        ];
      },
    },
    users: {
      async list() {
        return [
          { _id: 'user-1', email: 'mai@example.com', name: 'Mai', creditAccountId: 'user:user-1' },
          // No wallet yet: must be left out, not break the list.
          { _id: 'user-2', email: 'long@example.com', name: 'Long', creditAccountId: 'user:user-2' },
        ];
      },
      async getById(id: string) {
        return id === 'user-1'
          ? { _id: 'user-1', email: 'mai@example.com', name: 'Mai', creditAccountId: 'user:user-1' }
          : null;
      },
    },
    credit: {
      adjust: state.adjust,
      async getAccount(accountId: string) {
        return accountId === 'user:user-1' ? { _id: accountId, balance: 80 } : null;
      },
    },
  };

  // The route plugin builds the service with the global fetch (9router proxy).
  vi.stubGlobal('fetch', async (url: string | URL | Request, init?: RequestInit) => {
    state.calls.push({
      url: String(url),
      headers: (init?.headers ?? {}) as Record<string, string>,
    });
    return {
      ok: state.llm.ok,
      status: state.llm.ok ? 200 : 503,
      json: async () => state.llm.body,
    } as Response;
  });

  const ctx = {
    config: {
      WEB_ORIGIN: 'http://localhost:3000',
      // T-933: these tests exercise the routes, not the login (see auth/auth.test.ts).
      AUTH_REQUIRED: false,
      SERVICE_TOKEN: 'test-token',
      ROUTER_INTERNAL_URL: 'http://llm-router:20128',
      ROUTER_API_KEY: 'router-key',
      VIDEO_LIMITS: {},
      RATE_VIDEO_CONCURRENCY: 1,
      RATE_VIDEO_PER_MIN: 10,
    },
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn(), fatal: vi.fn() },
    db: { command: vi.fn() },
    redis: { ping: vi.fn() },
    repos,
    storage: {},
    workspace: createWorkspace(root),
    queues: { agentRun: { add: vi.fn() }, mediaVideo: { forModel: () => ({ add: vi.fn() }) } },
  } as unknown as ApiContext;

  state.app = createServer(ctx);
  return state;
}

const openApps: FastifyInstance[] = [];
afterEach(async () => {
  await Promise.all(openApps.splice(0).map((app) => app.close()));
  vi.unstubAllGlobals();
});

function makeApp(): Harness {
  const state = harness();
  openApps.push(state.app);
  return state;
}

async function backupDirs(): Promise<string[]> {
  try {
    return await readdir(join(root, '.versions'));
  } catch {
    return [];
  }
}

// --- tests ----------------------------------------------------------------------------

describe('path traversal is blocked', () => {
  it('rejects `..`, absolute paths, backslashes and non-whitelisted extensions', async () => {
    const { app } = makeApp();
    const paths = [
      '../outside.md',
      'templates/../../etc/passwd.md',
      '/etc/passwd.md',
      'C:/secret.md',
      'templates\\counter-promo\\template.json',
      'templates/counter-promo/template.txt',
    ];
    for (const path of paths) {
      for (const method of ['GET', 'PUT', 'DELETE'] as const) {
        const res = await app.inject({
          method,
          url: `/api/admin/files?path=${encodeURIComponent(path)}`,
          ...(method === 'PUT' ? { payload: { content: 'x' } } : {}),
        });
        expect(res.statusCode).toBe(400);
        expect(res.json().error.code).toBe('INVALID_PARAMS');
      }
    }
    expect(await backupDirs()).toEqual([]);
  });

  it('never writes into .versions/ and rejects backups of other files on restore', async () => {
    const { app } = makeApp();
    const write = await app.inject({
      method: 'PUT',
      url: `/api/admin/files?path=${encodeURIComponent('.versions/2026/x.md')}`,
      payload: { content: 'nope' },
    });
    expect(write.statusCode).toBe(400);

    const restore = await app.inject({
      method: 'POST',
      url: '/api/admin/files/restore',
      payload: { path: 'rules/abbott-content.md', backupPath: '.versions/x/templates/counter-promo/instructions.md' },
    });
    expect(restore.statusCode).toBe(400);

    const outside = await app.inject({
      method: 'POST',
      url: '/api/admin/files/restore',
      payload: { path: 'rules/abbott-content.md', backupPath: 'rules/abbott-content.md' },
    });
    expect(outside.statusCode).toBe(400);
  });
});

describe('PUT template.json', () => {
  it('422 TEMPLATE_INVALID on a bad schema, writes nothing and creates no backup', async () => {
    const { app, versions } = makeApp();
    const before = await readFile(join(root, 'templates', 'counter-promo', 'template.json'), 'utf8');

    const cases: unknown[] = [
      { ...templateJson(), name: '' },
      { ...templateJson(), video: { provider: 'gemini', model: 'nope', params: { durationSec: 8 } } },
      { ...templateJson(), video: { provider: 'gemini', model: 'gemini-omni-1.1-flash', params: { durationSec: 30 } } },
      { ...templateJson(), slug: 'other-slug' },
      { ...templateJson(), instructionsFile: 'missing.md' },
      { ...templateJson(), rules: ['missing.md'] },
    ];
    for (const body of cases) {
      const res = await app.inject({
        method: 'PUT',
        url: `/api/admin/files?path=${encodeURIComponent('templates/counter-promo/template.json')}`,
        payload: { content: JSON.stringify(body) },
      });
      expect(res.statusCode).toBe(422);
      expect(res.json().error.code).toBe('TEMPLATE_INVALID');
      expect(res.json().error.errors.length).toBeGreaterThan(0);
    }

    // Non-JSON body is a 422 too, not a 500.
    const bad = await app.inject({
      method: 'PUT',
      url: `/api/admin/files?path=${encodeURIComponent('templates/counter-promo/template.json')}`,
      payload: { content: '{ not json' },
    });
    expect(bad.statusCode).toBe(422);

    expect(await readFile(join(root, 'templates', 'counter-promo', 'template.json'), 'utf8')).toBe(before);
    expect(await backupDirs()).toEqual([]);
    expect(versions).toEqual([]);
  });

  it('validates config/agent.json the same way', async () => {
    const { app } = makeApp();
    const res = await app.inject({
      method: 'PUT',
      url: `/api/admin/files?path=${encodeURIComponent('config/agent.json')}`,
      payload: { content: JSON.stringify({ maxTurns: 3 }) },
    });
    expect(res.statusCode).toBe(422);
    expect(res.json().error.errors.some((e: string) => e.includes('defaultModel'))).toBe(true);
  });

  it('backs up the current content before writing and reports the backup path', async () => {
    const { app, versions } = makeApp();
    const before = await readFile(join(root, 'templates', 'counter-promo', 'template.json'), 'utf8');
    const next = { ...templateJson(), name: 'Tên mới' };

    const res = await app.inject({
      method: 'PUT',
      url: `/api/admin/files?path=${encodeURIComponent('templates/counter-promo/template.json')}`,
      payload: { content: JSON.stringify(next) },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.path).toBe('templates/counter-promo/template.json');
    expect(body.backupPath).toMatch(/^\.versions\/.+\/templates\/counter-promo\/template\.json$/);

    // Backup holds the OLD bytes; the live file holds the new ones.
    expect(await readFile(join(root, body.backupPath), 'utf8')).toBe(before);
    expect(JSON.parse(await readFile(join(root, 'templates', 'counter-promo', 'template.json'), 'utf8')).name).toBe(
      'Tên mới',
    );
    expect(versions).toHaveLength(1);
    expect(versions[0]).toMatchObject({ path: 'templates/counter-promo/template.json', backupPath: body.backupPath });
  });

  it('accepts the web editor\'s `<slug>/<file>` form as `templates/<slug>/<file>`', async () => {
    const { app } = makeApp();
    // T-043 sends template paths without the `templates/` prefix (out of T-017 scope to fix).
    const read = await app.inject({
      method: 'GET',
      url: `/api/admin/files?path=${encodeURIComponent('empty/instructions.md')}`,
    });
    expect(read.statusCode).toBe(404); // the file does not exist yet
    expect(read.json().error.code).toBe('NOT_FOUND');

    const write = await app.inject({
      method: 'PUT',
      url: `/api/admin/files?path=${encodeURIComponent('empty/instructions.md')}`,
      payload: { content: '# Từ web\n' },
    });
    expect(write.statusCode).toBe(200);
    expect(write.json().path).toBe('templates/empty/instructions.md');
    expect(await readFile(join(root, 'templates', 'empty', 'instructions.md'), 'utf8')).toBe('# Từ web\n');

    // An unknown first segment is NOT rewritten: it stays a 404, not a silent template write.
    const unknown = await app.inject({
      method: 'GET',
      url: `/api/admin/files?path=${encodeURIComponent('khong-co/instructions.md')}`,
    });
    expect(unknown.statusCode).toBe(404);
  });

  it('a first write of a new file succeeds without a backup', async () => {
    const { app } = makeApp();
    const res = await app.inject({
      method: 'PUT',
      url: `/api/admin/files?path=${encodeURIComponent('rules/new-rule.md')}`,
      payload: { content: '# New\n' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().backupPath).toBe('');
    expect(await readFile(join(root, 'rules', 'new-rule.md'), 'utf8')).toBe('# New\n');
  });
});

describe('files read/write/delete/history/restore', () => {
  it('reads text and streams images, rejects unknown files', async () => {
    const { app } = makeApp();
    const text = await app.inject({
      method: 'GET',
      url: `/api/admin/files?path=${encodeURIComponent('templates/counter-promo/instructions.md')}`,
    });
    expect(ReadFileResSchema.parse(text.json())).toMatchObject({ content: '# Hướng dẫn\n' });

    const image = await app.inject({
      method: 'GET',
      url: `/api/admin/files?path=${encodeURIComponent('templates/counter-promo/cover.jpg')}`,
    });
    expect(image.statusCode).toBe(200);
    expect(image.headers['content-type']).toBe('image/jpeg');
    expect(image.rawPayload.equals(COVER_BYTES)).toBe(true);

    const missing = await app.inject({
      method: 'GET',
      url: `/api/admin/files?path=${encodeURIComponent('rules/nope.md')}`,
    });
    expect(missing.statusCode).toBe(404);
  });

  it('uploads a cover via multipart and rejects a mime that does not match the name', async () => {
    const { app, versions } = makeApp();
    const boundary = '----ugc-admin-boundary';
    const payload = Buffer.concat([
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="cover.png"\r\nContent-Type: image/png\r\n\r\n`,
      ),
      PNG_BYTES,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);
    // `templates/empty` is a throwaway folder: a cover write here cannot pollute other cases.
    const res = await app.inject({
      method: 'PUT',
      url: `/api/admin/files?path=${encodeURIComponent('templates/empty/cover.png')}`,
      payload,
      headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
    });
    expect(res.statusCode).toBe(200);
    expect((await readFile(join(root, 'templates', 'empty', 'cover.png'))).equals(PNG_BYTES)).toBe(true);

    const mismatch = await app.inject({
      method: 'PUT',
      url: `/api/admin/files?path=${encodeURIComponent('templates/empty/cover.webp')}`,
      payload,
      headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
    });
    expect(mismatch.statusCode).toBe(400);
    // A brand-new file has nothing to back up, so no version row is recorded.
    expect(versions).toEqual([]);
  });

  it('uploads a template preview video (mp4), streams it with Range, and rejects a mismatched mime', async () => {
    const { app } = makeApp();
    const boundary = '----ugc-admin-boundary';
    const VIDEO_BYTES = Buffer.from('0123456789abcdefghij');
    const body = (mime: string) =>
      Buffer.concat([
        Buffer.from(
          `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="preview.mp4"\r\nContent-Type: ${mime}\r\n\r\n`,
        ),
        VIDEO_BYTES,
        Buffer.from(`\r\n--${boundary}--\r\n`),
      ]);
    const headers = { 'content-type': `multipart/form-data; boundary=${boundary}` };
    const url = `/api/admin/files?path=${encodeURIComponent('templates/empty/preview.mp4')}`;

    const ok = await app.inject({ method: 'PUT', url, payload: body('video/mp4'), headers });
    expect(ok.statusCode).toBe(200);
    expect((await readFile(join(root, 'templates', 'empty', 'preview.mp4'))).equals(VIDEO_BYTES)).toBe(true);

    const ranged = await app.inject({ method: 'GET', url, headers: { range: 'bytes=0-4' } });
    expect(ranged.statusCode).toBe(206);
    expect(ranged.headers['content-type']).toBe('video/mp4');
    expect(ranged.rawPayload.toString()).toBe('01234');

    // image mime on a video name, and a video mime on an image name, are both refused
    const mismatch = await app.inject({ method: 'PUT', url, payload: body('image/png'), headers });
    expect(mismatch.statusCode).toBe(400);
    const wrongName = await app.inject({
      method: 'PUT',
      url: `/api/admin/files?path=${encodeURIComponent('templates/empty/cover.png')}`,
      payload: body('video/mp4'),
      headers,
    });
    expect(wrongName.statusCode).toBe(400);

    // the preview is deletable (after a backup), like a cover
    const del = await app.inject({ method: 'DELETE', url });
    expect(del.statusCode).toBe(200);
    expect(del.json().backupPath).not.toBe('');
  });

  it('deletes only skills, rules and covers, always after a backup', async () => {
    const { app, versions } = makeApp();
    for (const path of ['templates/counter-promo/template.json', 'templates/counter-promo/instructions.md', 'config/agent.json']) {
      const res = await app.inject({
        method: 'DELETE',
        url: `/api/admin/files?path=${encodeURIComponent(path)}`,
      });
      expect(res.statusCode).toBe(400);
    }

    // A throwaway rule: abbott-content.md is shared by the other cases in this file.
    await writeFile(join(root, 'rules', 'temp-rule.md'), '# Rule\n');
    const rule = await app.inject({
      method: 'DELETE',
      url: `/api/admin/files?path=${encodeURIComponent('rules/temp-rule.md')}`,
    });
    expect(rule.statusCode).toBe(200);
    expect(rule.json().backupPath).not.toBe('');
    expect(await readFile(join(root, rule.json().backupPath), 'utf8')).toBe('# Rule\n');
    expect(versions.map((v) => v.path)).toEqual(['rules/temp-rule.md']);
    await expect(readFile(join(root, 'rules', 'temp-rule.md'))).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('tree skips .versions, history is newest first, restore puts back the exact bytes', async () => {
    const { app } = makeApp();
    const path = 'templates/counter-promo/instructions.md';
    const original = await readFile(join(root, path), 'utf8');

    const first = await app.inject({
      method: 'PUT',
      url: `/api/admin/files?path=${encodeURIComponent(path)}`,
      payload: { content: '# v2\n' },
    });
    const second = await app.inject({
      method: 'PUT',
      url: `/api/admin/files?path=${encodeURIComponent(path)}`,
      payload: { content: '# v3\n' },
    });
    expect(first.statusCode).toBe(200);
    expect(second.statusCode).toBe(200);
    expect(first.json().backupPath).not.toBe(second.json().backupPath);

    const history = FileHistoryResSchema.parse(
      (
        await app.inject({
          method: 'GET',
          url: `/api/admin/files/history?path=${encodeURIComponent(path)}`,
        })
      ).json(),
    );
    expect(history.versions.map((v) => v.backupPath)).toEqual([
      second.json().backupPath,
      first.json().backupPath,
    ]);

    // Restore v2 (the first backup): the live file becomes the original again.
    const restored = await app.inject({
      method: 'POST',
      url: '/api/admin/files/restore',
      payload: { path, backupPath: first.json().backupPath },
    });
    expect(restored.statusCode).toBe(200);
    expect(await readFile(join(root, path), 'utf8')).toBe(original);
    // Restore backed up what it replaced (v3), so nothing is lost.
    expect(await readFile(join(root, restored.json().backupPath), 'utf8')).toBe('# v3\n');

    const tree = (
      await app.inject({ method: 'GET', url: '/api/admin/files/tree' })
    ).json().tree as { path: string; type: string }[];
    expect(tree.some((e) => e.path.includes('.versions'))).toBe(false);
    expect(tree).toContainEqual({ path: 'templates', type: 'dir' });
    expect(tree).toContainEqual({ path: 'templates/counter-promo/template.json', type: 'file' });
  });
});

describe('folder operations (T-905)', () => {
  it('mkdir creates nested folders under a writable root only', async () => {
    const { app } = makeApp();
    const ok = await app.inject({
      method: 'POST',
      url: '/api/admin/files/mkdir',
      payload: { path: 'rules/team-a/notes' },
    });
    expect(ok.statusCode).toBe(201);
    expect(ok.json().path).toBe('rules/team-a/notes');
    expect((await readdir(join(root, 'rules', 'team-a'))).includes('notes')).toBe(true);

    const again = await app.inject({
      method: 'POST',
      url: '/api/admin/files/mkdir',
      payload: { path: 'rules/team-a/notes' },
    });
    expect(again.statusCode).toBe(400);

    for (const path of ['../evil', '/etc/evil', 'other/place', '.versions/x', 'rules/../../evil']) {
      const res = await app.inject({ method: 'POST', url: '/api/admin/files/mkdir', payload: { path } });
      expect(res.statusCode).toBe(400);
    }
  });

  it('rename moves a file, backs it up, and refuses protected targets and collisions', async () => {
    const { app, versions } = makeApp();
    await writeFile(join(root, 'rules', 'temp-rename.md'), '# Move me\n');

    const ok = await app.inject({
      method: 'POST',
      url: '/api/admin/files/rename',
      payload: { path: 'rules/temp-rename.md', newPath: 'rules/team-a/temp-renamed.md' },
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.json()).toEqual({ path: 'rules/temp-rename.md', newPath: 'rules/team-a/temp-renamed.md' });
    expect(await readFile(join(root, 'rules', 'team-a', 'temp-renamed.md'), 'utf8')).toBe('# Move me\n');
    await expect(readFile(join(root, 'rules', 'temp-rename.md'))).rejects.toMatchObject({ code: 'ENOENT' });
    // The pre-rename content is in history.
    expect(versions.map((v) => v.path)).toContain('rules/temp-rename.md');

    // Destination exists.
    const clash = await app.inject({
      method: 'POST',
      url: '/api/admin/files/rename',
      payload: { path: 'rules/team-a/temp-renamed.md', newPath: 'rules/abbott-content.md' },
    });
    expect(clash.statusCode).toBe(400);

    // Required files and template folders may not be renamed.
    for (const [path, newPath] of [
      ['templates/counter-promo/template.json', 'templates/counter-promo/t.json'],
      ['templates/counter-promo/instructions.md', 'templates/counter-promo/guide.md'],
      ['config/agent.json', 'config/agent2.json'],
      ['templates/counter-promo', 'templates/counter-copy'],
    ]) {
      const res = await app.inject({ method: 'POST', url: '/api/admin/files/rename', payload: { path, newPath } });
      expect(res.statusCode).toBe(400);
    }

    // Missing source, unsafe paths.
    const missing = await app.inject({
      method: 'POST',
      url: '/api/admin/files/rename',
      payload: { path: 'rules/nope.md', newPath: 'rules/nope2.md' },
    });
    expect(missing.statusCode).toBe(404);
    const escape = await app.inject({
      method: 'POST',
      url: '/api/admin/files/rename',
      payload: { path: 'rules/temp-rename.md', newPath: '../escape.md' },
    });
    expect(escape.statusCode).toBe(400);
  });

  it('deletes an empty non-protected folder, never a template folder or a filled one', async () => {
    const { app } = makeApp();
    await mkdir(join(root, 'rules', 'empty-folder'), { recursive: true });

    const ok = await app.inject({
      method: 'DELETE',
      url: `/api/admin/files?path=${encodeURIComponent('rules/empty-folder')}`,
    });
    expect(ok.statusCode).toBe(200);
    await expect(readFile(join(root, 'rules', 'empty-folder'))).rejects.toMatchObject({ code: 'ENOENT' });

    // Non-empty and protected folders.
    for (const path of ['templates/counter-promo', 'rules', 'config', '.claude/skills/video-prompt-writing']) {
      const res = await app.inject({
        method: 'DELETE',
        url: `/api/admin/files?path=${encodeURIComponent(path)}`,
      });
      expect(res.statusCode).toBe(400);
    }

    // A folder created by the admin can be removed once emptied.
    await mkdir(join(root, 'rules', 'drafts'), { recursive: true });
    await writeFile(join(root, 'rules', 'drafts', 'x.md'), '# x\n');
    const filled = await app.inject({
      method: 'DELETE',
      url: `/api/admin/files?path=${encodeURIComponent('rules/drafts')}`,
    });
    expect(filled.statusCode).toBe(400);
    await rm(join(root, 'rules', 'drafts', 'x.md'));
    const emptied = await app.inject({
      method: 'DELETE',
      url: `/api/admin/files?path=${encodeURIComponent('rules/drafts')}`,
    });
    expect(emptied.statusCode).toBe(200);
  });
});

describe('templates', () => {
  it('lists valid and invalid folders, with version and errors', async () => {
    const { app } = makeApp();
    const body = ListAdminTemplatesResSchema.parse(
      (await app.inject({ method: 'GET', url: '/api/admin/templates' })).json(),
    );
    const bySlug = new Map(body.templates.map((t) => [t.slug, t]));
    expect(bySlug.get('counter-promo')).toMatchObject({ valid: true, errors: [] });
    expect(bySlug.get('broken')).toMatchObject({ valid: false });
    expect(bySlug.get('broken')?.errors.length).toBeGreaterThan(0);
  });

  it('creates from the starter, copies a template, and 409s on a duplicate slug', async () => {
    const { app } = makeApp();
    const created = await app.inject({
      method: 'POST',
      url: '/api/admin/templates',
      payload: { slug: 'khuyen-mai-tet', name: 'Khuyến mãi Tết' },
    });
    expect(created.statusCode).toBe(201);
    const starter = CreateTemplateResSchema.parse(created.json()).template;
    expect(starter).toMatchObject({
      slug: 'khuyen-mai-tet',
      video: { provider: 'gemini', model: 'gemini-omni-1.1-flash' },
    });
    expect(await readFile(join(root, 'templates', 'khuyen-mai-tet', 'instructions.md'), 'utf8')).toContain(
      '# Hướng dẫn',
    );

    const copied = await app.inject({
      method: 'POST',
      url: '/api/admin/templates',
      payload: { slug: 'ban-sao', name: 'Bản sao', copyFrom: 'counter-promo' },
    });
    expect(copied.statusCode).toBe(201);
    expect(CreateTemplateResSchema.parse(copied.json()).template).toMatchObject({
      slug: 'ban-sao',
      rules: ['abbott-content.md'],
    });
    expect(await readFile(join(root, 'templates', 'ban-sao', 'instructions.md'), 'utf8')).toBe('# Hướng dẫn\n');
    expect(await readFile(join(root, 'templates', 'ban-sao', 'cover.jpg'))).toEqual(COVER_BYTES);

    const duplicate = await app.inject({
      method: 'POST',
      url: '/api/admin/templates',
      payload: { slug: 'counter-promo', name: 'Trùng' },
    });
    expect(duplicate.statusCode).toBe(409);

    const unknownCopy = await app.inject({
      method: 'POST',
      url: '/api/admin/templates',
      payload: { slug: 'moi', name: 'Mới', copyFrom: 'khong-co' },
    });
    expect(unknownCopy.statusCode).toBe(404);
    await expect(readdir(join(root, 'templates', 'moi'))).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('lists the files of a template folder, and of a plain work_space folder', async () => {
    const { app } = makeApp();
    const res = await app.inject({ method: 'GET', url: '/api/admin/templates/counter-promo/files' });
    expect(res.statusCode).toBe(200);
    expect(res.json().files.map((f: { path: string }) => f.path)).toEqual([
      'cover.jpg',
      'instructions.md',
      'template.json',
    ]);

    // The file editor expands `rules` / `.claude/skills` through the same endpoint.
    const rules = await app.inject({ method: 'GET', url: '/api/admin/templates/rules/files' });
    expect(rules.statusCode).toBe(200);
    expect(rules.json().files.map((f: { path: string }) => f.path)).toContain('abbott-content.md');

    for (const bad of ['..', 'templates/../..', 'nope']) {
      const missing = await app.inject({
        method: 'GET',
        url: `/api/admin/templates/${encodeURIComponent(bad)}/files`,
      });
      expect([400, 404]).toContain(missing.statusCode);
    }
  });
});

describe('models, generations, credit', () => {
  it('proxies 9router /v1/models with the bearer key and maps a router failure to 502', async () => {
    const { app, calls, llm } = makeApp();
    const res = await app.inject({ method: 'GET', url: '/api/admin/llm-models' });
    expect(res.statusCode).toBe(200);
    expect(ListLlmModelsResSchema.parse(res.json()).models).toEqual([
      { id: 'prompt-writer', ownedBy: 'combo' },
      { id: 'claude-sonnet-4-5' },
    ]);
    expect(calls[0]?.url).toBe('http://llm-router:20128/v1/models');
    expect(calls[0]?.headers.authorization).toBe('Bearer router-key');

    llm.ok = false;
    const failed = await app.inject({ method: 'GET', url: '/api/admin/llm-models' });
    expect(failed.statusCode).toBe(502);
    expect(failed.json().error.code).toBe('PROVIDER_ERROR');
  });

  it('lists video models with configured flag', async () => {
    const { app } = makeApp();
    const res = await app.inject({ method: 'GET', url: '/api/admin/video-models' });
    expect(res.statusCode).toBe(200);
    const models = ListVideoModelsResSchema.parse(res.json()).models;
    // Adapters without env keys still list their models, flagged `configured: false`.
    expect(models.length).toBeGreaterThan(0);
    expect(models[0]).toMatchObject({ provider: expect.any(String), configured: expect.any(Boolean) });
    // Catalog metadata is exposed: Happy Wan limits/pricing and Tein MAGI-2 availability.
    const happy = models.find((m) => m.model === 'alibaba/happy-wan/reference-to-video');
    expect(happy).toMatchObject({
      prompt: { maxChars: 25_000 },
      pricing: { provider: { rates: expect.any(Array) } },
    });
    expect(models.find((m) => m.provider === 'tein')).toMatchObject({
      model: 'magi-2',
      available: true,
      configured: false,
    });
    // T-921: documented limits + what the workers really run at (Tein MAGI-2: 10 / 60 -> 9 / 59).
    expect(models.find((m) => m.provider === 'tein')).toMatchObject({
      limits: { concurrency: 10, perMin: 60, scope: 'account', verified: true },
      effectiveLimits: { concurrency: 9, perMin: 59, source: { concurrency: 'catalog', perMin: 'catalog' } },
    });
    expect(happy?.effectiveLimits).toMatchObject({ concurrency: 1, perMin: 10, source: { concurrency: 'default' } });
  });

  it('lists generations with resolved reference slots and returns the detail', async () => {
    const { app, generations } = makeApp();
    const list = ListGenerationsResSchema.parse(
      (await app.inject({ method: 'GET', url: '/api/admin/generations?limit=10' })).json(),
    );
    expect(list.items).toHaveLength(1);
    expect(list.items[0]).toMatchObject({
      id: generations[0]!._id,
      referenceImages: [
        {
          id: '22222222-2222-4222-8222-222222222222',
          slot: 'product',
          url: `/api/projects/${generations[0]!.projectId}/images/22222222-2222-4222-8222-222222222222`,
        },
      ],
      videoUrl: `/api/projects/${generations[0]!.projectId}/video`,
      durationMs: 120_000,
    });

    const detail = GenerationDetailDtoSchema.parse(
      (await app.inject({ method: 'GET', url: `/api/admin/generations/${generations[0]!._id}` })).json(),
    );
    expect(detail.inputValues).toEqual({ storeName: 'Shop sữa' });
    expect(detail.messages[0]).toMatchObject({ role: 'user', text: 'ghi chú' });

    const missing = await app.inject({ method: 'GET', url: '/api/admin/generations/nope' });
    expect(missing.statusCode).toBe(404);
  });

  it('adjusts credit through the repository (positive and negative)', async () => {
    const { app, adjust } = makeApp();
    const res = await app.inject({
      method: 'POST',
      url: '/api/admin/credit/adjust',
      payload: { accountId: 'default', amount: 20, note: 'nạp thử' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ balance: 120 });
    expect(adjust).toHaveBeenCalledWith(20, { accountId: 'default', note: 'nạp thử' });

    const zero = await app.inject({
      method: 'POST',
      url: '/api/admin/credit/adjust',
      payload: { accountId: 'default', amount: 0, note: 'x' },
    });
    expect(zero.statusCode).toBe(400);
  });

  it('lists users and adds only positive whole-number credit to the selected wallet', async () => {
    const { app, adjust } = makeApp();
    const users = await app.inject({ method: 'GET', url: '/api/admin/credit/users' });
    expect(users.statusCode).toBe(200);
    expect(users.json()).toEqual({
      users: [{ id: 'user-1', email: 'mai@example.com', name: 'Mai', accountId: 'user:user-1', balance: 80 }],
    });

    const added = await app.inject({
      method: 'POST',
      url: '/api/admin/credit/add',
      payload: { userId: 'user-1', amount: 25, note: 'Tặng thêm' },
    });
    expect(added.statusCode).toBe(200);
    expect(added.json()).toEqual({ userId: 'user-1', accountId: 'user:user-1', balance: 120 });
    expect(adjust).toHaveBeenCalledWith(25, { accountId: 'user:user-1', note: 'Tặng thêm' });

    const invalid = await app.inject({
      method: 'POST',
      url: '/api/admin/credit/add',
      payload: { userId: 'user-1', amount: 1.5, note: '' },
    });
    expect(invalid.statusCode).toBe(400);

    const missing = await app.inject({
      method: 'POST',
      url: '/api/admin/credit/add',
      payload: { userId: 'missing', amount: 10, note: '' },
    });
    expect(missing.statusCode).toBe(404);
  });
});

// --- T-916: delete template ---------------------------------------------------------------

describe('DELETE /api/admin/templates/:slug (T-916)', () => {
  const tmpSlugs = ['tmp-t916-a', 'tmp-t916-a-b', 'tmp-t916-busy', 'tmp-t916-race'];

  afterEach(async () => {
    for (const slug of tmpSlugs) {
      await rm(join(root, 'templates', slug), { recursive: true, force: true });
      // Backups a test left behind (a test that does not delete its template).
      for (const stamp of await backupDirs()) {
        await rm(join(root, '.versions', stamp, 'templates', slug), { recursive: true, force: true });
      }
    }
    const templatesDir = join(root, 'templates');
    for (const name of await readdir(templatesDir)) {
      if (name.startsWith('.trash-')) await rm(join(templatesDir, name), { recursive: true, force: true });
    }
  });

  async function pathExists(path: string): Promise<boolean> {
    try {
      await readdir(path);
      return true;
    } catch {
      try {
        await readFile(path);
        return true;
      } catch {
        return false;
      }
    }
  }

  async function put(app: FastifyInstance, path: string, content: string): Promise<void> {
    const res = await app.inject({
      method: 'PUT',
      url: `/api/admin/files?path=${encodeURIComponent(path)}`,
      payload: { content },
    });
    expect(res.statusCode).toBe(200);
  }

  /** Template from counter-promo + extra files + 4 saves (3 instructions, 1 template.json) = 4 backups. */
  async function seed(app: FastifyInstance, slug: string): Promise<void> {
    const created = await app.inject({
      method: 'POST',
      url: '/api/admin/templates',
      payload: { slug, name: `Tạm ${slug}`, copyFrom: 'counter-promo' },
    });
    expect(created.statusCode).toBe(201);
    await writeFile(join(root, 'templates', slug, 'preview.mp4'), Buffer.from('mp4'));
    await writeFile(join(root, 'templates', slug, 'product.jpg'), PNG_BYTES);
    await writeFile(join(root, 'templates', slug, 'notes.txt'), 'x');
    for (let i = 0; i < 3; i += 1) await put(app, `templates/${slug}/instructions.md`, `# v${i}\n`);
    const json = JSON.parse(await readFile(join(root, 'templates', slug, 'template.json'), 'utf8')) as {
      name: string;
    };
    await put(app, `templates/${slug}/template.json`, JSON.stringify({ ...json, name: 'Đổi tên' }));
  }

  /** `.versions/<stamp>/templates/<slug>/**` files on disk. */
  async function backupFiles(slug: string): Promise<string[]> {
    const out: string[] = [];
    for (const stamp of await backupDirs()) {
      const dir = join(root, '.versions', stamp, 'templates', slug);
      try {
        for (const name of await readdir(dir)) out.push(`${stamp}/${name}`);
      } catch {
        // no backup of this slug in this stamp
      }
    }
    return out;
  }

  function del(app: FastifyInstance, slug: string, body?: unknown) {
    return app.inject({
      method: 'DELETE',
      url: `/api/admin/templates/${encodeURIComponent(slug)}`,
      ...(body === undefined ? {} : { payload: body as Record<string, unknown> }),
    });
  }

  it('removes the folder, every backup file and every workspace_versions row of that slug only', async () => {
    const { app, versions } = makeApp();
    const baselineStamps = await backupDirs();
    await seed(app, 'tmp-t916-a');
    await seed(app, 'tmp-t916-a-b'); // shares the `tmp-t916-a` prefix: must survive
    expect(await backupFiles('tmp-t916-a')).toHaveLength(4);
    expect(await backupFiles('tmp-t916-a-b')).toHaveLength(4);
    const counterBefore = await readFile(join(root, 'templates', 'counter-promo', 'template.json'), 'utf8');

    const res = await del(app, 'tmp-t916-a', { confirmSlug: 'tmp-t916-a' });
    expect(res.statusCode).toBe(200);
    expect(DeleteTemplateResSchema.parse(res.json())).toEqual({
      slug: 'tmp-t916-a',
      removedFiles: 6, // template.json, instructions.md, cover.jpg, preview.mp4, product.jpg, notes.txt
      removedBackups: 4,
      sharedRefs: { skills: ['video-prompt-writing'], rules: ['abbott-content.md'] },
    });

    // Folder + holding folder + backups + rows of the slug are gone.
    expect(await pathExists(join(root, 'templates', 'tmp-t916-a'))).toBe(false);
    expect((await readdir(join(root, 'templates'))).filter((n) => n.startsWith('.trash-'))).toEqual([]);
    expect(await backupFiles('tmp-t916-a')).toEqual([]);
    expect(versions.filter((v) => v.path.startsWith('templates/tmp-t916-a/'))).toEqual([]);
    expect(
      (await app.inject({ method: 'GET', url: '/api/admin/files/history?path=templates/tmp-t916-a/template.json' }))
        .json().versions,
    ).toEqual([]);

    // Neighbours untouched: prefix-sharing template, counter-promo, shared skill/rule/config.
    expect(await readdir(join(root, 'templates', 'tmp-t916-a-b'))).toHaveLength(6);
    expect(await backupFiles('tmp-t916-a-b')).toHaveLength(4);
    expect(versions.filter((v) => v.path.startsWith('templates/tmp-t916-a-b/'))).toHaveLength(4);
    expect(await readFile(join(root, 'templates', 'counter-promo', 'template.json'), 'utf8')).toBe(counterBefore);
    expect(await readFile(join(root, 'rules', 'abbott-content.md'), 'utf8')).toBe('# Rule\n');
    expect(await readFile(join(root, '.claude', 'skills', 'video-prompt-writing', 'SKILL.md'), 'utf8')).toBe('# Skill\n');
    expect(await readFile(join(root, 'config', 'agent.json'), 'utf8')).toContain('prompt-writer');

    // Listings drop it at once; the neighbour stays.
    const slugs = ListAdminTemplatesResSchema.parse(
      (await app.inject({ method: 'GET', url: '/api/admin/templates' })).json(),
    ).templates.map((t) => t.slug);
    expect(slugs).not.toContain('tmp-t916-a');
    expect(slugs).toContain('tmp-t916-a-b');
    const publicSlugs = (
      (await app.inject({ method: 'GET', url: '/api/templates' })).json() as { templates: { slug: string }[] }
    ).templates.map((t) => t.slug);
    expect(publicSlugs).not.toContain('tmp-t916-a');

    // Deleting again is a 404, not a second success.
    expect((await del(app, 'tmp-t916-a', { confirmSlug: 'tmp-t916-a' })).statusCode).toBe(404);

    // Clean the neighbour too, and the emptied stamp folders go with it.
    expect((await del(app, 'tmp-t916-a-b', { confirmSlug: 'tmp-t916-a-b' })).statusCode).toBe(200);
    expect(await backupDirs()).toEqual(baselineStamps);
  });

  it('400 when confirmSlug is missing, empty or different; nothing is removed', async () => {
    const { app, versions } = makeApp();
    await seed(app, 'tmp-t916-a');
    const bodies: (unknown | undefined)[] = [
      undefined,
      {},
      { confirmSlug: '' },
      { confirmSlug: 'tmp-t916-A' },
      { confirmSlug: 'counter-promo' },
      { confirmSlug: ' tmp-t916-a' },
      { confirmSlug: 42 },
    ];
    for (const body of bodies) {
      const res = await del(app, 'tmp-t916-a', body);
      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe('INVALID_PARAMS');
    }
    expect(await readdir(join(root, 'templates', 'tmp-t916-a'))).toHaveLength(6);
    expect(await backupFiles('tmp-t916-a')).toHaveLength(4);
    expect(versions).toHaveLength(4);
  });

  it('rejects traversal and malformed slugs without touching anything', async () => {
    const { app } = makeApp();
    const before = await readdir(join(root, 'templates'));
    const slugs = ['..', '../..', '..%2F..', 'templates/counter-promo', '.versions', 'A_B', 'x', '.', 'a b', 'C:'];
    for (const slug of slugs) {
      const res = await app.inject({
        method: 'DELETE',
        url: `/api/admin/templates/${encodeURIComponent(slug)}`,
        payload: { confirmSlug: slug },
      });
      expect([400, 404]).toContain(res.statusCode);
    }
    // Raw (unencoded) traversal in the URL never reaches the handler with a slash-bearing slug.
    for (const url of ['/api/admin/templates/../counter-promo', '/api/admin/templates/%2e%2e']) {
      const res = await app.inject({ method: 'DELETE', url, payload: { confirmSlug: 'counter-promo' } });
      expect(res.statusCode).not.toBe(200);
    }
    expect(await readdir(join(root, 'templates'))).toEqual(before);
    expect(await readFile(join(root, 'templates', 'counter-promo', 'template.json'), 'utf8')).toContain('counter-promo');
    expect(await readFile(join(root, 'rules', 'abbott-content.md'), 'utf8')).toBe('# Rule\n');
  });

  it('404 for an unknown slug (and does not 500)', async () => {
    const { app } = makeApp();
    const res = await del(app, 'tmp-t916-none', { confirmSlug: 'tmp-t916-none' });
    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe('NOT_FOUND');
  });

  it('409 while a project or run of the template is in flight; nothing is removed', async () => {
    const { app, active, versions } = makeApp();
    await seed(app, 'tmp-t916-busy');
    active.add('tmp-t916-busy');

    const res = await del(app, 'tmp-t916-busy', { confirmSlug: 'tmp-t916-busy' });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('PROJECT_LOCKED');
    expect(res.json().error.message).toContain('đang có video chạy');
    expect(await readdir(join(root, 'templates', 'tmp-t916-busy'))).toHaveLength(6);
    expect(await backupFiles('tmp-t916-busy')).toHaveLength(4);
    expect(versions).toHaveLength(4);

    // Once the run is over the same request succeeds.
    active.delete('tmp-t916-busy');
    expect((await del(app, 'tmp-t916-busy', { confirmSlug: 'tmp-t916-busy' })).statusCode).toBe(200);
    expect(await pathExists(join(root, 'templates', 'tmp-t916-busy'))).toBe(false);
  });

  it('puts the folder back (409) when a run starts right after the first check', async () => {
    const { app, activeAnswers, versions } = makeApp();
    await seed(app, 'tmp-t916-race');
    activeAnswers.push(false, true); // first check passes, re-check after the rename fails

    const res = await del(app, 'tmp-t916-race', { confirmSlug: 'tmp-t916-race' });
    expect(res.statusCode).toBe(409);
    expect(await readdir(join(root, 'templates', 'tmp-t916-race'))).toHaveLength(6);
    expect((await readdir(join(root, 'templates'))).filter((n) => n.startsWith('.trash-'))).toEqual([]);
    expect(await backupFiles('tmp-t916-race')).toHaveLength(4);
    expect(versions).toHaveLength(4);
    expect((await del(app, 'tmp-t916-race', { confirmSlug: 'tmp-t916-race' })).statusCode).toBe(200);
  });

  it('retry after a half-finished delete sweeps its holding folder and orphan backups', async () => {
    const { app, versions } = makeApp();
    await seed(app, 'tmp-t916-a');
    await seed(app, 'tmp-t916-a-b');
    // Simulate a delete that renamed the folder and then died: holding folder left, folder gone.
    await rename(join(root, 'templates', 'tmp-t916-a'), join(root, 'templates', '.trash-0123abcd-tmp-t916-a'));
    // Another slug's holding folder must never be swept by this slug.
    await mkdir(join(root, 'templates', '.trash-0123abcd-tmp-t916-a-b'), { recursive: true });
    await writeFile(join(root, 'templates', '.trash-0123abcd-tmp-t916-a-b', 'keep.txt'), 'k');

    const res = await del(app, 'tmp-t916-a', { confirmSlug: 'tmp-t916-a' });
    expect(res.statusCode).toBe(200);
    expect(DeleteTemplateResSchema.parse(res.json())).toMatchObject({ removedFiles: 6, removedBackups: 4 });
    expect(await pathExists(join(root, 'templates', '.trash-0123abcd-tmp-t916-a'))).toBe(false);
    expect(await readFile(join(root, 'templates', '.trash-0123abcd-tmp-t916-a-b', 'keep.txt'), 'utf8')).toBe('k');
    expect(versions.filter((v) => v.path.startsWith('templates/tmp-t916-a/'))).toEqual([]);
    expect(await backupFiles('tmp-t916-a-b')).toHaveLength(4);
    expect((await del(app, 'tmp-t916-a-b', { confirmSlug: 'tmp-t916-a-b' })).statusCode).toBe(200);
  });

  it('works for a template that no longer validates (broken template.json)', async () => {
    const { app } = makeApp();
    await mkdir(join(root, 'templates', 'tmp-t916-a'), { recursive: true });
    await writeFile(join(root, 'templates', 'tmp-t916-a', 'template.json'), '{ not json');
    const res = await del(app, 'tmp-t916-a', { confirmSlug: 'tmp-t916-a' });
    expect(res.statusCode).toBe(200);
    expect(DeleteTemplateResSchema.parse(res.json())).toEqual({
      slug: 'tmp-t916-a',
      removedFiles: 1,
      removedBackups: 0,
      sharedRefs: { skills: [], rules: [] },
    });
  });
});
