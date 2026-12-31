// Real HTTP wiring and @ugc/db repository logic over atomic in-memory collection doubles.
// No secrets, network, Mongo, Redis or paid provider calls.
import { randomUUID } from 'node:crypto';
import {
  Collections, CreateMediaJobResSchema, GetMediaJobResSchema, ProjectSchema, TemplateSchema,
  type Generation, type LedgerEntry, type Run, type VideoPricing,
} from '@ugc/core';
import { createRepositories } from '@ugc/db';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createServer, type ApiContext } from '../../server.js';

function harness(balance = 100) {
  const runId = randomUUID();
  const imageId: string = randomUUID();
  const project = ProjectSchema.parse({
    _id: randomUUID(), title: 'Video', templateSlug: 'demo', templateVersion: null,
    status: 'running', inputValues: {}, note: '', activeRunId: runId,
    referenceImages: [{ id: imageId, slot: 'product', mime: 'image/jpeg', size: 1, key: 'image', createdAt: new Date() }],
    creditAccountId: 'default', createdAt: new Date(), updatedAt: new Date(), completedAt: null,
  });
  const run: Run = {
    _id: runId, projectId: project._id, trigger: 'create', status: 'running', agentModel: 'test-model',
    error: null, createdAt: new Date(), startedAt: new Date(), finishedAt: null,
  };
  const template = TemplateSchema.parse({
    slug: 'demo', name: 'Video', description: '', enabled: true, order: 1,
    inputSchema: { textFields: [], imageSlots: [{ key: 'product', label: 'Ảnh', min: 1, max: 6 }] },
    video: { provider: 'gemini', model: 'gemini-omni-1.1-flash', params: { durationSec: 8 } },
  });
  const state = {
    balance, ledger: [] as LedgerEntry[], generations: [] as Generation[],
    insertError: false, ledgerError: false, refundError: false,
  };
  const collections = {
    [Collections.projects]: { findOne: async () => project },
    [Collections.runs]: { findOne: async (q: { _id: string }) => q._id === runId ? run : null },
    [Collections.creditAccounts]: {
      async findOneAndUpdate(q: { balance?: { $gte: number } }, u: { $inc: { balance: number } }) {
        if (q.balance && state.balance < q.balance.$gte) return null;
        if (u.$inc.balance > 0 && state.refundError) throw new Error('refund unavailable');
        state.balance += u.$inc.balance;
        return { _id: 'default', balance: state.balance };
      },
      countDocuments: async () => 1,
      findOne: async () => ({ _id: 'default', balance: state.balance }),
    },
    [Collections.creditLedger]: {
      async insertOne(doc: LedgerEntry) {
        if (state.ledgerError) throw new Error('ledger unavailable');
        state.ledger.push(doc);
      },
      // T-904: refund idempotency lookup / intent cleanup (insertion order = $natural order).
      findOne: async (q: { generationId: string; type: string }) =>
        state.ledger.find(l => l.generationId === q.generationId && l.type === q.type) ?? null,
      async updateOne(q: { _id: string }, u: { $set: Partial<LedgerEntry> }) {
        Object.assign(state.ledger.find(l => l._id === q._id) ?? {}, u.$set);
      },
      async deleteOne(q: { _id: string }) {
        const i = state.ledger.findIndex(l => l._id === q._id);
        if (i >= 0) state.ledger.splice(i, 1);
      },
    },
    [Collections.generations]: {
      async insertOne(doc: Generation) {
        if (state.insertError) throw new Error('insert unavailable');
        if (state.generations.some(g => g.runId === doc.runId)) throw { code: 11000 };
        state.generations.push(doc);
      },
      findOne: async (q: { _id: string }) => state.generations.find(g => g._id === q._id) ?? null,
      async findOneAndUpdate(q: { _id: string; status: string }, u: { $set: Partial<Generation> }) {
        const g = state.generations.find(g => g._id === q._id && g.status === q.status);
        if (!g) return null;
        Object.assign(g, u.$set);
        return g;
      },
    },
  };
  const db = { collection: (name: string) => collections[name as keyof typeof collections] ?? {} };
  const repos = createRepositories(db as unknown as Parameters<typeof createRepositories>[0]);
  repos.events.insert = vi.fn().mockResolvedValue({ _id: randomUUID(), seq: 1, createdAt: new Date() });
  const add = vi.fn().mockResolvedValue({});
  const forModel = vi.fn((_provider: string, _model: string) => ({ add }));
  const publish = vi.fn().mockResolvedValue(1);
  const logger = { warn: vi.fn(), error: vi.fn(), debug: vi.fn(), info: vi.fn() };
  const config = {
    SERVICE_TOKEN: 'test-token', WEB_ORIGIN: 'http://localhost:3000', AUTH_REQUIRED: false, RATE_VIDEO_PER_MIN: 100,
    VIDEO_PRICING: { 'gemini:gemini-omni-1.1-flash': { perSec: 1 } } as VideoPricing,
    // Rate 1 keeps the credit amounts below equal to the USD prices; the real rate has its own test.
    CREDIT_PER_USD: 1,
  };
  // T-917: template fixed reference images exist unless a test makes statFile fail.
  const statFile = vi.fn(async () => ({ path: 'x', size: 1, updatedAt: new Date() }));
  let count = 0;
  const incr = vi.fn(async () => ++count);
  const app = createServer({
    config, repos, logger, db, storage: {},
    workspace: { getTemplate: vi.fn(async () => template), statFile, },
    redis: { incr, expire: vi.fn(async () => 1), ttl: vi.fn(async () => 30), publish },
    queues: { agentRun: { add: vi.fn() }, mediaVideo: { forModel } },
  } as unknown as ApiContext);
  apps.push(app);
  const body = { projectId: project._id, runId, kind: 'video', params: { prompt: 'Product video', referenceImageIds: [imageId] } };
  const headers = { 'x-service-token': config.SERVICE_TOKEN };
  const post = (payload: unknown = body) => app.inject({ method: 'POST', url: '/internal/media/jobs', headers, payload: payload as object });
  const get = (id: string) => app.inject({ method: 'GET', url: `/internal/media/jobs/${id}`, headers });
  return { app, post, get, body, state, run, project, template, config, add, forModel, publish, logger, incr, repos, statFile };
}
const apps: ReturnType<typeof createServer>[] = [];
afterEach(async () => { await Promise.all(apps.splice(0).map(app => app.close())); });

