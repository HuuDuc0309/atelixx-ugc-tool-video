// T-917: saving a template.json with `fixedReferences` / `select` fields through the admin API
// (contract 01 refines) and reading a fixed image back for the worker. Own temp work_space; no
// Mongo/Redis/MinIO.
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { WorkspaceVersion } from '@ugc/core';
import type { FastifyInstance } from 'fastify';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createServer, type ApiContext } from '../../server.js';
import { createWorkspace } from '../../workspace/index.js';

const fixed = (key: string, file = `ref-${key}.jpg`) => ({
  key,
  file,
  label: `Ảnh ${key}`,
  role: `role of ${key}`,
});

function templateJson(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    slug: 'fixed-demo',
    name: 'Mẫu ảnh cố định',
    inputSchema: {
      textFields: [
        {
          key: 'style',
          label: 'Phong cách',
          type: 'select',
          options: [
            { value: 'warm', label: 'Ấm áp' },
            { value: 'fun', label: 'Vui nhộn' },
          ],
        },
      ],
      imageSlots: [{ key: 'product', label: 'Ảnh sản phẩm', min: 1, max: 2 }],
    },
    fixedReferences: [fixed('size')],
    video: { provider: 'gemini', model: 'gemini-omni-1.1-flash', params: { durationSec: 8 } },
    ...overrides,
  };
}

let root: string;
const apps: FastifyInstance[] = [];

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'ugc-api-fixed-'));
  const dir = join(root, 'templates', 'fixed-demo');
  await mkdir(dir, { recursive: true });
  await mkdir(join(root, 'config'), { recursive: true });
  await writeFile(join(dir, 'instructions.md'), '# Hướng dẫn\n');
  await writeFile(join(dir, 'ref-size.jpg'), Buffer.from('size-bytes'));
  await writeFile(join(dir, 'ref-style.png'), Buffer.from('style-bytes'));
  await writeFile(join(dir, 'template.json'), JSON.stringify(templateJson()));
});

afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

// The admin route validates against the real @ugc/providers catalog (Gemini Omni: 1-6 images).
function makeApp(): FastifyInstance {
  const versions: WorkspaceVersion[] = [];
  const repos = {
    collections: {},
    workspaceVersions: {
      async insert(input: { path: string; backupPath: string }) {
        const doc: WorkspaceVersion = {
          _id: `v-${versions.length + 1}`,
          ...input,
          createdAt: new Date(),
        };
        versions.push(doc);
        return doc;
      },
      async listByPath() {
        return [];
      },
    },
    projects: { async hasActiveForTemplate() { return false; } },
  };
  const ctx = {
    config: {
      WEB_ORIGIN: 'http://localhost:3000',
      // T-933: these tests exercise the routes, not the login (see auth/auth.test.ts).
      AUTH_REQUIRED: false,
      SERVICE_TOKEN: 'test-token',
      ROUTER_INTERNAL_URL: 'http://llm-router:20128',
      ROUTER_API_KEY: 'router-key',
      VIDEO_PRICING: {},
    },
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn(), fatal: vi.fn() },
    db: { command: vi.fn() },
    redis: { ping: vi.fn() },
    repos,
    storage: {},
    workspace: createWorkspace(root),
    queues: { agentRun: { add: vi.fn() }, mediaVideo: { forModel: () => ({ add: vi.fn() }) } },
  } as unknown as ApiContext;
  const app = createServer(ctx);
  apps.push(app);
  return app;
}

const put = (app: FastifyInstance, body: unknown) =>
  app.inject({
    method: 'PUT',
    url: `/api/admin/files?path=${encodeURIComponent('templates/fixed-demo/template.json')}`,
    payload: { content: JSON.stringify(body) },
  });

