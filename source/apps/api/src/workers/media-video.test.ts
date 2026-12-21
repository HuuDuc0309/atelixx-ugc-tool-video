import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_ERROR_MESSAGES, type Generation, type Project, type RunEvent, type RunEventDoc } from '@ugc/core';
import { FakeVideoProvider, TeinVideoProvider, type FakeMode } from '@ugc/providers';
import { UnrecoverableError } from 'bullmq';
import { createWorkspace } from '../workspace/index.js';
import { runMediaVideoJob, type Deps } from './media-video.js';

function fixture(mode: FakeMode = 'success', failTimes?: number) {
  const generation: Generation = {
    _id: randomUUID(), projectId: randomUUID(), runId: randomUUID(),
    templateSlug: 'counter-promo', templateVersion: '1', provider: 'gemini',
    model: 'gemini-omni-1.1-flash', agentModel: null, masterPrompt: 'A product on a counter',
    referenceImageIds: ['second', 'first'], params: { durationSec: 8, aspectRatio: '9:16' },
    status: 'queued', error: null, estimatedCost: 800, actualCost: null, output: null,
    providerJobId: null, stub: false, createdAt: new Date(), startedAt: null, finishedAt: null,
  };
  const project: Project = {
    _id: generation.projectId, title: 'Video', templateSlug: 'counter-promo', templateVersion: '1',
    status: 'running', inputValues: {}, note: '', creditAccountId: 'custom-account',
    activeRunId: generation.runId, debug: false, stub: false,
    createdAt: new Date(), updatedAt: new Date(), completedAt: null,
    referenceImages: ['first', 'second'].map((id) => ({
      id, slot: 'product', mime: 'image/png', size: 3,
      key: `projects/${generation.projectId}/inputs/${id}.png`, createdAt: new Date(),
    })),
  };
  const provider = new FakeVideoProvider({ mode, failTimes, env: {}, delayMs: 0 });
  const generate = vi.spyOn(provider, 'generate');
  const events: RunEventDoc[] = [];
  const published: RunEvent[] = [];
  const order: string[] = [];
  const ledger: { type: string; amount: number }[] = [{ type: 'reserve', amount: -800 }];
  const deps: Deps = {
    repos: {
      projects: { get: vi.fn(async () => project) },
      generations: {
        claim: vi.fn(async () => {
          if (generation.status !== 'queued') return null;
          generation.status = 'running';
          generation.startedAt ??= new Date();
          return { ...generation };
        }),
        requeue: vi.fn(async () => {
          if (generation.status !== 'running') return false;
          generation.status = 'queued'; return true;
        }),
        markSucceeded: vi.fn(async (_id, result) => {
          if (generation.status !== 'running') return null;
          Object.assign(generation, result, { status: 'succeeded', finishedAt: new Date() });
          order.push('succeeded'); return { ...generation };
        }),
        markFailed: vi.fn(async (_id, error) => {
          if (generation.status !== 'running') return null;
          Object.assign(generation, { status: 'failed', error, finishedAt: new Date() });
          return { ...generation };
        }),
      },
      events: { insert: vi.fn(async (input) => {
        const doc: RunEventDoc = { ...input, _id: randomUUID(), seq: events.length + 1, createdAt: new Date() };
        events.push(doc); order.push(`insert:${input.type}`); return doc;
      }) },
    },
    storage: {
      getObject: vi.fn(async (key: string) => Readable.from([Buffer.from(key)])),
      putObject: vi.fn(async () => { order.push('stored'); }),
    },
    getVideoProvider: vi.fn(() => provider),
    probe: vi.fn(async () => ({ hasVideo: true, durationSec: 2, width: 180, height: 320 })),
    credit: {
      reserve: vi.fn(),
      finalize: vi.fn(async (estimated, actual) => {
        order.push('finalize'); ledger.push({ type: 'deduct', amount: 0 });
        if (actual < estimated) ledger.push({ type: 'refund', amount: estimated - actual });
        return { balance: 800, deduct: {} as never, refund: null };
      }),
      refund: vi.fn(async (amount) => { ledger.push({ type: 'refund', amount }); return null; }),
    },
    publisher: { publish: vi.fn(async (_runId, event) => {
      expect(events.some((doc) => doc._id === event.id)).toBe(true);
      published.push(event); order.push(`publish:${event.type}`);
    }) },
    logger: { error: vi.fn(), warn: vi.fn() },
  };
  const job = { generationId: generation._id };
  return { generation, project, deps, job, provider, generate, events, published, order, ledger };
}

