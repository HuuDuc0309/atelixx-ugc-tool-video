import { mkdir, mkdtemp, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AppError, type Template } from '@ugc/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createWorkspace, type Workspace } from './workspace.js';

/** The real work_space shipped with agent-service — read-only fixture for valid templates. */
const REAL_WORKSPACE = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  '..',
  'agent-service',
  'work_space',
);

const VALID_TEMPLATE = {
  slug: 'demo',
  name: 'Demo',
  inputSchema: {
    textFields: [{ key: 'storeName', label: 'Tên cửa hàng', required: true }],
    imageSlots: [{ key: 'product', label: 'Ảnh sản phẩm', min: 1, max: 2 }],
  },
  video: { provider: 'gemini', model: 'gemini-omni-1.1-flash-preview', params: { durationSec: 8 } },
};

let root: string;
let workspace: Workspace;

async function writeTemplate(slug: string, content: unknown | string): Promise<void> {
  const dir = join(root, 'templates', slug);
  await mkdir(dir, { recursive: true });
  await writeFile(
    join(dir, 'template.json'),
    typeof content === 'string' ? content : JSON.stringify(content),
  );
}

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'ugc-workspace-'));
  await mkdir(join(root, 'templates'), { recursive: true });
  await mkdir(join(root, 'rules'), { recursive: true });
  await mkdir(join(root, 'config'), { recursive: true });
  workspace = createWorkspace(root);
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

describe('getTemplate', () => {
  it('parses a valid template and applies defaults', async () => {
    await writeTemplate('demo', VALID_TEMPLATE);
    const template = await workspace.getTemplate('demo');
    expect(template.slug).toBe('demo');
    expect(template.enabled).toBe(true);
    expect(template.instructionsFile).toBe('instructions.md');
    expect(template.agent).toEqual({ model: null });
    expect(template.video.params.aspectRatio).toBe('9:16');
  });

  it('throws NOT_FOUND for a missing folder', async () => {
    await expect(workspace.getTemplate('nope')).rejects.toMatchObject({
      code: 'NOT_FOUND',
      httpStatus: 404,
    });
  });

  it('throws NOT_FOUND for an invalid slug', async () => {
    await expect(workspace.getTemplate('../etc')).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(workspace.getTemplate('A')).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('throws TEMPLATE_INVALID on invalid JSON', async () => {
    await writeTemplate('broken', '{ not json');
    await expect(workspace.getTemplate('broken')).rejects.toMatchObject({
      code: 'TEMPLATE_INVALID',
      httpStatus: 422,
    });
  });

  it('throws TEMPLATE_INVALID when the schema does not match, with issue details', async () => {
    await writeTemplate('bad', { slug: 'bad', name: '' });
    const err = await workspace.getTemplate('bad').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).code).toBe('TEMPLATE_INVALID');
    expect((err as AppError).errors?.length).toBeGreaterThan(0);
  });

  it('throws TEMPLATE_INVALID when the slug does not match the folder', async () => {
    await writeTemplate('demo', { ...VALID_TEMPLATE, slug: 'other' });
    await expect(workspace.getTemplate('demo')).rejects.toMatchObject({ code: 'TEMPLATE_INVALID' });
  });
});

describe('version = newest mtime', () => {
  it('returns the latest file mtime of the folder', async () => {
    await writeTemplate('demo', VALID_TEMPLATE);
    await writeFile(join(root, 'templates', 'demo', 'instructions.md'), '# hướng dẫn');

    const old = new Date('2024-01-01T00:00:00.000Z');
    const newest = new Date('2026-05-05T10:00:00.000Z');
    await utimes(join(root, 'templates', 'demo', 'template.json'), old, old);
    await utimes(join(root, 'templates', 'demo', 'instructions.md'), old, old);
    await utimes(join(root, 'templates', 'demo', 'instructions.md'), newest, newest);

    expect(await workspace.getTemplateVersion('demo')).toBe(newest.toISOString());
    const [entry] = await workspace.listTemplates();
    expect(entry?.version).toBe(newest.toISOString());
  });

  it('ignores .versions/ backups when computing the version', async () => {
    await writeTemplate('demo', VALID_TEMPLATE);
    const file = join(root, 'templates', 'demo', 'template.json');
    const real = new Date('2025-02-02T00:00:00.000Z');
    await utimes(file, real, real);

    const backup = join(root, 'templates', 'demo', '.versions', '2099-01-01T00-00-00-000Z');
    await mkdir(backup, { recursive: true });
    await writeFile(join(backup, 'template.json'), '{}');

    expect(await workspace.getTemplateVersion('demo')).toBe(real.toISOString());
  });

  it('returns null for an unknown template', async () => {
    expect(await workspace.getTemplateVersion('missing')).toBeNull();
  });
});