describe('internal media jobs', () => {
  it('authenticates POST and GET before application validation', async () => {
    const h = harness();
    for (const headers of [{}, { 'x-service-token': 'wrong' }]) {
      expect((await h.app.inject({ method: 'POST', url: '/internal/media/jobs', headers, payload: {} })).statusCode).toBe(401);
      expect((await h.app.inject({ method: 'GET', url: '/internal/media/jobs/bad', headers })).statusCode).toBe(401);
    }
    expect(h.state.ledger).toHaveLength(0);
  });

  it('202 reserves once, records ledger, queues the validated payload and emits running', async () => {
    const h = harness();
    const res = await h.post();
    expect(res.statusCode).toBe(202);
    const body = CreateMediaJobResSchema.parse(res.json());
    expect(body.estimatedCost).toBe(8);
    expect(h.state.balance).toBe(92);
    expect(h.state.ledger).toHaveLength(1);
    expect(h.state.ledger[0]).toMatchObject({ type: 'reserve', amount: -8, generationId: body.jobId });
    expect(h.state.generations[0]).toMatchObject({ agentModel: 'test-model', params: { durationSec: 8, aspectRatio: '9:16' } });
    // T-921: the job goes to the queue of the template's model (gemini-omni-1.1-flash here), never the shared one.
    expect(h.forModel).toHaveBeenCalledWith('gemini', 'gemini-omni-1.1-flash');
    expect(h.add).toHaveBeenCalledWith('media.video.gemini.gemini-omni-1.1-flash', { generationId: body.jobId }, {
      jobId: body.jobId, attempts: 2, backoff: { type: 'exponential', delay: 10000 },
    });
    expect(h.repos.events.insert).toHaveBeenCalledWith(expect.objectContaining({ payload: expect.objectContaining({ step: 'video', state: 'running' }) }));
    expect(GetMediaJobResSchema.parse((await h.get(body.jobId)).json())).toMatchObject({ status: 'queued', result: null, error: null });
  });

  it('402 insufficient balance leaves no generation or ledger', async () => {
    const h = harness(7);
    expect((await h.post()).statusCode).toBe(402);
    expect(h.state).toMatchObject({ balance: 7, generations: [], ledger: [] });
    expect(h.add).not.toHaveBeenCalled();
  });

  it('409 duplicate compensates its reservation and queues only once', async () => {
    const h = harness();
    expect((await h.post()).statusCode).toBe(202);
    expect((await h.post()).json().error.code).toBe('GENERATION_EXISTS');
    expect(h.state.balance).toBe(92);
    expect(h.state.generations).toHaveLength(1);
    expect(h.state.ledger.map(l => l.type)).toEqual(['reserve', 'reserve', 'refund']);
    expect(h.add).toHaveBeenCalledTimes(1);
  });

  it('parallel duplicate requests keep one generation and one net reservation', async () => {
    const h = harness();
    const responses = await Promise.all(Array.from({ length: 10 }, () => h.post()));
    expect(responses.filter(r => r.statusCode === 202)).toHaveLength(1);
    expect(responses.filter(r => r.statusCode === 409)).toHaveLength(9);
    expect(h.state.balance).toBe(92);
    expect(h.state.ledger.reduce((n, l) => n + l.amount, 0)).toBe(-8);
  });

  it('concurrent insufficient-credit requests never overdraw the guarded account', async () => {
    const h = harness(8);
    const responses = await Promise.all(Array.from({ length: 10 }, () => h.post()));
    expect(responses.filter(r => r.statusCode === 202)).toHaveLength(1);
    expect(responses.filter(r => r.statusCode === 402)).toHaveLength(9);
    expect(h.state.balance).toBe(0);
  });

  it('429 includes retryAfterSec and Retry-After without a second debit', async () => {
    const h = harness();
    // Exhaust the configured 100 slots before this request.
    for (let i = 0; i < 100; i++) await h.incr();
    const res = await h.post();
    expect(res.statusCode).toBe(429);
    expect(res.json().error.retryAfterSec).toBe(30);
    expect(res.headers['retry-after']).toBe('30');
    expect(h.state).toMatchObject({ balance: 100, generations: [], ledger: [] });
  });

  it('checks schema before run, run before images, and model before rate', async () => {
    const h = harness();
    h.run.status = 'queued';
    expect((await h.post({})).statusCode).toBe(400);
    h.body.params.referenceImageIds = ['foreign'];
    expect((await h.post()).json().error.code).toBe('RUN_NOT_ACTIVE');
    h.run.status = 'running';
    expect((await h.post()).statusCode).toBe(400);
    h.body.params.referenceImageIds = [h.project.referenceImages[0]!.id];
    h.template.video.params.durationSec = 30;
    expect((await h.post()).statusCode).toBe(400);
    expect(h.incr).not.toHaveBeenCalled();
    expect(h.state.ledger).toHaveLength(0);
  });

  it('unknown or mismatched runs return RUN_NOT_ACTIVE', async () => {
    const h = harness();
    expect((await h.post({ ...h.body, runId: randomUUID() })).json().error.code).toBe('RUN_NOT_ACTIVE');
    expect((await h.post({ ...h.body, projectId: randomUUID() })).json().error.code).toBe('RUN_NOT_ACTIVE');
  });

  it('unpriced and unknown models fail before consuming rate or credit', async () => {
    const h = harness();
    h.config.VIDEO_PRICING = {} as VideoPricing;
    expect((await h.post()).statusCode).toBe(400);
    h.template.video.model = 'unknown';
    expect((await h.post()).statusCode).toBe(400);
    expect(h.incr).not.toHaveBeenCalled();
    expect(h.state.ledger).toHaveLength(0);
  });

  it('valid request overrides use the template model and override duration/aspect', async () => {
    const h = harness();
    const res = await h.post({ ...h.body, params: { ...h.body.params, durationSec: 5, aspectRatio: '16:9' } });
    expect(res.statusCode).toBe(202);
    expect(h.state.generations[0]).toMatchObject({ model: h.template.video.model, params: { durationSec: 5, aspectRatio: '16:9' }, estimatedCost: 5 });
  });

  it('prices by the template resolution and stores it in generation.params', async () => {
    const h = harness();
    h.template.video.resolution = '720p';
    h.config.VIDEO_PRICING = {
      'gemini:gemini-omni-1.1-flash': { perSec: 1, byResolution: { '720p': 3 } },
    } as VideoPricing;
    const res = await h.post();
    expect(res.statusCode).toBe(202);
    expect(res.json().estimatedCost).toBe(24); // 3 credit/s x 8s, not the perSec fallback
    expect(h.state.generations[0]).toMatchObject({ params: { durationSec: 8, aspectRatio: '9:16', resolution: '720p' } });
    expect(h.state.balance).toBe(76);
  });

  it('reserves the USD price converted with CREDIT_PER_USD', async () => {
    const h = harness();
    h.config.CREDIT_PER_USD = 26_000;
    h.config.VIDEO_PRICING = { 'gemini:gemini-omni-1.1-flash': { perSec: 0.0001 } } as VideoPricing;
    const res = await h.post();
    expect(res.statusCode).toBe(202);
    expect(res.json().estimatedCost).toBe(20.8); // 0.0001 USD/s x 8s x 26000
    expect(h.state.balance).toBe(79.2);
  });

  it('falls back to perSec when the resolution has no byResolution price', async () => {
    const h = harness();
    h.template.video.resolution = '720p';
    h.config.VIDEO_PRICING = {
      'gemini:gemini-omni-1.1-flash': { perSec: 2, byResolution: { '1080p': 9 } },
    } as VideoPricing;
    expect((await h.post()).json().estimatedCost).toBe(16);
  });

  it('400 before rate limit/credit when the resolution has no price and no perSec', async () => {
    const h = harness();
    h.template.video.resolution = '720p';
    h.config.VIDEO_PRICING = {
      'gemini:gemini-omni-1.1-flash': { byResolution: { '1080p': 9 } },
    } as VideoPricing;
    expect((await h.post()).statusCode).toBe(400);
    expect(h.incr).not.toHaveBeenCalled();
    expect(h.state).toMatchObject({ balance: 100, generations: [], ledger: [] });
  });

  it('400 when the template resolution is not supported by the model', async () => {
    const h = harness();
    h.template.video.resolution = '1080p'; // gemini catalog lists 720p only
    const res = await h.post();
    expect(res.statusCode).toBe(400);
    expect(JSON.stringify(res.json())).toContain('resolution 1080p');
    expect(h.incr).not.toHaveBeenCalled();
    expect(h.state.ledger).toHaveLength(0);
  });

  it('template without resolution keeps old behaviour (no params.resolution)', async () => {
    const h = harness();
    expect((await h.post()).statusCode).toBe(202);
    expect(h.state.generations[0]!.params).toEqual({ durationSec: 8, aspectRatio: '9:16' });
  });

  it('generation insert failure compensates the reserve', async () => {
    const h = harness();
    h.state.insertError = true;
    expect((await h.post()).statusCode).toBe(500);
    expect(h.state.balance).toBe(100);
    expect(h.state.generations).toHaveLength(0);
    expect(h.state.ledger.map(l => l.type)).toEqual(['reserve', 'refund']);
  });

  it('enqueue failure atomically cancels queued work and refunds', async () => {
    const h = harness();
    h.add.mockRejectedValue(new Error('queue unavailable'));
    expect((await h.post()).statusCode).toBe(500);
    expect(h.state.balance).toBe(100);
    expect(h.state.generations[0]!.status).toBe('failed');
    expect(h.state.ledger.map(l => l.type)).toEqual(['reserve', 'refund']);
  });

  it.each(['running', 'succeeded', 'failed'] as const)('ambiguous enqueue error leaves %s settlement to the worker', async status => {
    const h = harness();
    h.add.mockImplementation(async () => {
      h.state.generations[0]!.status = status;
      throw new Error('ack lost');
    });
    expect((await h.post()).statusCode).toBe(500);
    expect(h.state.balance).toBe(92);
    expect(h.state.ledger.map(l => l.type)).toEqual(['reserve']);
  });

  it('zero-price enqueue failure does not call refund(0)', async () => {
    const h = harness();
    h.config.VIDEO_PRICING['gemini:gemini-omni-1.1-flash'] = { perSec: 0 };
    h.add.mockRejectedValue(new Error('queue unavailable'));
    expect((await h.post()).statusCode).toBe(500);
    expect(h.state.balance).toBe(100);
    expect(h.state.ledger.map(l => l.type)).toEqual(['reserve']);
    expect(h.logger.error).not.toHaveBeenCalledWith(expect.anything(), expect.stringContaining('compensation failed'));
  });

  it('event failure does not undo an accepted job', async () => {
    const h = harness();
    h.publish.mockRejectedValue(new Error('publish unavailable'));
    expect((await h.post()).statusCode).toBe(202);
    expect(h.state.balance).toBe(92);
    expect(h.state.generations[0]!.status).toBe('queued');
    expect(h.logger.warn).toHaveBeenCalled();
  });

  it('GET returns succeeded output, failed error, 404 missing and 400 malformed id', async () => {
    const h = harness();
    const id = (await h.post()).json().jobId;
    const g = h.state.generations[0]!;
    g.status = 'succeeded';
    g.output = { key: 'video', mime: 'video/mp4', durationSec: 7.5, sizeBytes: 10 };
    expect((await h.get(id)).json().result).toEqual({ videoUrl: `/api/projects/${h.project._id}/video`, durationSec: 7.5 });
    g.status = 'failed';
    g.error = { code: 'TIMEOUT', message: 'Quá thời gian.' };
    expect((await h.get(id)).json()).toMatchObject({ result: null, error: g.error });
    expect((await h.get(randomUUID())).statusCode).toBe(404);
    expect((await h.get('bad')).statusCode).toBe(400);
  });

  // T-904: the former DB debit loss (100 → 92) is fixed; reserve compensates its debit.
  it('reserve ledger insertion failure no longer loses the debit', async () => {
    const h = harness();
    h.state.ledgerError = true;
    expect((await h.post()).statusCode).toBe(500);
    expect(h.state.balance).toBe(100);
    expect(h.state.generations).toHaveLength(0);
    expect(h.state.ledger).toHaveLength(0);
  });

  it('logs failed enqueue settlement for reconciliation rather than blind retry/double refund', async () => {
    const h = harness();
    h.state.refundError = true;
    h.add.mockRejectedValue(new Error('queue unavailable'));
    expect((await h.post()).statusCode).toBe(500);
    expect(h.state.balance).toBe(92);
    expect(h.logger.error).toHaveBeenCalledWith(expect.objectContaining({ estimatedCost: 8 }), expect.stringContaining('compensation failed'));
  });

  // --- T-917: fixed reference images + per-model prompt limit ---------------------------------
  const fixedRef = (key: string) => ({ key, file: `ref-${key}.jpg`, label: `Ảnh ${key}`, role: `role ${key}` });

  it('accepts fixed:<key> ids mixed with customer images and stores them in the given order', async () => {
    const h = harness();
    h.template.fixedReferences = [fixedRef('size'), fixedRef('style')];
    const customer = h.project.referenceImages[0]!.id;
    const ids = ['fixed:style', customer, 'fixed:size'];
    const res = await h.post({ ...h.body, params: { ...h.body.params, referenceImageIds: ids } });
    expect(res.statusCode).toBe(202);
    expect(h.state.generations[0]!.referenceImageIds).toEqual(ids);
    expect(h.statFile).toHaveBeenCalledWith('templates/demo/ref-style.jpg');
    expect(h.statFile).toHaveBeenCalledWith('templates/demo/ref-size.jpg');
  });

  it('a template with only fixed images runs without any customer image', async () => {
    const h = harness();
    h.template.inputSchema.imageSlots = [];
    h.template.fixedReferences = [fixedRef('size')];
    h.project.referenceImages = [];
    const res = await h.post({ ...h.body, params: { ...h.body.params, referenceImageIds: ['fixed:size'] } });
    expect(res.statusCode).toBe(202);
  });

  it('400 for a fixed id the template does not declare, before rate limit and credit', async () => {
    const h = harness();
    h.template.fixedReferences = [fixedRef('size')];
    const res = await h.post({ ...h.body, params: { ...h.body.params, referenceImageIds: ['fixed:nope'] } });
    expect(res.statusCode).toBe(400);
    expect(JSON.stringify(res.json())).toContain('fixed:nope');
    expect(h.incr).not.toHaveBeenCalled();
    expect(h.state).toMatchObject({ balance: 100, generations: [], ledger: [] });
  });

  it('400 naming the image when the fixed file is gone from the template folder', async () => {
    const h = harness();
    h.template.fixedReferences = [fixedRef('size')];
    h.statFile.mockRejectedValue(Object.assign(new Error('missing'), { code: 'ENOENT' }));
    const res = await h.post({ ...h.body, params: { ...h.body.params, referenceImageIds: ['fixed:size'] } });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.message).toContain('Ảnh size');
    expect(h.state).toMatchObject({ balance: 100, generations: [], ledger: [] });
  });

  it('400 for a duplicated id (the order is the model Image 1..N)', async () => {
    const h = harness();
    h.template.fixedReferences = [fixedRef('size')];
    const res = await h.post({ ...h.body, params: { ...h.body.params, referenceImageIds: ['fixed:size', 'fixed:size'] } });
    expect(res.statusCode).toBe(400);
    expect(h.state.generations).toHaveLength(0);
  });

  it('400 when customer + fixed images exceed the model limit (gemini: 6)', async () => {
    const h = harness();
    h.template.fixedReferences = Array.from({ length: 6 }, (_, i) => fixedRef(`r${i}`));
    const ids = [h.project.referenceImages[0]!.id, ...h.template.fixedReferences.map(r => `fixed:${r.key}`)];
    const res = await h.post({ ...h.body, params: { ...h.body.params, referenceImageIds: ids } });
    expect(res.statusCode).toBe(400);
    expect(JSON.stringify(res.json())).toContain('reference image count 7');
    expect(h.incr).not.toHaveBeenCalled();
  });

  it('a ~10 000 character prompt passes for a model with no documented limit (default 20 000)', async () => {
    const h = harness();
    const prompt = 'x'.repeat(10_000);
    const res = await h.post({ ...h.body, params: { ...h.body.params, prompt } });
    expect(res.statusCode).toBe(202);
    expect(h.state.generations[0]!.masterPrompt).toHaveLength(10_000);
  });

  it('rejects a prompt over the model limit with the numbers the agent needs to shorten it', async () => {
    const h = harness();
    const res = await h.post({ ...h.body, params: { ...h.body.params, prompt: 'x'.repeat(20_001) } });
    expect(res.statusCode).toBe(400);
    const error = res.json().error;
    expect(error.code).toBe('INVALID_PARAMS');
    expect(error.message).toContain('20001');
    expect(error.message).toContain('20000');
    expect(h.incr).not.toHaveBeenCalled();
    expect(h.state).toMatchObject({ balance: 100, generations: [], ledger: [] });
  });

  it('applies the documented limit of the template model (MAGI-2: 15 000)', async () => {
    const h = harness();
    h.template.video = { provider: 'tein', model: 'magi-2', params: { durationSec: 8, aspectRatio: '9:16' } };
    h.config.VIDEO_PRICING = { 'tein:magi-2': { perSec: 1 } } as VideoPricing;
    const ok = await h.post({ ...h.body, params: { ...h.body.params, prompt: 'x'.repeat(15_000) } });
    expect(ok.statusCode).toBe(202);
    const h2 = harness();
    h2.template.video = { provider: 'tein', model: 'magi-2', params: { durationSec: 8, aspectRatio: '9:16' } };
    h2.config.VIDEO_PRICING = { 'tein:magi-2': { perSec: 1 } } as VideoPricing;
    const bad = await h2.post({ ...h2.body, params: { ...h2.body.params, prompt: 'x'.repeat(15_001) } });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error.message).toContain('15000');
  });
  it('routes each model to its own queue (T-921): MAGI-2 -> media.video.tein.magi-2', async () => {
    const h = harness();
    h.template.video = { provider: 'tein', model: 'magi-2', params: { durationSec: 8, aspectRatio: '9:16' } };
    h.config.VIDEO_PRICING = { 'tein:magi-2': { perSec: 1 } } as VideoPricing;
    const res = await h.post();
    expect(res.statusCode).toBe(202);
    expect(h.forModel).toHaveBeenCalledTimes(1);
    expect(h.forModel).toHaveBeenCalledWith('tein', 'magi-2');
    expect(h.add.mock.calls[0]?.[0]).toBe('media.video.tein.magi-2');
  });
});

