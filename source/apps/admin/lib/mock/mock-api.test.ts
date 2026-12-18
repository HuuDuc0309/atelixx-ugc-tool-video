// Tests for the admin mock api client (lib/mock/mock-api.ts): same behaviour the admin screens
// rely on when NEXT_PUBLIC_USE_MOCK=1 — credit, templates, generations, work_space files, models.
import { describe, expect, it } from 'vitest';
import { ApiError } from '../api-error';
import { createMockApi } from './mock-api';

describe('admin mock api', () => {
  it('getCredit returns a balance and adjustCredit changes it', async () => {
    const api = createMockApi();
    const before = (await api.getCredit()).balance;
    const after = await api.admin.adjustCredit({ accountId: 'default', amount: 5, note: 'test' });
    expect(after.balance).toBe(before + 5);
    expect((await api.getCredit()).balance).toBe(after.balance);
  });

  it('admin lists templates incl. an invalid one, and generations', async () => {
    const api = createMockApi();
    const templates = await api.admin.listTemplates();
    expect(templates.templates.some((t) => t.valid === false)).toBe(true);

    const generations = await api.admin.listGenerations({ status: 'succeeded' });
    expect(generations.items.every((g) => g.status === 'succeeded')).toBe(true);

    const detail = await api.admin.getGeneration(generations.items[0]!.id);
    expect(detail.masterPrompt.length).toBeGreaterThan(0);

    await expect(api.admin.getGeneration('nope')).rejects.toBeInstanceOf(ApiError);
  });

  it('admin file operations round-trip', async () => {
    const api = createMockApi();
    const tree = await api.admin.fileTree();
    expect(tree.tree[0]!.type).toBe('dir');

    const files = await api.admin.listTemplateFiles('review-cua-hang');
    expect(files.files.length).toBeGreaterThan(0);

    const read = await api.admin.readFile('review-cua-hang/instructions.md');
    expect(read.content).toContain('Hướng dẫn');

    const write = await api.admin.writeFile('review-cua-hang/instructions.md', '# new');
    expect(write.backupPath).toBeTruthy();
    expect((await api.admin.fileHistory('review-cua-hang/instructions.md')).versions.length).toBeGreaterThan(0);

    const restored = await api.admin.restoreFile('review-cua-hang/instructions.md', write.backupPath);
    expect(restored.path).toBe('review-cua-hang/instructions.md');
  });

  it('createTemplate adds a template built from copyFrom', async () => {
    const api = createMockApi();
    const res = await api.admin.createTemplate({ slug: 'moi-lam', name: 'Mẫu mới', copyFrom: 'review-cua-hang' });
    expect(res.template.slug).toBe('moi-lam');
    const list = await api.admin.listTemplates();
    expect(list.templates.some((t) => t.slug === 'moi-lam')).toBe(true);
  });

  it('admin models reflect configured flags', async () => {
    const api = createMockApi();
    const llm = await api.admin.listLlmModels();
    expect(llm.models.length).toBeGreaterThanOrEqual(2);
    const video = await api.admin.listVideoModels();
    expect(video.models.find((m) => m.provider === 'gemini')?.configured).toBe(true);
    expect(video.models.find((m) => m.provider === 'higgsfield')?.configured).toBe(false);
  });
});

