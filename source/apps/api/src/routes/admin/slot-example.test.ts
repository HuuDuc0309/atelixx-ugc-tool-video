// T-936: example images of image slots — admin upload/remove, the public image route and the customer
// DTO. Real Fastify server + real workspace loader on a temp work_space; no Mongo/Redis/MinIO.
import { access, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MAX_IMAGE_BYTES, type PublicTemplateDto, type WorkspaceVersion } from '@ugc/core';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createServer, type ApiContext } from '../../server.js';
import { createWorkspace } from '../../workspace/index.js';

const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 7]);
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.from([4, 0, 0, 0]), Buffer.from('WEBPVP8 ')]);

function templateJson(slots: Record<string, unknown>[] = defaultSlots()): Record<string, unknown> {
  return {
    slug: 'demo',
    name: 'Mẫu demo',
    inputSchema: { textFields: [], imageSlots: slots },
    video: { provider: 'gemini', model: 'gemini-omni-1.1-flash', params: { durationSec: 8 } },
  };
}

function defaultSlots(): Record<string, unknown>[] {
  return [
    { key: 'product', label: 'Ảnh sản phẩm', hint: 'Mặt trước', min: 1, max: 2 },
    { key: 'store', label: 'Ảnh cửa hàng', min: 0, max: 1 },
  ];
}

let root: string;
let dir: string;
let versions: WorkspaceVersion[];
const apps: FastifyInstance[] = [];

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'ugc-api-example-'));
  dir = join(root, 'templates', 'demo');
  versions = [];
  await mkdir(dir, { recursive: true });
  await mkdir(join(root, 'config'), { recursive: true });
  await writeFile(join(dir, 'instructions.md'), '# Hướng dẫn\n');
  await writeFile(join(dir, 'template.json'), JSON.stringify(templateJson()));
  await writeFile(join(dir, 'product.jpg'), 'sample-bytes'); // debug-run sample image
});

afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
  await rm(root, { recursive: true, force: true });
});

function makeApp(opts: { authRequired?: boolean } = {}): FastifyInstance {
  const ctx = {
    config: {
      WEB_ORIGIN: 'http://localhost:3000',
      AUTH_REQUIRED: opts.authRequired ?? false,
      SERVICE_TOKEN: 'test-token',
      ROUTER_INTERNAL_URL: 'http://llm-router:20128',
      VIDEO_PRICING: {},
    },
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn(), fatal: vi.fn() },
    db: { command: vi.fn() },
    redis: { ping: vi.fn() },
    repos: {
      collections: {},
      workspaceVersions: {
        async insert(input: { path: string; backupPath: string }) {
          const doc: WorkspaceVersion = { _id: `v-${versions.length + 1}`, ...input, createdAt: new Date() };
          versions.push(doc);
          return doc;
        },
      },
      projects: { async hasActiveForTemplate() { return false; } },
    },
    storage: {},
    workspace: createWorkspace(root),
    queues: { agentRun: { add: vi.fn() }, mediaVideo: { forModel: () => ({ add: vi.fn() }) } },
  } as unknown as ApiContext;
  const app = createServer(ctx);
  apps.push(app);
  return app;
}

const BOUNDARY = '----ugc-example-boundary';

function upload(app: FastifyInstance, data: Buffer, mime: string, slotKey = 'product', slug = 'demo') {
  const payload = Buffer.concat([
    Buffer.from(
      `--${BOUNDARY}\r\nContent-Disposition: form-data; name="file"; filename="x.img"\r\nContent-Type: ${mime}\r\n\r\n`,
    ),
    data,
    Buffer.from(`\r\n--${BOUNDARY}--\r\n`),
  ]);
  return app.inject({
    method: 'PUT',
    url: `/api/admin/templates/${slug}/slots/${slotKey}/example`,
    headers: { 'content-type': `multipart/form-data; boundary=${BOUNDARY}` },
    payload,
  });
}

const remove = (app: FastifyInstance, slotKey = 'product') =>
  app.inject({ method: 'DELETE', url: `/api/admin/templates/demo/slots/${slotKey}/example` });

const saveTemplate = (app: FastifyInstance, body: unknown) =>
  app.inject({
    method: 'PUT',
    url: `/api/admin/files?path=${encodeURIComponent('templates/demo/template.json')}`,
    payload: { content: JSON.stringify(body) },
  });

const storedSlots = async (slug = 'demo'): Promise<Record<string, unknown>[]> =>
  JSON.parse(await readFile(join(root, 'templates', slug, 'template.json'), 'utf8')).inputSchema.imageSlots;

const exists = (file: string): Promise<boolean> =>
  access(join(dir, file)).then(
    () => true,
    () => false,
  );