describe('internal media jobs: reference image limit per model (T-944)', () => {
  function manyImages(provider: 'higgsfield' | 'tein', model: string, count: number) {
    const h = harness();
    h.template.video.provider = provider;
    h.template.video.model = model;
    h.template.inputSchema.imageSlots[0]!.max = 14;
    h.config.VIDEO_PRICING[`${provider}:${model}`] = { perSec: 1 };
    const [first] = h.project.referenceImages;
    h.project.referenceImages = Array.from({ length: count }, (_, i) => ({ ...first!, id: `img-${i}` }));
    const referenceImageIds = h.project.referenceImages.map((image) => image.id);
    return { h, res: h.post({ ...h.body, params: { prompt: 'Product video', referenceImageIds } }) };
  }

  it('accepts 14 ids when the model allows 50', async () => {
    const { h, res } = manyImages('higgsfield', 'alibaba/happy-wan/reference-to-video', 14);
    expect((await res).statusCode).toBe(202);
    expect(h.state.generations[0]!.referenceImageIds).toHaveLength(14);
  });

  it('rejects 14 ids for a model that takes 10, without reserving credit', async () => {
    const { h, res } = manyImages('tein', 'magi-2', 14);
    const response = await res;
    expect(response.statusCode).toBe(400);
    expect(JSON.stringify(response.json())).toContain('reference image count 14 out of range 0-10');
    expect(h.state.ledger).toHaveLength(0);
  });
});