describe('runMediaVideoJob (offline)', () => {
  it('claims, loads references in prompt order, generates once, probes, stores, settles and emits', async () => {
    const f = fixture();
    await runMediaVideoJob(f.job, f.deps);
    expect(f.provider.calls).toBe(1);
    expect(f.generate.mock.calls[0]?.[0]).toMatchObject({
      prompt: f.generation.masterPrompt, durationSec: 8, aspectRatio: '9:16',
      referenceImages: [{ id: 'second', mime: 'image/png' }, { id: 'first', mime: 'image/png' }],
    });
    expect(f.generate.mock.calls[0]?.[0].referenceImages[0]?.data.toString()).toContain('/second.png');
    expect(f.deps.probe).toHaveBeenCalledOnce();
    expect(f.generation).toMatchObject({ status: 'succeeded', actualCost: 200, providerJobId: 'fake-gemini-1',
      output: { key: `projects/${f.project._id}/generations/${f.job.generationId}/video.mp4`, mime: 'video/mp4', durationSec: 2 },
    });
    expect(f.generation.startedAt).toBeInstanceOf(Date);
    expect(f.generation.finishedAt).toBeInstanceOf(Date);
    expect(f.deps.storage.putObject).toHaveBeenCalledWith(f.generation.output?.key, expect.any(Buffer), 'video/mp4');
    expect(f.deps.credit.finalize).toHaveBeenCalledWith(800, 200, {
      accountId: 'custom-account', runId: f.generation.runId, generationId: f.generation._id,
    });
    expect(f.ledger).toEqual([{ type: 'reserve', amount: -800 }, { type: 'deduct', amount: 0 }, { type: 'refund', amount: 600 }]);
    expect(f.published.map((e) => e.seq)).toEqual([1, 2]);
    expect(f.published[0]).toMatchObject({ type: 'status', payload: { step: 'video', state: 'done', message: 'Video đã sẵn sàng.' } });
    expect(f.published[1]).toMatchObject({ type: 'artifact.created', payload: {
      generationId: f.generation._id, videoUrl: `/api/projects/${f.project._id}/video`, durationSec: 2,
    } });
    expect(f.order).toEqual(['stored', 'succeeded', 'finalize', 'insert:status', 'publish:status', 'insert:artifact.created', 'publish:artifact.created']);
  });

  // --- T-917: template fixed reference images come from the work_space, not MinIO ---
  it('loads fixed:<key> images from the work_space and keeps the id order given to the model', async () => {
    const f = fixture();
    f.generation.referenceImageIds = ['fixed:size', 'second', 'fixed:style', 'first'];
    const readFixedReference = vi.fn(async (slug: string, key: string) => ({
      mime: 'image/jpeg', data: Buffer.from(`fixed:${slug}/${key}`),
    }));
    await runMediaVideoJob(f.job, { ...f.deps, readFixedReference });
    expect(f.generation.status).toBe('succeeded');
    const sent = f.generate.mock.calls[0]![0].referenceImages;
    expect(sent.map((image) => image.id)).toEqual(['fixed:size', 'second', 'fixed:style', 'first']);
    expect(sent[0]).toMatchObject({ mime: 'image/jpeg' });
    expect(sent[0]!.data.toString()).toBe('fixed:counter-promo/size');
    expect(sent[1]!.data.toString()).toContain('/second.png');
    expect(sent[2]!.data.toString()).toBe('fixed:counter-promo/style');
    expect(readFixedReference).toHaveBeenCalledWith('counter-promo', 'size');
    // fixed images never touch MinIO
    expect(f.deps.storage.getObject).toHaveBeenCalledTimes(2);
  });

  it('reads a fixed-only template image from a real work_space folder (no customer image at all)', async () => {
    const root = await mkdtemp(join(tmpdir(), 'ugc-fixed-worker-'));
    try {
      const dir = join(root, 'templates', 'counter-promo');
      await mkdir(dir, { recursive: true });
      await writeFile(join(dir, 'template.json'), JSON.stringify({
        slug: 'counter-promo', name: 'Fixed only',
        inputSchema: { textFields: [], imageSlots: [] },
        fixedReferences: [
          { key: 'size', file: 'ref-size.jpg', label: 'Cỡ hộp', role: 'size reference' },
          { key: 'look', file: 'ref-look.png', label: 'Phong cách', role: 'look reference' },
        ],
        video: { provider: 'gemini', model: 'gemini-omni-1.1-flash', params: { durationSec: 8 } },
      }));
      await writeFile(join(dir, 'ref-size.jpg'), Buffer.from('SIZE-BYTES'));
      await writeFile(join(dir, 'ref-look.png'), Buffer.from('LOOK-BYTES'));
      const workspace = createWorkspace(root);

      const f = fixture();
      f.project.referenceImages = [];
      f.generation.referenceImageIds = ['fixed:look', 'fixed:size'];
      await runMediaVideoJob(f.job, { ...f.deps, readFixedReference: (slug, key) => workspace.readFixedReference(slug, key) });
      expect(f.generation.status).toBe('succeeded');
      const sent = f.generate.mock.calls[0]![0].referenceImages;
      expect(sent.map((image) => [image.id, image.mime, image.data.toString()])).toEqual([
        ['fixed:look', 'image/png', 'LOOK-BYTES'],
        ['fixed:size', 'image/jpeg', 'SIZE-BYTES'],
      ]);
      expect(f.deps.storage.getObject).not.toHaveBeenCalled();
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('fails INVALID_PARAMS with a refund, and no provider call, when a fixed image cannot be read', async () => {
    const f = fixture();
    f.generation.referenceImageIds = ['fixed:size', 'first'];
    const readFixedReference = vi.fn(async () => { throw new Error('file "ref-size.jpg" is missing'); });
    await expect(runMediaVideoJob(f.job, { ...f.deps, readFixedReference })).rejects.toBeInstanceOf(UnrecoverableError);
    expect(f.provider.calls).toBe(0);
    expect(f.generation).toMatchObject({ status: 'failed', error: { code: 'INVALID_PARAMS' } });
    expect(f.deps.credit.refund).toHaveBeenCalledWith(800, expect.objectContaining({ generationId: f.generation._id }));
    expect(f.deps.logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ err: expect.objectContaining({ message: expect.stringContaining('fixed:size') }) }),
      expect.any(String),
    );
  });

  it('fails INVALID_PARAMS when the worker was wired without fixed image support', async () => {
    const f = fixture();
    f.generation.referenceImageIds = ['fixed:size'];
    await expect(runMediaVideoJob(f.job, f.deps)).rejects.toBeInstanceOf(UnrecoverableError);
    expect(f.provider.calls).toBe(0);
    expect(f.generation.error?.code).toBe('INVALID_PARAMS');
  });

  it('requeues retryable failure without refund, then succeeds on attempt two', async () => {
    const f = fixture('retryable', 1);
    await expect(runMediaVideoJob(f.job, f.deps)).rejects.toMatchObject({ retryable: true });
    const startedAt = f.generation.startedAt;
    expect(f.generation.status).toBe('queued');
    expect(f.deps.credit.refund).not.toHaveBeenCalled();
    expect(f.events).toHaveLength(0);
    await runMediaVideoJob(f.job, { ...f.deps, attemptsMade: 1 });
    expect(f.generation.status).toBe('succeeded');
    expect(f.generation.startedAt).toEqual(startedAt);
    expect(f.provider.calls).toBe(2);
  });

  it('refunds and emits safe error on a permanent provider failure', async () => {
    const f = fixture('fatal');
    await expect(runMediaVideoJob(f.job, f.deps)).rejects.toBeInstanceOf(UnrecoverableError);
    expect(f.generation).toMatchObject({ status: 'failed', error: { code: 'PROVIDER_ERROR', message: DEFAULT_ERROR_MESSAGES.PROVIDER_ERROR } });
    expect(f.deps.credit.refund).toHaveBeenCalledWith(800, { accountId: 'custom-account', runId: f.generation.runId, generationId: f.generation._id });
    expect(f.published[0]).toMatchObject({ type: 'status', payload: { step: 'video', state: 'error', message: DEFAULT_ERROR_MESSAGES.PROVIDER_ERROR } });
    expect(JSON.stringify(f.events)).not.toContain('fake provider');
    expect(f.deps.credit.finalize).not.toHaveBeenCalled();
    await runMediaVideoJob(f.job, { ...f.deps, attemptsMade: 1 });
    expect(f.provider.calls).toBe(1);
    expect(f.deps.credit.refund).toHaveBeenCalledOnce();
  });

  it('stops at two attempts even if queue was misconfigured with more', async () => {
    const f = fixture('timeout');
    await expect(runMediaVideoJob(f.job, { ...f.deps, attempts: 5 })).rejects.toMatchObject({ retryable: true });
    await expect(runMediaVideoJob(f.job, { ...f.deps, attempts: 5, attemptsMade: 1 })).rejects.toBeInstanceOf(UnrecoverableError);
    await runMediaVideoJob(f.job, { ...f.deps, attempts: 5, attemptsMade: 2 });
    expect(f.provider.calls).toBe(2);
    expect(f.generation.error?.code).toBe('TIMEOUT');
    expect(f.deps.credit.refund).toHaveBeenCalledOnce();
  });

  it.each(['succeeded', 'failed', 'running'] as const)('skips an already %s generation', async (status) => {
    const f = fixture(); f.generation.status = status;
    await runMediaVideoJob(f.job, f.deps);
    expect(f.provider.calls).toBe(0);
    expect(f.deps.storage.getObject).not.toHaveBeenCalled();
    expect(f.deps.credit.finalize).not.toHaveBeenCalled();
    expect(f.deps.credit.refund).not.toHaveBeenCalled();
    expect(f.events).toHaveLength(0);
  });

  it('concurrent duplicate delivery calls provider once', async () => {
    const f = fixture();
    await Promise.all([runMediaVideoJob(f.job, f.deps), runMediaVideoJob(f.job, f.deps)]);
    expect(f.provider.calls).toBe(1);
    expect(f.deps.credit.finalize).toHaveBeenCalledOnce();
  });

  it.each([null, { hasVideo: false, durationSec: null, width: null, height: null }])('fails closed if probe cannot verify video (%j)', async (probe) => {
    const f = fixture(); vi.mocked(f.deps.probe).mockResolvedValue(probe);
    await expect(runMediaVideoJob(f.job, f.deps)).rejects.toBeInstanceOf(UnrecoverableError);
    expect(f.deps.storage.putObject).not.toHaveBeenCalled();
    expect(f.deps.credit.refund).toHaveBeenCalledOnce();
    expect(f.generation.status).toBe('failed');
  });

  it('uses fractional measured duration; unknown duration retains estimated price', async () => {
    for (const durationSec of [2.5, null]) {
      const f = fixture(); vi.mocked(f.deps.probe).mockResolvedValue({ hasVideo: true, durationSec, width: 180, height: 320 });
      await runMediaVideoJob(f.job, f.deps);
      expect(f.generation.actualCost).toBe(durationSec === null ? 800 : 250);
      expect(f.generation.output?.durationSec).toBe(durationSec);
    }
  });

  describe('provider-reported cost', () => {
    const reported = (providerCost: unknown) => async () =>
      ({ data: Buffer.from('mp4'), mime: 'video/mp4', durationSec: 2, providerJobId: 'job-9', providerCost }) as never;

    it('uses providerCost x CREDIT_PER_USD (default 1000) instead of the formula and stores it', async () => {
      const f = fixture(); f.generate.mockImplementationOnce(reported({ amount: 0.3, currency: 'USD' }));
      await runMediaVideoJob(f.job, f.deps);
      expect(f.generation).toMatchObject({ status: 'succeeded', actualCost: 300, providerCost: { amount: 0.3, currency: 'USD' } });
      expect(f.deps.credit.finalize).toHaveBeenCalledWith(800, 300, expect.objectContaining({ generationId: f.generation._id }));
      expect(f.ledger).toEqual([{ type: 'reserve', amount: -800 }, { type: 'deduct', amount: 0 }, { type: 'refund', amount: 500 }]);
    });

    it('honours a custom creditPerUsd and removes float noise', async () => {
      const f = fixture(); f.generate.mockImplementationOnce(reported({ amount: 0.07, currency: 'USD' }));
      await runMediaVideoJob(f.job, { ...f.deps, creditPerUsd: 1000 });
      expect(f.generation.actualCost).toBe(70);
      const g = fixture(); g.generate.mockImplementationOnce(reported({ amount: 0.1, currency: 'USD' }));
      await runMediaVideoJob(g.job, { ...g.deps, creditPerUsd: 2000 });
      expect(g.generation.actualCost).toBe(200);
    });

    it('falls back to the formula when no cost is reported', async () => {
      for (const value of [undefined, null]) {
        const f = fixture(); f.generate.mockImplementationOnce(reported(value));
        await runMediaVideoJob(f.job, f.deps);
        expect(f.generation.actualCost).toBe(200);
        expect(f.generation.providerCost ?? null).toBeNull();
      }
    });

    it('ignores a malformed cost (never fails a paid video) and uses the formula', async () => {
      const f = fixture(); f.generate.mockImplementationOnce(reported({ amount: -5, currency: 'USD' }));
      await runMediaVideoJob(f.job, f.deps);
      expect(f.generation).toMatchObject({ status: 'succeeded', actualCost: 200 });
      expect(f.generation.providerCost ?? null).toBeNull();
      expect(f.deps.logger.warn).toHaveBeenCalledWith(expect.anything(), 'Ignoring malformed provider cost');
    });

    it('cost above the reservation still delivers the video, calls the provider once and settles once', async () => {
      const f = fixture(); f.generate.mockImplementationOnce(reported({ amount: 1.2, currency: 'USD' }));
      await runMediaVideoJob(f.job, f.deps);
      expect(f.provider.calls).toBe(0); // generate was stubbed; the spy saw exactly one call
      expect(f.generate).toHaveBeenCalledTimes(1);
      expect(f.generation).toMatchObject({ status: 'succeeded', actualCost: 1200, providerCost: { amount: 1.2, currency: 'USD' } });
      expect(f.deps.credit.finalize).toHaveBeenCalledOnce();
      expect(f.deps.credit.finalize).toHaveBeenCalledWith(800, 1200, expect.anything());
      expect(f.deps.credit.refund).not.toHaveBeenCalled();
      expect(f.deps.repos.generations.markFailed).not.toHaveBeenCalled();
      expect(f.ledger).toEqual([{ type: 'reserve', amount: -800 }, { type: 'deduct', amount: 0 }]);
      expect(f.deps.logger.warn).toHaveBeenCalledWith(expect.objectContaining({ estimatedCost: 800, actualCost: 1200 }), expect.stringContaining('exceeds reservation'));
      expect(f.published.map((e) => e.type)).toEqual(['status', 'artifact.created']);
    });

    it('settlement failure after a reported cost cannot refund or regenerate', async () => {
      const f = fixture(); f.generate.mockImplementationOnce(reported({ amount: 1.2, currency: 'USD' }));
      vi.mocked(f.deps.credit.finalize).mockRejectedValue(new Error('db down'));
      await expect(runMediaVideoJob(f.job, f.deps)).rejects.toBeInstanceOf(UnrecoverableError);
      await runMediaVideoJob(f.job, { ...f.deps, attemptsMade: 1 });
      expect(f.generate).toHaveBeenCalledTimes(1);
      expect(f.generation.status).toBe('succeeded');
      expect(f.deps.credit.refund).not.toHaveBeenCalled();
    });
  });

  it('passes the generation resolution to the provider and omits it when unset', async () => {
    const f = fixture(); f.generation.params = { durationSec: 8, aspectRatio: '9:16', resolution: '720p' };
    await runMediaVideoJob(f.job, f.deps);
    expect(f.generate.mock.calls[0]?.[0]).toMatchObject({ resolution: '720p' });
    const g = fixture();
    await runMediaVideoJob(g.job, g.deps);
    expect(g.generate.mock.calls[0]?.[0]).not.toHaveProperty('resolution');
  });

  it('stub generation: fake provider, zero cost, no credit movement, still stored + emitted', async () => {
    const f = fixture();
    f.generation.stub = true;
    f.generation.estimatedCost = 0;
    f.ledger.length = 0; // nothing was reserved
    const paidProvider = vi.fn(() => {
      throw new Error('the paid provider must not be called for a stub');
    });
    const fakeProvider = new FakeVideoProvider({ mode: 'success', env: {}, delayMs: 0 });
    const fakeGenerate = vi.spyOn(fakeProvider, 'generate');
    f.deps.getVideoProvider = paidProvider as unknown as Deps['getVideoProvider'];
    f.deps.getStubVideoProvider = vi.fn(() => fakeProvider);

    await runMediaVideoJob(f.job, f.deps);

    expect(paidProvider).not.toHaveBeenCalled();
    expect(fakeProvider.calls).toBe(1);
    expect(f.generation).toMatchObject({
      status: 'succeeded',
      actualCost: 0,
      providerCost: null,
      stub: true,
    });
    expect(f.deps.credit.finalize).not.toHaveBeenCalled();
    expect(f.deps.credit.refund).not.toHaveBeenCalled();
    expect(f.ledger).toEqual([]); // no deduct, no refund
    expect(f.deps.storage.putObject).toHaveBeenCalledOnce();
    expect(f.published.map((e) => e.type)).toEqual(['status', 'artifact.created']);
    expect(f.published[1]).toMatchObject({
      type: 'artifact.created',
      payload: { generationId: f.generation._id },
    });
  });

  it('stub flag on the queue payload alone is ignored for a paid generation', async () => {
    const f = fixture();
    // A stale/forged message must not make a paid generation free: the decision comes from
    // the stored generation.stub (false here).
    f.deps.getStubVideoProvider = vi.fn(() => {
      throw new Error('stub provider must not be used');
    });
    await runMediaVideoJob({ ...f.job, stub: true } as typeof f.job, f.deps);
    expect(f.generate).toHaveBeenCalledTimes(1);
    expect(f.generation.actualCost).toBe(200);
    expect(f.deps.credit.finalize).toHaveBeenCalledOnce();
  });

  it('defaults the stub provider to the fake adapter when getStubVideoProvider is not wired', async () => {
    const f = fixture();
    f.generation.stub = true;
    f.generation.estimatedCost = 0;
    f.ledger.length = 0;
    f.deps.getVideoProvider = vi.fn(() => {
      throw new Error('paid provider must not be called');
    });
    // no getStubVideoProvider: the default FakeVideoProvider path runs
    await runMediaVideoJob(f.job, f.deps);
    expect(f.generation.status).toBe('succeeded');
    expect(f.generation.actualCost).toBe(0);
    expect(f.deps.credit.finalize).not.toHaveBeenCalled();
  });

  it('runs end-to-end with the real Tein adapter over a fake fetch and settles on the provider cost', async () => {
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      'base64',
    );
    const calls: string[] = [];
    const fetchImpl = (async (url: string, init: RequestInit = {}) => {
      calls.push(`${init.method ?? 'GET'} ${url}`);
      if (url === 'https://api.tein.ai/v1/generate') {
        const body = JSON.parse(String(init.body));
        expect(body).toMatchObject({ model: 'magi-2', mode: 'multi_reference', resolution: '720p', duration: 8 });
        expect(body.images).toHaveLength(2);
        return new Response(JSON.stringify({ id: 'gen-w1', status: 'queued' }), { status: 202 });
      }
      if (url === 'https://api.tein.ai/v1/jobs/gen-w1') {
        return new Response(JSON.stringify({
          id: 'gen-w1', status: 'succeeded', data: [{ url: 'https://media.example/w1.mp4' }], usage: { cost: 0.384 },
        }), { status: 200 });
      }
      return new Response(Buffer.from('mp4'), { status: 200 });
    }) as unknown as typeof fetch;
    const tein = new TeinVideoProvider({
      env: { TEIN_API_KEY: 'k' }, fetch: fetchImpl, pollIntervalMs: 0,
      probe: async () => ({ hasVideo: true, durationSec: 8, width: 720, height: 1280 }),
    });
    const f = fixture();
    Object.assign(f.generation, {
      provider: 'tein', model: 'magi-2', params: { durationSec: 8, aspectRatio: '9:16', resolution: '720p' },
    });
    vi.mocked(f.deps.storage.getObject).mockImplementation(async () => Readable.from([png]));
    f.deps.getVideoProvider = vi.fn(() => tein);
    await runMediaVideoJob(f.job, f.deps);
    expect(calls.filter((call) => call.startsWith('POST'))).toHaveLength(1);
    expect(f.generation).toMatchObject({
      status: 'succeeded', providerJobId: 'gen-w1', providerCost: { amount: 0.384, currency: 'USD' },
    });
    expect(f.generation.actualCost).toBeCloseTo(384, 6);
    expect(f.deps.credit.finalize).toHaveBeenCalledWith(800, expect.closeTo(384, 6), expect.anything());
  });

  it('storage failure refunds without another paid call', async () => {
    const f = fixture(); vi.mocked(f.deps.storage.putObject).mockRejectedValue(new Error('private endpoint'));
    await expect(runMediaVideoJob(f.job, f.deps)).rejects.toBeInstanceOf(UnrecoverableError);
    expect(f.provider.calls).toBe(1);
    expect(f.deps.credit.refund).toHaveBeenCalledOnce();
    expect(f.generation.error?.message).toBe(DEFAULT_ERROR_MESSAGES.INTERNAL);
  });

  it('rejects missing reference before calling provider', async () => {
    const f = fixture(); f.generation.referenceImageIds = ['not-owned'];
    await expect(runMediaVideoJob(f.job, f.deps)).rejects.toBeInstanceOf(UnrecoverableError);
    expect(f.provider.calls).toBe(0);
    expect(f.deps.credit.refund).toHaveBeenCalledOnce();
  });

  it('does not settle or emit when watchdog wins terminal transition', async () => {
    const f = fixture();
    vi.mocked(f.deps.repos.generations.markSucceeded).mockResolvedValue(null);
    await runMediaVideoJob(f.job, f.deps);
    expect(f.deps.credit.finalize).not.toHaveBeenCalled();
    expect(f.deps.credit.refund).not.toHaveBeenCalled();
    expect(f.events).toHaveLength(0);
  });

  it.each(['credit', 'publish'] as const)('post-success %s failure cannot refund or regenerate', async (failure) => {
    const f = fixture();
    if (failure === 'credit') vi.mocked(f.deps.credit.finalize).mockRejectedValue(new Error('db down'));
    else vi.mocked(f.deps.publisher.publish).mockRejectedValue(new Error('redis down'));
    await expect(runMediaVideoJob(f.job, f.deps)).rejects.toBeInstanceOf(UnrecoverableError);
    await runMediaVideoJob(f.job, { ...f.deps, attemptsMade: 1 });
    expect(f.generation.status).toBe('succeeded');
    expect(f.provider.calls).toBe(1);
    expect(f.deps.credit.refund).not.toHaveBeenCalled();
    expect(f.deps.repos.generations.markFailed).not.toHaveBeenCalled();
    expect(f.deps.logger.error).toHaveBeenCalled();
  });

  it('validates queue payload before touching repositories', async () => {
    const f = fixture();
    await expect(runMediaVideoJob({ generationId: 'bad' }, f.deps)).rejects.toThrow();
    expect(f.deps.repos.generations.claim).not.toHaveBeenCalled();
  });
});