async function publicSlots(app: FastifyInstance): Promise<PublicTemplateDto['inputSchema']['imageSlots']> {
  const res = await app.inject({ method: 'GET', url: '/api/templates' });
  const templates = res.json().templates as PublicTemplateDto[];
  return templates.find((t) => t.slug === 'demo')!.inputSchema.imageSlots;
}

describe('PUT /api/admin/templates/:slug/slots/:slotKey/example', () => {
  it('stores the image, names it in template.json and backs the old template.json up', async () => {
    const app = makeApp();
    const before = await readFile(join(dir, 'template.json'), 'utf8');
    const res = await upload(app, JPG, 'image/jpeg');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ slug: 'demo', slotKey: 'product', example: 'example-product.jpg' });
    expect(await readFile(join(dir, 'example-product.jpg'))).toEqual(JPG);
    const [product, store] = await storedSlots();
    expect(product).toEqual({ ...defaultSlots()[0], example: 'example-product.jpg' });
    expect(store).toEqual(defaultSlots()[1]);
    const backup = versions.find((v) => v.path === 'templates/demo/template.json')!;
    expect(await readFile(join(root, backup.backupPath), 'utf8')).toBe(before);
  });

  it('replacing with another type removes the old file; the same type keeps a backup of the old bytes', async () => {
    const app = makeApp();
    await upload(app, JPG, 'image/jpeg');
    const png = await upload(app, PNG, 'image/png');
    expect(png.json().example).toBe('example-product.png');
    expect(await exists('example-product.jpg')).toBe(false);
    const other = Buffer.concat([PNG, Buffer.from([8])]);
    await upload(app, other, 'image/png');
    expect(await readFile(join(dir, 'example-product.png'))).toEqual(other);
    const backups = versions.filter((v) => v.path === 'templates/demo/example-product.png');
    expect(await readFile(join(root, backups.at(-1)!.backupPath))).toEqual(PNG);
    expect((await upload(app, WEBP, 'image/webp')).statusCode).toBe(200);
  });

  it('refuses a wrong type, fake content, an empty or an oversized file without touching the folder', async () => {
    const app = makeApp();
    const before = await readdir(dir);
    const cases: [Buffer, string][] = [
      [Buffer.from('GIF89a....'), 'image/gif'],
      [Buffer.from('<svg/>'), 'image/svg+xml'],
      [Buffer.from('not really a jpeg'), 'image/jpeg'],
      [PNG, 'image/jpeg'],
      [Buffer.alloc(0), 'image/jpeg'],
      [Buffer.concat([JPG, Buffer.alloc(MAX_IMAGE_BYTES)]), 'image/jpeg'],
    ];
    for (const [data, mime] of cases) {
      const res = await upload(app, data, mime);
      expect(res.statusCode, `${mime} ${data.length}`).toBe(400);
      expect(res.json().error.code).toBe('INVALID_PARAMS');
    }
    expect(await readdir(dir)).toEqual(before);
    expect(versions).toEqual([]);
  });

  it('404 for an unknown slot or template, and nothing outside the template folder is written', async () => {
    const app = makeApp();
    expect((await upload(app, JPG, 'image/jpeg', 'ghost')).statusCode).toBe(404);
    expect((await upload(app, JPG, 'image/jpeg', '..%2F..%2Fevil')).statusCode).toBe(404);
    expect((await upload(app, JPG, 'image/jpeg', 'product', 'nope')).statusCode).toBe(404);
    expect((await upload(app, JPG, 'image/jpeg', 'product', '..%2Fdemo')).statusCode).toBe(404);
    expect(await readdir(join(root, 'templates'))).toEqual(['demo']);
    expect(versions).toEqual([]);
  });

  it('needs an admin session', async () => {
    const app = makeApp({ authRequired: true });
    expect((await upload(app, JPG, 'image/jpeg')).statusCode).toBe(401);
    expect((await remove(app)).statusCode).toBe(401);
    expect(await exists('example-product.jpg')).toBe(false);
  });
});

