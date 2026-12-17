// Tests for the mock api client (lib/mock/mock-api.ts + store.ts): same behaviour the screens
// rely on when NEXT_PUBLIC_USE_MOCK=1 — validation, locking, time-based progress, credit.
import { RunEventSchema, type RunEvent } from '@ugc/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ApiError, isApiError } from '../api-error';
import { stateFromSnapshot } from '../project-events';
import { createMockApi } from './mock-api';
import { MOCK_RUN_DURATION_MS, findMockProject, mockEventsFor, resetMockStore } from './store';

// jsdom provides sessionStorage; clear it between tests so the seed state is fresh.
beforeEach(() => resetMockStore());
afterEach(() => resetMockStore());

function blob(mime = 'image/png'): Blob {
  return new Blob(['x'], { type: mime });
}

describe('mock api — templates & projects', () => {
  it('lists the three mock templates', async () => {
    const api = createMockApi();
    const res = await api.listTemplates();
    expect(res.templates.map((t) => t.slug)).toEqual(['review-cua-hang', 'me-va-be', 'mo-hop']);
  });

  it('createProject seeds a draft project; getProject returns idle snapshot', async () => {
    const api = createMockApi();
    const { project } = await api.createProject('review-cua-hang');
    expect(project.status).toBe('draft');
    const snap = await api.getProject(project.id);
    expect(snap.project.id).toBe(project.id);
    expect(snap.template.slug).toBe('review-cua-hang');
    expect(snap.run).toBeNull();
    expect(snap.result).toBeNull();
    expect(snap.lastEventSeq).toBe(0);
  });

  it('getProject of an unknown id throws ApiError NOT_FOUND (Vietnamese message)', async () => {
    const api = createMockApi();
    await expect(api.getProject('nope')).rejects.toSatisfy((err: unknown) => {
      return isApiError(err) && err.code === 'NOT_FOUND' && /không tìm thấy/i.test(err.message);
    });
  });

  it('lists projects newest first with seeded entries', async () => {
    const api = createMockApi();
    const res = await api.listProjects({ limit: 10 });
    expect(res.projects.length).toBeGreaterThanOrEqual(2);
    const dates = res.projects.map((p) => p.createdAt);
    expect([...dates].sort().reverse()).toEqual(dates);
  });
});

describe('mock api — submit', () => {
  it('rejects a submission missing a required text field (validateSubmission)', async () => {
    const api = createMockApi();
    const { project } = await api.createProject('review-cua-hang');
    await expect(
      api.submitProject(project.id, {
        inputValues: {},
        note: '',
        images: [{ slot: 'product', file: blob() }],
      }),
    ).rejects.toSatisfy((err: unknown) => {
      return (
        isApiError(err) && err.code === 'INVALID_PARAMS' && /tên cửa hàng/i.test(err.message)
      );
    });
  });

  it('rejects a submission missing the required image slot', async () => {
    const api = createMockApi();
    const { project } = await api.createProject('review-cua-hang');
    await expect(
      api.submitProject(project.id, { inputValues: { storeName: 'Shop' }, images: [] }),
    ).rejects.toSatisfy((err: unknown) => {
      return isApiError(err) && err.code === 'INVALID_PARAMS';
    });
  });

  it('accepts a valid submission and returns runId; project becomes locked', async () => {
    const api = createMockApi();
    const { project } = await api.createProject('review-cua-hang');
    const res = await api.submitProject(project.id, {
      inputValues: { storeName: 'Shop', promo: '' },
      note: 'Quay ngang hộp',
      images: [{ slot: 'product', file: blob() }],
    });
    expect(res.runId).toBeTruthy();

    const snap = await api.getProject(project.id);
    expect(snap.project.status).toBe('running');
    expect(snap.project.note).toBe('Quay ngang hộp');
    expect(snap.messages.some((m) => m.role === 'user' && m.text === 'Quay ngang hộp')).toBe(true);
    expect(snap.project.referenceImages.length).toBe(1);
  });

  it('rejects a second submission with PROJECT_LOCKED', async () => {
    const api = createMockApi();
    const { project } = await api.createProject('review-cua-hang');
    await api.submitProject(project.id, {
      inputValues: { storeName: 'Shop' },
      images: [{ slot: 'product', file: blob() }],
    });
    await expect(
      api.submitProject(project.id, {
        inputValues: { storeName: 'Shop' },
        images: [{ slot: 'product', file: blob() }],
      }),
    ).rejects.toSatisfy((err: unknown) => {
      return isApiError(err) && err.code === 'PROJECT_LOCKED';
    });
  });
});