describe('listTemplates', () => {
  it('lists valid templates sorted by order, skipping invalid ones when asked', async () => {
    await writeTemplate('demo', { ...VALID_TEMPLATE, order: 2 });
    await writeTemplate('second', { ...VALID_TEMPLATE, slug: 'second', name: 'B', order: 1 });
    await writeTemplate('broken', '{');

    const all = await workspace.listTemplates();
    expect(all.map((t) => t.slug)).toEqual(['second', 'demo', 'broken']);
    expect(all.find((t) => t.slug === 'broken')?.missing).toBe(false);

    const valid = await workspace.listTemplates({ includeInvalid: false });
    expect(valid.map((t) => t.slug)).toEqual(['second', 'demo']);
  });

  it('returns [] when templates/ does not exist', async () => {
    await rm(join(root, 'templates'), { recursive: true, force: true });
    await expect(workspace.listTemplates()).resolves.toEqual([]);
  });
});

describe('real work_space', () => {
  const real = createWorkspace(REAL_WORKSPACE);

  it('loads every shipped template and its files', async () => {
    const entries = await real.listTemplates({ includeInvalid: false });
    expect(entries.length).toBeGreaterThan(0);
    for (const entry of entries) {
      const template = entry.template as Template;
      expect(template.slug).toBe(entry.slug);
      expect((await real.readInstructions(template)).length).toBeGreaterThan(0);
      expect((await real.readRules(template.rules)).map((r) => r.name)).toEqual(template.rules);
    }
  });

  it('reads and validates config/agent.json', async () => {
    const config = await real.readAgentConfig();
    expect(config.defaultModel.length).toBeGreaterThan(0);
    expect(config.maxTurns).toBeGreaterThan(0);
  });
});

describe('readAgentConfig / resolveAgentModel', () => {
  it('throws TEMPLATE_INVALID when config/agent.json is missing or invalid', async () => {
    await expect(workspace.readAgentConfig()).rejects.toMatchObject({ code: 'TEMPLATE_INVALID' });
    await writeFile(join(root, 'config', 'agent.json'), '{ oops');
    await expect(workspace.readAgentConfig()).rejects.toMatchObject({ code: 'TEMPLATE_INVALID' });
  });

  it('resolves template model → agent.json defaultModel → env fallback', async () => {
    await writeFile(join(root, 'config', 'agent.json'), JSON.stringify({ defaultModel: 'from-config' }));

    await expect(workspace.resolveAgentModel({ agent: { model: 'from-template' } })).resolves.toBe(
      'from-template',
    );
    await expect(workspace.resolveAgentModel({ agent: { model: null } })).resolves.toBe('from-config');
    await expect(
      workspace.resolveAgentModel({ agent: { model: null } }, null, 'from-env'),
    ).resolves.toBe('from-env');
    await expect(workspace.resolveAgentModel({ agent: { model: null } }, null, null)).rejects.toMatchObject(
      { code: 'TEMPLATE_INVALID' },
    );
  });
});

describe('readInstructions / readRules', () => {
  it('reports missing files as TEMPLATE_INVALID', async () => {
    await writeTemplate('demo', VALID_TEMPLATE);
    const template = await workspace.getTemplate('demo');
    await expect(workspace.readInstructions(template)).rejects.toMatchObject({
      code: 'TEMPLATE_INVALID',
    });
    await expect(workspace.readRules(['missing.md'])).rejects.toMatchObject({
      code: 'TEMPLATE_INVALID',
    });
  });

  it('reads rules in the declared order', async () => {
    await writeFile(join(root, 'rules', 'a.md'), 'A');
    await writeFile(join(root, 'rules', 'b.md'), 'B');
    await expect(workspace.readRules(['b.md', 'a.md'])).resolves.toEqual([
      { name: 'b.md', content: 'B' },
      { name: 'a.md', content: 'A' },
    ]);
  });
});

describe('listTemplateFiles / statFile', () => {
  it('lists files with size and mtime', async () => {
    await writeTemplate('demo', VALID_TEMPLATE);
    await writeFile(join(root, 'templates', 'demo', 'instructions.md'), '# demo');
    const files = await workspace.listTemplateFiles('demo');
    expect(files.map((f) => f.path)).toEqual(['instructions.md', 'template.json']);
    expect(files[0]?.size).toBeGreaterThan(0);
  });

  it('rejects traversal in statFile/readText', async () => {
    await expect(workspace.statFile('../outside.md')).rejects.toMatchObject({
      code: 'INVALID_PARAMS',
    });
    await expect(workspace.readText('/etc/passwd.md')).rejects.toMatchObject({
      code: 'INVALID_PARAMS',
    });
  });
});