describe('removing example images', () => {
  it('DELETE drops the field and the file, keeps a backup and leaves the sample image alone', async () => {
    const app = makeApp();
    await upload(app, JPG, 'image/jpeg');
    const res = await remove(app);
    expect(res.json()).toEqual({ slug: 'demo', slotKey: 'product', example: null });
    expect((await storedSlots())[0]).toEqual(defaultSlots()[0]);
    expect(await exists('example-product.jpg')).toBe(false);
    expect(await exists('product.jpg')).toBe(true);
    expect(versions.some((v) => v.path === 'templates/demo/example-product.jpg')).toBe(true);
    // nothing to remove → still fine
    expect((await remove(app)).statusCode).toBe(200);
    expect((await remove(app, 'ghost')).statusCode).toBe(404);
  });

  it('saving template.json without the slot removes its picture; a kept slot keeps it', async () => {
    const app = makeApp();
    await upload(app, JPG, 'image/jpeg', 'product');
    await upload(app, PNG, 'image/png', 'store');
    const [product] = await storedSlots();
    expect((await saveTemplate(app, templateJson([product!]))).statusCode).toBe(200);
    expect(await exists('example-product.jpg')).toBe(true);
    expect(await exists('example-store.png')).toBe(false);
    expect(versions.some((v) => v.path === 'templates/demo/example-store.png')).toBe(true);
  });

  it('a renamed slot keeps its picture and a new slot with the old key does not overwrite it', async () => {
    const app = makeApp();
    await upload(app, JPG, 'image/jpeg');
    const [product] = await storedSlots();
    await saveTemplate(
      app,
      templateJson([{ ...product, key: 'pack' }, { key: 'product', label: 'Mới', min: 0, max: 1 }]),
    );
    const res = await upload(app, JPG, 'image/jpeg', 'product');
    expect(res.json().example).toBe('example-product-2.jpg');
    expect(await exists('example-product.jpg')).toBe(true);
  });

  it('template.json cannot name another file of the folder, a path, or an example as a fixed image', async () => {
    const app = makeApp();
    const [product] = await storedSlots();
    for (const example of ['product.jpg', '../demo/product.jpg', 'example-a/b.jpg', 'example-a.svg', 'template.json']) {
      const res = await saveTemplate(app, templateJson([{ ...product, example }]));
      expect(res.statusCode, example).toBe(422);
    }
    const asFixed = await saveTemplate(app, {
      ...templateJson([{ ...product, example: 'example-product.jpg' }]),
      fixedReferences: [{ key: 'size', file: 'example-product.jpg', label: 'x', role: 'y' }],
    });
    expect(asFixed.statusCode).toBe(422);
  });

  it('copying a template copies the example pictures', async () => {
    const app = makeApp();
    await upload(app, JPG, 'image/jpeg');
    const res = await app.inject({
      method: 'POST',
      url: '/api/admin/templates',
      payload: { slug: 'demo-copy', name: 'Bản sao', copyFrom: 'demo' },
    });
    expect(res.statusCode).toBe(201);
    expect((await storedSlots('demo-copy'))[0]!.example).toBe('example-product.jpg');
    expect(await readFile(join(root, 'templates', 'demo-copy', 'example-product.jpg'))).toEqual(JPG);
  });
});

describe('customer side', () => {
  it('a template without the field is valid and its slots have exampleUrl null', async () => {
    const app = makeApp();
    const slots = await publicSlots(app);
    expect(slots.map((s) => s.exampleUrl)).toEqual([null, null]);
    const res = await app.inject({ method: 'GET', url: '/api/templates/demo/slots/product/example' });
    expect(res.statusCode).toBe(404);
  });

  it('gives a versioned URL (changes with the picture) that serves the declared file without a login', async () => {
    const app = makeApp();
    await upload(app, JPG, 'image/jpeg');
    const signedOut = makeApp({ authRequired: true });
    const [first, store] = await publicSlots(signedOut);
    expect(first!.exampleUrl).toMatch(/^\/api\/templates\/demo\/slots\/product\/example\?v=/);
    expect(first).not.toHaveProperty('example');
    expect(store!.exampleUrl).toBeNull();
    const res = await signedOut.inject({ method: 'GET', url: first!.exampleUrl! });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toBe('image/jpeg');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.rawPayload).toEqual(JPG);

    await upload(app, Buffer.concat([JPG, Buffer.from([9, 9])]), 'image/jpeg');
    expect((await publicSlots(app))[0]!.exampleUrl).not.toBe(first!.exampleUrl);
  });

  it('only serves the declared file: no other file through the slot key, null when the file is gone', async () => {
    const app = makeApp();
    await upload(app, JPG, 'image/jpeg');
    for (const url of [
      '/api/templates/demo/slots/store/example',
      '/api/templates/demo/slots/template.json/example',
      '/api/templates/demo/slots/..%2Fproduct.jpg/example',
      '/api/templates/demo/slots/product.jpg/example',
      '/api/templates/..%2Fdemo/slots/product/example',
    ]) {
      const res = await app.inject({ method: 'GET', url });
      expect(res.statusCode, url).toBe(404);
    }
    await rm(join(dir, 'example-product.jpg'));
    expect((await publicSlots(app))[0]!.exampleUrl).toBeNull();
    const gone = await app.inject({ method: 'GET', url: '/api/templates/demo/slots/product/example' });
    expect(gone.statusCode).toBe(404);
  });
});