describe('mock events — time-based run', () => {
  it('right after submit the snapshot is running + locked (video arrives later on the stream)', async () => {
    const api = createMockApi();
    const { project } = await api.createProject('mo-hop');
    await api.submitProject(project.id, {
      inputValues: {},
      images: [{ slot: 'product', file: blob() }],
    });

    const snap = await api.getProject(project.id);
    expect(snap.project.status).toBe('running');
    expect(snap.run?.status).toBe('running');
    expect(snap.result).toBeNull();
    expect(snap.lastEventSeq).toBe(1); // run.started only

    const state = stateFromSnapshot(snap);
    expect(state.phase).toBe('running');
    expect(state.locked).toBe(true);
  });

  it('a finished run (seeded mock-done) snapshot derives phase video', async () => {
    const api = createMockApi();
    const snap = await api.getProject('mock-done');
    expect(snap.project.status).toBe('completed');
    expect(snap.result?.videoUrl).toContain('.mp4');
    expect(snap.lastEventSeq).toBeGreaterThan(0);
    expect(snap.messages.some((m) => m.role === 'assistant')).toBe(true);

    const state = stateFromSnapshot(snap);
    expect(state.phase).toBe('video');
    expect(state.locked).toBe(true);
  });

  it('mockEventsFor grows over time from submittedAt (reload mid-run resumes)', async () => {
    const api = createMockApi();
    const { project } = await api.createProject('mo-hop');
    await api.submitProject(project.id, {
      inputValues: {},
      images: [{ slot: 'product', file: blob() }],
    });
    const entry = { project, submittedAt: Date.now(), runId: 'x', fail: false } as never;
    const early = mockEventsFor(entry as never, Date.now() + 1000);
    const late = mockEventsFor(entry as never, Date.now() + MOCK_RUN_DURATION_MS + 100);
    expect(late.length).toBeGreaterThan(early.length);
    expect(early[0]?.type).toBe('run.started');
    expect(late.at(-1)?.type).toBe('run.locked');
  });

  it('failure timeline ends with run.error + run.locked and no video', async () => {
    const api = createMockApi();
    const res = await api.listProjects();
    const failed = res.projects.find((p) => p.id === 'mock-failed');
    expect(failed).toBeDefined();
    const snap = await api.getProject(failed!.id);
    expect(snap.project.status).toBe('failed');
    expect(snap.result).toBeNull();
    expect(snap.run?.error?.code).toBe('PROVIDER_ERROR');
    expect(snap.lastEventSeq).toBeGreaterThan(0);
  });
});

describe('mock api — credit & admin', () => {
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

// The mock event list must be valid RunEvents with strictly increasing seq (stream contract).
describe('mock events shape', () => {
  it('produces valid RunEvents with strictly increasing seq', async () => {
    const api = createMockApi();
    const { project } = await api.createProject('mo-hop');
    await api.submitProject(project.id, { inputValues: {}, images: [{ slot: 'product', file: blob() }] });
    const entry = findMockProject(project.id)!;
    const events: RunEvent[] = mockEventsFor(entry, Date.now() + MOCK_RUN_DURATION_MS + 100);
    expect(events.length).toBeGreaterThan(5);
    for (const event of events) {
      const parsed = RunEventSchema.safeParse(event);
      expect(parsed.success, JSON.stringify(event)).toBe(true);
    }
    const seqs = events.map((e) => e.seq);
    expect(seqs).toEqual([...seqs].sort((a, b) => a - b));
    expect(new Set(seqs).size).toBe(seqs.length);
  });
});