describe('PUT template.json with fixedReferences / select (real Gemini catalog: max 6 images)', () => {
  it('saves a valid template and lists it with its fixed images and select options', async () => {
    const app = makeApp();
    const res = await put(app, templateJson());
    expect(res.statusCode).toBe(200);
    const list = await app.inject({ method: 'GET', url: '/api/admin/templates' });
    const item = list.json().templates.find((t: { slug: string }) => t.slug === 'fixed-demo');
    expect(item.valid).toBe(true);
    expect(item.fixedReferences).toEqual([fixed('size')]);
    expect(item.inputSchema.textFields[0]).toMatchObject({ type: 'select', options: expect.any(Array) });
  });

  it('422 when a fixed image file is not in the template folder, naming the key', async () => {
    const app = makeApp();
    const res = await put(app, templateJson({ fixedReferences: [fixed('size'), fixed('ghost')] }));
    expect(res.statusCode).toBe(422);
    expect(res.json().error.code).toBe('TEMPLATE_INVALID');
    expect(res.json().error.errors.some((e: string) => e.includes('ghost') && e.includes('does not exist'))).toBe(true);
  });

  it('422 when fixed + customer images exceed the model limit (6)', async () => {
    const app = makeApp();
    const refs = [fixed('size'), fixed('look', 'ref-style.png'), fixed('a', 'ref-size.jpg'), fixed('b', 'ref-size.jpg'), fixed('c', 'ref-size.jpg')]; // 5 + slots 2 = 7
    const res = await put(app, templateJson({ fixedReferences: refs }));
    expect(res.statusCode).toBe(422);
    expect(res.json().error.errors.some((e: string) => e.includes('reference images exceed the limit of 6'))).toBe(true);
  });

  it('422 for a fixed key that clashes with a field key, and for a bad select', async () => {
    const app = makeApp();
    const clash = await put(app, templateJson({ fixedReferences: [fixed('product')] }));
    expect(clash.statusCode).toBe(422);
    expect(clash.json().error.errors.join(' ')).toContain('duplicate key');
    const oneOption = templateJson();
    (oneOption.inputSchema as { textFields: unknown[] }).textFields = [
      { key: 'style', label: 'Phong cách', type: 'select', options: [{ value: 'a', label: 'A' }] },
    ];
    const bad = await put(app, oneOption);
    expect(bad.statusCode).toBe(422);
    expect(bad.json().error.errors.join(' ')).toContain('select needs 2-12 options');
  });

  it('a template made only of fixed images (no image slots) is valid', async () => {
    const app = makeApp();
    const only = templateJson({ fixedReferences: [fixed('size'), fixed('look', 'ref-style.png')] });
    (only.inputSchema as { imageSlots: unknown[] }).imageSlots = [];
    const res = await put(app, only);
    expect(res.json()).not.toHaveProperty('error');
    expect(res.statusCode).toBe(200);
  });

  it('a template with no image at all is rejected for a model that needs >= 1', async () => {
    const app = makeApp();
    const none = templateJson({ fixedReferences: [] });
    (none.inputSchema as { imageSlots: unknown[] }).imageSlots = [];
    const res = await put(app, none);
    expect(res.statusCode).toBe(422);
    expect(res.json().error.errors.some((e: string) => e.includes('below the minimum'))).toBe(true);
  });
});

describe('workspace.readFixedReference', () => {
  it('returns bytes + mime by key, INVALID_PARAMS for an unknown key or a missing file', async () => {
    const workspace = createWorkspace(root);
    await put(makeApp(), templateJson({ fixedReferences: [fixed('size'), fixed('look', 'ref-style.png')] }));
    expect(await workspace.readFixedReference('fixed-demo', 'look')).toMatchObject({
      key: 'look',
      mime: 'image/png',
      data: Buffer.from('style-bytes'),
    });
    await expect(workspace.readFixedReference('fixed-demo', 'nope')).rejects.toMatchObject({ code: 'INVALID_PARAMS' });
    // file removed after the template was saved → clear INVALID_PARAMS, never a crash
    await rm(join(root, 'templates', 'fixed-demo', 'ref-style.png'));
    await expect(workspace.readFixedReference('fixed-demo', 'look')).rejects.toMatchObject({
      code: 'INVALID_PARAMS',
      errors: [expect.stringContaining('is missing')],
    });
  });
});
