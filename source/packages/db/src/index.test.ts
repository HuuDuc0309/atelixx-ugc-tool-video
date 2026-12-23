// Integration tests against a real Mongo (T-003 container). MONGO_URL from env, else built
// from env/infra.env. Skipped if Mongo is unreachable. Each run uses a unique db, dropped after.
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { AppError, DEFAULT_CREDIT_ACCOUNT_ID, buildGenerationCosts, type ReferenceImage } from '@ugc/core';
import { MongoClient, type Db } from 'mongodb';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PACKAGE_NAME,
  closeDb,
  connectDb,
  createRepositories,
  ensureIndexes,
  getDb,
  seed,
  seedDefaults,
  toRunEvent,
  type InsertGenerationInput,
  type InsertVoiceClipInput,
  type Repositories,
} from './index.js';
import { isDuplicateKeyError } from './util.js';

function resolveTestMongoUrl(): string | null {
  if (process.env.MONGO_URL) return process.env.MONGO_URL;
  try {
    const file = fileURLToPath(new URL('../../../../env/infra.env', import.meta.url));
    const vars: Record<string, string> = {};
    for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
      const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
      if (m?.[1]) vars[m[1]] = (m[2] ?? '').replace(/^["']|["']$/g, '');
    }
    const user = vars.MONGO_ROOT_USER;
    const pass = vars.MONGO_ROOT_PASSWORD;
    if (!user || !pass) return null;
    const port = vars.MONGO_HOST_PORT || '27017';
    return `mongodb://${encodeURIComponent(user)}:${encodeURIComponent(pass)}@localhost:${port}/?authSource=admin`;
  } catch {
    return null;
  }
}

async function tryConnect(url: string | null): Promise<MongoClient | null> {
  if (!url) return null;
  const c = new MongoClient(url, { serverSelectionTimeoutMS: 2000 });
  try {
    await c.connect();
    await c.db('admin').command({ ping: 1 });
    return c;
  } catch {
    await c.close().catch(() => {});
    return null;
  }
}

const MONGO_URL = resolveTestMongoUrl();
const client = await tryConnect(MONGO_URL);
const N = 20;

describe('@ugc/db (no Mongo needed)', () => {
  it('exports package name', () => {
    expect(PACKAGE_NAME).toBe('@ugc/db');
  });
  it('detects duplicate key errors', () => {
    expect(isDuplicateKeyError({ code: 11000 })).toBe(true);
    expect(isDuplicateKeyError(new Error('x'))).toBe(false);
  });
  it('getDb throws before connect', () => {
    expect(() => getDb()).toThrow(/not connected/);
  });
});

describe.skipIf(!client)('@ugc/db with MongoDB', () => {
  const dbName = `ugc_test_${randomUUID().replace(/-/g, '').slice(0, 12)}`;
  let db: Db;
  let repos: Repositories;

  beforeAll(async () => {
    db = client!.db(dbName);
    await seed(db, { defaultCreditBalance: 100 });
    repos = createRepositories(db);
  });

  afterAll(async () => {
    await client?.db(dbName).dropDatabase();
    await client?.close();
  });

  beforeEach(async () => {
    // Reset the default account to 100 for each test.
    await repos.collections.creditAccounts.updateOne(
      { _id: DEFAULT_CREDIT_ACCOUNT_ID },
      { $set: { balance: 100 } },
    );
  });

  function genInput(
    runId: string,
    over: Partial<InsertGenerationInput> = {},
  ): InsertGenerationInput {
    return {
      projectId: randomUUID(),
      runId,
      templateSlug: 'tpl-a',
      templateVersion: null,
      provider: 'gemini',
      model: 'omni',
      agentModel: 'claude-x',
      masterPrompt: 'prompt',
      referenceImageIds: [],
      params: { durationSec: 8, aspectRatio: '9:16' },
      estimatedCost: 10,
      ...over,
    };
  }

  describe('client', () => {
    it('connectDb / getDb / closeDb', async () => {
      const d = await connectDb(MONGO_URL!, { dbName });
      expect(getDb()).toBe(d);
      expect(await connectDb(MONGO_URL!, { dbName })).toBe(d);
      await closeDb();
      expect(() => getDb()).toThrow();
    });
  });

  describe('indexes + seed', () => {
    it('creates contract unique indexes (idempotent)', async () => {
      await ensureIndexes(db);
      const gen = await db.collection('generations').indexes();
      expect(gen.find((i) => i.key.runId === 1)?.unique).toBe(true);
      const ev = await db.collection('run_events').indexes();
      expect(ev.find((i) => i.key.projectId === 1 && i.key.seq === 1)?.unique).toBe(true);
      const voice = await db.collection('voice_clips').indexes();
      expect(voice.find((i) => i.key.runId === 1)?.unique).toBe(true);
    });

    it('seedDefaults is idempotent and never overwrites balance', async () => {
      await repos.collections.creditAccounts.updateOne(
        { _id: DEFAULT_CREDIT_ACCOUNT_ID },
        { $set: { balance: 42 } },
      );
      expect(await seedDefaults(db, { defaultCreditBalance: 999 })).toBe(false);
      expect(await repos.credit.getBalance()).toBe(42);
      const fresh = client!.db(`${dbName}_seed`);
      try {
        expect(await seedDefaults(fresh, { defaultCreditBalance: 7 })).toBe(true);
        expect(await seedDefaults(fresh, { defaultCreditBalance: 8 })).toBe(false);
        const acc = await fresh.collection('credit_accounts').findOne({ _id: 'default' as never });
        expect(acc).toMatchObject({ name: 'Default', balance: 7 });
      } finally {
        await fresh.dropDatabase();
      }
    });
  });

  describe('projects', () => {
    it('create / get / setInput / pushReferenceImages', async () => {
      const p = await repos.projects.create({ title: 'T', templateSlug: 'tpl-a' });
      expect(p).toMatchObject({ status: 'draft', creditAccountId: 'default', activeRunId: null });
      await repos.projects.setInput(p._id, {
        inputValues: { name: 'Grow' },
        note: 'hi',
        templateVersion: 'v1',
      });
      const img: ReferenceImage = {
        id: randomUUID(),
        slot: 'product',
        mime: 'image/png',
        size: 10,
        key: `projects/${p._id}/inputs/x.png`,
        createdAt: new Date(),
      };
      await repos.projects.pushReferenceImages(p._id, [img]);
      const got = await repos.projects.get(p._id);
      expect(got).toMatchObject({
        inputValues: { name: 'Grow' },
        note: 'hi',
        templateVersion: 'v1',
      });
      expect(got?.referenceImages).toHaveLength(1);
      await expect(repos.projects.getOrThrow(randomUUID())).rejects.toMatchObject({
        code: 'NOT_FOUND',
      });
    });

    it('lock draft→running succeeds exactly once under parallel calls', async () => {
      const p = await repos.projects.create({ title: 'T', templateSlug: 'tpl-a' });
      const results = await Promise.allSettled(
        Array.from({ length: N }, (_, i) => repos.projects.lock(p._id, `run-${i}`)),
      );
      const ok = results.filter((r) => r.status === 'fulfilled');
      const failed = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
      expect(ok).toHaveLength(1);
      expect(failed).toHaveLength(N - 1);
      for (const f of failed) {
        expect(f.reason).toBeInstanceOf(AppError);
        expect(f.reason.code).toBe('PROJECT_LOCKED');
      }
      const got = await repos.projects.get(p._id);
      expect(got?.status).toBe('running');
      // After lock, input edits are rejected.
      await expect(
        repos.projects.setInput(p._id, { inputValues: {}, note: '', templateVersion: null }),
      ).rejects.toMatchObject({ code: 'PROJECT_LOCKED' });
      await expect(repos.projects.lock(randomUUID(), 'r')).rejects.toMatchObject({
        code: 'NOT_FOUND',
      });
    });

    it('setStatus sets completedAt and honours expectedStatus', async () => {
      const p = await repos.projects.create({ title: 'T', templateSlug: 'tpl-a' });
      expect(
        await repos.projects.setStatus(p._id, 'completed', { expectedStatus: 'running' }),
      ).toBe(false);
      await repos.projects.lock(p._id, 'r1');
      expect(
        await repos.projects.setStatus(p._id, 'completed', { expectedStatus: 'running' }),
      ).toBe(true);
      const got = await repos.projects.get(p._id);
      expect(got?.status).toBe('completed');
      expect(got?.completedAt).toBeInstanceOf(Date);
    });

    it('list uses a createdAt cursor, newest first', async () => {
      const slug = `list-${randomUUID().slice(0, 6)}`;
      for (let i = 0; i < 5; i++) {
        await repos.projects.create({ title: `P${i}`, templateSlug: slug });
        await new Promise((r) => setTimeout(r, 3));
      }
      const page1 = await repos.projects.list({ limit: 2 });
      expect(page1.items).toHaveLength(2);
      expect(page1.nextCursor).toBeInstanceOf(Date);
      const page2 = await repos.projects.list({ limit: 2, cursor: page1.nextCursor });
      expect(page2.items[0]!.createdAt.getTime()).toBeLessThan(page1.items[1]!.createdAt.getTime());
    });
  });

  describe('messages + runs', () => {
    it('messages insert/list', async () => {
      const projectId = randomUUID();
      await repos.messages.insert({ projectId, role: 'user', text: 'a' });
      await repos.messages.insert({ projectId, role: 'assistant', text: 'b', runId: 'r' });
      const list = await repos.messages.listByProject(projectId);
      expect(list.map((m) => m.text)).toEqual(['a', 'b']);
    });

    it('run start only once, finish only once', async () => {
      const run = await repos.runs.create({ projectId: randomUUID() });
      expect(run.status).toBe('queued');
      const results = await Promise.allSettled(
        Array.from({ length: N }, () => repos.runs.start(run._id, 'm')),
      );
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      expect(
        results.every(
          (r) => r.status === 'fulfilled' || (r.reason as AppError).code === 'RUN_NOT_ACTIVE',
        ),
      ).toBe(true);
      const finished = await repos.runs.finish(run._id, {
        status: 'failed',
        error: { code: 'TIMEOUT', message: 'x' },
      });
      expect(finished).toMatchObject({ status: 'failed', error: { code: 'TIMEOUT' } });
      expect(await repos.runs.finish(run._id, { status: 'completed' })).toBeNull();
      expect((await repos.runs.latestForProject(run.projectId))?._id).toBe(run._id);
    });

    it('markAgentFinished stamps a running run once and never touches a closed run (T-920 handoff)', async () => {
      const run = await repos.runs.create({ projectId: randomUUID() });
      expect(await repos.runs.markAgentFinished(run._id)).toBeNull(); // still queued
      await repos.runs.start(run._id, 'm');
      const results = await Promise.all(Array.from({ length: N }, () => repos.runs.markAgentFinished(run._id)));
      expect(results.filter((r) => r !== null)).toHaveLength(1);
      const stamped = await repos.runs.get(run._id);
      expect(stamped?.status).toBe('running');
      expect(stamped?.agentFinishedAt).toBeInstanceOf(Date);

      const other = await repos.runs.create({ projectId: randomUUID() });
      await repos.runs.start(other._id, 'm');
      await repos.runs.finish(other._id, { status: 'completed' });
      expect(await repos.runs.markAgentFinished(other._id)).toBeNull(); // the worker won the race
      expect((await repos.runs.get(other._id))?.agentFinishedAt ?? null).toBeNull();
    });
  });

  describe('counters + events', () => {
    it('nextSeq gives unique consecutive values under parallel calls (fresh counter)', async () => {
      const projectId = randomUUID();
      const seqs = await Promise.all(
        Array.from({ length: 50 }, () => repos.counters.nextSeq(projectId)),
      );
      expect([...seqs].sort((a, b) => a - b)).toEqual(Array.from({ length: 50 }, (_, i) => i + 1));
      expect(await repos.counters.currentSeq(projectId)).toBe(50);
    });

    it('events insert (parallel) + listAfter + lastSeq', async () => {
      const projectId = randomUUID();
      await Promise.all(
        Array.from({ length: 10 }, () =>
          repos.events.insert({
            projectId,
            runId: 'r',
            type: 'status',
            payload: { step: 'agent', state: 'running', message: 'x' },
          }),
        ),
      );
      expect(await repos.events.lastSeq(projectId)).toBe(10);
      const after = await repos.events.listAfter(projectId, 7);
      expect(after.map((e) => e.seq)).toEqual([8, 9, 10]);
      const wire = toRunEvent(after[0]!);
      expect(wire).toMatchObject({ id: after[0]!._id, seq: 8, type: 'status' });
      expect(typeof wire.createdAt).toBe('string');
      await expect(
        repos.events.insert({ projectId, runId: null, type: 'status', payload: {} as never }),
      ).rejects.toThrow();
    });
  });

  describe('credit', () => {
    it('reserve never makes balance negative under parallel calls', async () => {
      // balance 100, 20 parallel reserves of 15 → exactly 6 succeed, balance 10.
      const results = await Promise.allSettled(
        Array.from({ length: N }, () => repos.credit.reserve(15, { note: 'p' })),
      );
      const ok = results.filter((r) => r.status === 'fulfilled');
      const failed = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
      expect(ok).toHaveLength(6);
      for (const f of failed) expect((f.reason as AppError).code).toBe('INSUFFICIENT_CREDIT');
      expect(await repos.credit.getBalance()).toBe(10);
    });

    it('reserve writes ledger with negative amount; refund restores', async () => {
      const genId = randomUUID();
      const r = await repos.credit.reserve(30, { generationId: genId, runId: 'r' });
      expect(r.balance).toBe(70);
      expect(r.ledger).toMatchObject({ type: 'reserve', amount: -30, balanceAfter: 70 });
      const f = await repos.credit.refund(30, { generationId: genId, note: 'fail' });
      expect(f.balance).toBe(100);
      const entries = await repos.credit.listLedgerByGeneration(genId);
      expect(entries.map((e) => [e.type, e.amount])).toEqual([
        ['reserve', -30],
        ['refund', 30],
      ]);
    });

    // T-904: no money may disappear when the ledger write fails after the debit.
    it('reserve: ledger insert failure compensates the debit (100 → 100)', async () => {
      const ledgerCountBefore = await repos.collections.creditLedger.countDocuments({});
      const spy = vi
        .spyOn(repos.collections.creditLedger, 'insertOne')
        .mockRejectedValueOnce(new Error('ledger unavailable'));
      try {
        await expect(repos.credit.reserve(8, { generationId: randomUUID() })).rejects.toThrow(
          'ledger unavailable',
        );
      } finally {
        spy.mockRestore();
      }
      expect(await repos.credit.getBalance()).toBe(100);
      expect(await repos.collections.creditLedger.countDocuments({})).toBe(ledgerCountBefore);
    });

    it('reserve: failed compensation still throws the original error and exposes compensationError', async () => {
      const ledgerSpy = vi
        .spyOn(repos.collections.creditLedger, 'insertOne')
        .mockRejectedValueOnce(new Error('ledger unavailable'));
      const accounts = repos.collections.creditAccounts;
      const realFindOneAndUpdate = accounts.findOneAndUpdate.bind(accounts);
      let calls = 0;
      const accSpy = vi.spyOn(accounts, 'findOneAndUpdate').mockImplementation(((...args: unknown[]) =>
        ++calls === 1
          ? (realFindOneAndUpdate as (...a: unknown[]) => unknown)(...args)
          : Promise.reject(new Error('mongo down'))) as never);
      let caught: unknown;
      try {
        await repos.credit.reserve(8).catch((e: unknown) => (caught = e));
      } finally {
        ledgerSpy.mockRestore();
        accSpy.mockRestore();
      }
      expect((caught as Error).message).toBe('ledger unavailable');
      expect(((caught as { compensationError?: Error }).compensationError)?.message).toBe('mongo down');
      // Documented residual risk: debit stays, surfaced for reconciliation.
      expect(await repos.credit.getBalance()).toBe(92);
    });

    it('refund is idempotent per generationId (twice / parallel → credited once)', async () => {
      const genId = randomUUID();
      await repos.credit.reserve(30, { generationId: genId });
      const first = await repos.credit.refund(30, { generationId: genId });
      const second = await repos.credit.refund(30, { generationId: genId });
      expect(first.balance).toBe(100);
      expect(second.balance).toBe(100);
      expect(second.ledger._id).toBe(first.ledger._id);
      expect(first.ledger).toMatchObject({ type: 'refund', amount: 30, balanceAfter: 100 });
      expect(await repos.credit.getBalance()).toBe(100);

      const genId2 = randomUUID();
      await repos.credit.reserve(10, { generationId: genId2 });
      const results = await Promise.all(
        Array.from({ length: 8 }, () => repos.credit.refund(10, { generationId: genId2 })),
      );
      expect(new Set(results.map((r) => r.ledger._id)).size).toBe(1);
      expect(await repos.credit.getBalance()).toBe(100);
      const refunds = (await repos.credit.listLedgerByGeneration(genId2)).filter(
        (e) => e.type === 'refund',
      );
      expect(refunds).toHaveLength(1);
      expect(refunds[0]!.balanceAfter).toBe(100);
    });

    it('refund: failed $inc removes the intent so a retry can still refund', async () => {
      const genId = randomUUID();
      await repos.credit.reserve(25, { generationId: genId });
      const accounts = repos.collections.creditAccounts;
      const spy = vi
        .spyOn(accounts, 'findOneAndUpdate')
        .mockRejectedValueOnce(new Error('mongo blip'));
      try {
        await expect(repos.credit.refund(25, { generationId: genId })).rejects.toThrow('mongo blip');
      } finally {
        spy.mockRestore();
      }
      expect(await repos.credit.getBalance()).toBe(75);
      expect(
        (await repos.credit.listLedgerByGeneration(genId)).filter((e) => e.type === 'refund'),
      ).toHaveLength(0);
      expect((await repos.credit.refund(25, { generationId: genId })).balance).toBe(100);
    });

    it('deduct: equal cost → deduct 0, cheaper → refund difference', async () => {
      await repos.credit.reserve(20);
      const eq = await repos.credit.deduct(20, 20, { generationId: 'g1' });
      expect(eq).toMatchObject({
        balance: 80,
        refund: null,
        deduct: { type: 'deduct', amount: 0 },
      });
      const less = await repos.credit.deduct(20, 12, { generationId: 'g2' });
      expect(less.balance).toBe(88);
      expect(less.refund).toMatchObject({ type: 'refund', amount: 8, balanceAfter: 88 });
      const over = await repos.credit.deduct(20, 25, { generationId: 'g3' });
      expect(over.balance).toBe(88);
      expect(over.refund).toBeNull();
    });

    it('adjust: positive → refund ledger, negative → deduct ledger, guarded', async () => {
      const up = await repos.credit.adjust(50, { note: 'top up' });
      expect(up).toMatchObject({ balance: 150, ledger: { type: 'refund', amount: 50 } });
      const down = await repos.credit.adjust(-40, { note: 'fix' });
      expect(down).toMatchObject({ balance: 110, ledger: { type: 'deduct', amount: -40 } });
      await expect(repos.credit.adjust(-1000, { note: 'x' })).rejects.toMatchObject({
        code: 'INSUFFICIENT_CREDIT',
      });
      await expect(repos.credit.adjust(0, { note: 'x' })).rejects.toMatchObject({
        code: 'INVALID_PARAMS',
      });
      expect(await repos.credit.getBalance()).toBe(110);
      const page = await repos.credit.listLedger({ limit: 1 });
      expect(page.items).toHaveLength(1);
    });

    it('unknown account → NOT_FOUND', async () => {
      await expect(repos.credit.reserve(1, { accountId: 'nope' })).rejects.toMatchObject({
        code: 'NOT_FOUND',
      });
    });
  });

  describe('generations', () => {
    it('duplicate generation per runId → AppError GENERATION_EXISTS (parallel)', async () => {
      const runId = randomUUID();
      const results = await Promise.allSettled(
        Array.from({ length: N }, () => repos.generations.insert(genInput(runId))),
      );
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      for (const r of results) {
        if (r.status === 'rejected') {
          expect(r.reason).toBeInstanceOf(AppError);
          expect((r.reason as AppError).code).toBe('GENERATION_EXISTS');
        }
      }
      expect(await repos.collections.generations.countDocuments({ runId })).toBe(1);
    });

    it('createGenerationWithReserve compensates credit on duplicate (parallel)', async () => {
      const runId = randomUUID();
      const results = await Promise.allSettled(
        Array.from({ length: 5 }, () => repos.createGenerationWithReserve(genInput(runId))),
      );
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      for (const r of results) {
        if (r.status === 'rejected') expect((r.reason as AppError).code).toBe('GENERATION_EXISTS');
      }
      // Only one reservation of 10 remains.
      expect(await repos.credit.getBalance()).toBe(90);
    });

    it('createGenerationWithReserve: reserve ledger failure → no generation, balance unchanged', async () => {
      const runId = randomUUID();
      const spy = vi
        .spyOn(repos.collections.creditLedger, 'insertOne')
        .mockRejectedValueOnce(new Error('ledger unavailable'));
      try {
        await expect(repos.createGenerationWithReserve(genInput(runId))).rejects.toThrow(
          'ledger unavailable',
        );
      } finally {
        spy.mockRestore();
      }
      expect(await repos.generations.getByRunId(runId)).toBeNull();
      expect(await repos.credit.getBalance()).toBe(100);
    });

    it('createGenerationWithReserve: failed compensation keeps the original GENERATION_EXISTS', async () => {
      const runId = randomUUID();
      await repos.createGenerationWithReserve(genInput(runId));
      const accounts = repos.collections.creditAccounts;
      const realFindOneAndUpdate = accounts.findOneAndUpdate.bind(accounts);
      let calls = 0;
      const spy = vi.spyOn(accounts, 'findOneAndUpdate').mockImplementation(((...args: unknown[]) =>
        ++calls === 1
          ? (realFindOneAndUpdate as (...a: unknown[]) => unknown)(...args)
          : Promise.reject(new Error('mongo down'))) as never);
      let caught: unknown;
      try {
        await repos.createGenerationWithReserve(genInput(runId)).catch((e: unknown) => (caught = e));
      } finally {
        spy.mockRestore();
      }
      expect(caught).toMatchObject({ code: 'GENERATION_EXISTS' });
      expect((caught as { compensationError?: Error }).compensationError?.message).toBe('mongo down');
    });

    it('createGenerationWithReserve: insufficient credit → no generation', async () => {
      const runId = randomUUID();
      await expect(
        repos.createGenerationWithReserve(genInput(runId, { estimatedCost: 1000 })),
      ).rejects.toMatchObject({ code: 'INSUFFICIENT_CREDIT' });
      expect(await repos.generations.getByRunId(runId)).toBeNull();
      expect(await repos.credit.getBalance()).toBe(100);
    });

    it('status transitions are guarded (only one terminal winner)', async () => {
      const g = await repos.generations.insert(genInput(randomUUID()));
      const r1 = await repos.generations.markRunning(g._id);
      expect(r1?.status).toBe('running');
      const startedAt = r1!.startedAt;
      const r2 = await repos.generations.markRunning(g._id);
      expect(r2?.startedAt?.getTime()).toBe(startedAt?.getTime());
      await repos.generations.setProviderJobId(g._id, 'job-1');
      const [a, b] = await Promise.all([
        repos.generations.markSucceeded(g._id, {
          output: { key: 'k', mime: 'video/mp4', durationSec: 8, sizeBytes: 100 },
          actualCost: 10,
        }),
        repos.generations.markFailed(g._id, { code: 'TIMEOUT', message: 't' }),
      ]);
      expect([a, b].filter(Boolean)).toHaveLength(1);
      expect(await repos.generations.markRunning(g._id)).toBeNull();
      const got = await repos.generations.get(g._id);
      expect(got?.providerJobId).toBe('job-1');
      expect(['succeeded', 'failed']).toContain(got?.status);
    });

    it('list filters + cursor', async () => {
      const slug = `tpl-${randomUUID().slice(0, 6)}`;
      for (let i = 0; i < 3; i++) {
        await repos.generations.insert(genInput(randomUUID(), { templateSlug: slug }));
        await new Promise((r) => setTimeout(r, 3));
      }
      const p1 = await repos.generations.list({ templateSlug: slug, limit: 2 });
      expect(p1.items).toHaveLength(2);
      const p2 = await repos.generations.list({
        templateSlug: slug,
        limit: 2,
        cursor: p1.nextCursor,
      });
      expect(p2.items).toHaveLength(1);
      expect(p2.nextCursor).toBeNull();
    });
  });

  describe('script usages (T-934)', () => {
    const meta = { template: 'A', chain: ['open_rush', 'sell_show'], claims: ['d3_k2'], lineIds: ['1a2b3c4d'], seed: 7 };
    const rec = (userId: string, slug: string, ageMs: number, over: { runId?: string } = {}) =>
      repos.scriptUsages.record({
        userId,
        templateSlug: slug,
        runId: over.runId ?? randomUUID(),
        meta,
        createdAt: new Date(Date.now() - ageMs),
      });

    it('indexes: unique runId, (userId, templateSlug, createdAt desc) and a fixed 90-day TTL', async () => {
      await ensureIndexes(db);
      const idx = await db.collection('script_usages').indexes();
      expect(idx.find((i) => i.key.runId === 1)?.unique).toBe(true);
      expect(idx.find((i) => i.key.userId === 1 && i.key.templateSlug === 1 && i.key.createdAt === -1)).toBeTruthy();
      expect(idx.find((i) => i.key.createdAt === 1)?.expireAfterSeconds).toBe(90 * 86_400);
    });

    it('record is idempotent per run; recent filters by key, window and limit, newest first', async () => {
      const user = randomUUID();
      const run = randomUUID();
      expect(await rec(user, 'tpl-x', 3000, { runId: run })).toEqual({ created: true });
      expect(await rec(user, 'tpl-x', 3000, { runId: run })).toEqual({ created: false });
      await rec(user, 'tpl-x', 2000);
      await rec(user, 'tpl-x', 1000);
      await rec(user, 'tpl-x', 9 * 86_400_000); // outside the window below
      await rec(user, 'tpl-y', 500); // other template
      await rec(randomUUID(), 'tpl-x', 500); // other customer
      const since = new Date(Date.now() - 7 * 86_400_000);
      const all = await repos.scriptUsages.recent(user, 'tpl-x', { limit: 5, since });
      expect(all).toHaveLength(3);
      expect(all[0]!.createdAt.getTime()).toBeGreaterThan(all[2]!.createdAt.getTime());
      expect(all[0]!.meta).toEqual(meta);
      expect(await repos.scriptUsages.recent(user, 'tpl-x', { limit: 2, since })).toHaveLength(2);
    });
  });

  describe('voice clips + generation voice fields (T-922)', () => {
    const clipInput = (runId: string, over: Partial<InsertVoiceClipInput> = {}): InsertVoiceClipInput => ({
      projectId: randomUUID(),
      runId,
      key: 'projects/p/voice/a.mp3',
      mime: 'audio/mpeg',
      durationSec: 10,
      characters: 100,
      costUsd: 0.022,
      voiceId: 'v1',
      modelId: 'eleven_multilingual_v2',
      segments: [{ text: 'Xin chào' }],
      status: 'succeeded',
      ...over,
    });
    const out = (key: string) => ({ key, mime: 'video/mp4', durationSec: 15, sizeBytes: 100 });

    it('voiceClips: one clip per run (parallel), get / getByRunId', async () => {
      const runId = randomUUID();
      const results = await Promise.allSettled(
        Array.from({ length: N }, () => repos.voiceClips.insert(clipInput(runId))),
      );
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      for (const r of results) {
        if (r.status === 'rejected') expect((r.reason as AppError).code).toBe('GENERATION_EXISTS');
      }
      const got = await repos.voiceClips.getByRunId(runId);
      expect(got?.status).toBe('succeeded');
      expect((await repos.voiceClips.get(got!._id))?.runId).toBe(runId);
    });

    it('old generations have no voice fields; setCosts stores the USD breakdown', async () => {
      const g = await repos.generations.insert(genInput(randomUUID()));
      expect(g.costs).toBeUndefined();
      expect(g.compose).toBeUndefined();
      const updated = await repos.generations.setCosts(g._id, buildGenerationCosts({ videoUsd: 1.2, voiceUsd: 0.05 }));
      expect(updated?.costs).toEqual({ videoUsd: 1.2, voiceUsd: 0.05, totalUsd: 1.25 });
      expect(await repos.generations.setCosts(randomUUID(), buildGenerationCosts({ videoUsd: 1 }))).toBeNull();
    });

    it('addWarning is idempotent per code', async () => {
      const g = await repos.generations.insert(genInput(randomUUID()));
      expect(await repos.generations.addWarning(g._id, { code: 'VOICE_FAILED', message: 'a' })).toBe(true);
      expect(await repos.generations.addWarning(g._id, { code: 'VOICE_FAILED', message: 'b' })).toBe(false);
      expect(await repos.generations.addWarning(g._id, { code: 'COMPOSE_FAILED', message: 'c' })).toBe(true);
      const got = await repos.generations.get(g._id);
      expect(got?.warnings?.map((w) => w.code)).toEqual(['VOICE_FAILED', 'COMPOSE_FAILED']);
      expect(got?.warnings?.[0]?.message).toBe('a');
    });

    it('setCompose: exactly one winner for none -> pending (parallel), startedAt kept on terminal', async () => {
      const g = await repos.generations.insert(genInput(randomUUID()));
      const wins = await Promise.all(
        Array.from({ length: N }, () => repos.generations.setCompose(g._id, { status: 'pending' }, ['none'])),
      );
      expect(wins.filter(Boolean)).toHaveLength(1);
      const pending = await repos.generations.get(g._id);
      expect(pending?.compose?.status).toBe('pending');
      expect(pending?.compose?.startedAt).toBeInstanceOf(Date);
      expect(pending?.compose?.finishedAt).toBeUndefined();

      // a transition from a state the doc is not in is refused
      expect(await repos.generations.setCompose(g._id, { status: 'skipped' }, ['none'])).toBeNull();
      const failed = await repos.generations.setCompose(
        g._id,
        { status: 'failed', error: { code: 'COMPOSE_FAILED', message: '$weird "text"' } },
        ['pending'],
      );
      expect(failed?.compose?.status).toBe('failed');
      expect(failed?.compose?.error?.message).toBe('$weird "text"');
      expect(failed?.compose?.startedAt?.getTime()).toBe(pending?.compose?.startedAt?.getTime());
      expect(failed?.compose?.finishedAt).toBeInstanceOf(Date);
      // terminal state cannot be re-settled from pending
      expect(await repos.generations.setCompose(g._id, { status: 'skipped' }, ['pending'])).toBeNull();
    });

    it('markComposed swaps output/rawOutput once, only from pending', async () => {
      const g = await repos.generations.insert(genInput(randomUUID()));
      await repos.generations.markSucceeded(g._id, { output: out('raw.mp4'), actualCost: 5 });
      // not pending yet -> refused
      expect(await repos.generations.markComposed(g._id, { output: out('composed.mp4') })).toBeNull();
      await repos.generations.setCompose(g._id, { status: 'pending' }, ['none']);
      const [a, b] = await Promise.all([
        repos.generations.markComposed(g._id, {
          output: out('composed.mp4'),
          fitApplied: { removedSec: 1.5, gaps: 3 },
        }),
        repos.generations.markComposed(g._id, { output: out('composed.mp4') }),
      ]);
      expect([a, b].filter(Boolean)).toHaveLength(1);
      const got = await repos.generations.get(g._id);
      expect(got?.output?.key).toBe('composed.mp4');
      expect(got?.rawOutput?.key).toBe('raw.mp4');
      expect(got?.compose?.status).toBe('succeeded');
      expect(got?.compose?.outputKey).toBe('composed.mp4');
      expect(got?.compose?.startedAt).toBeInstanceOf(Date);
      expect(got?.compose?.finishedAt).toBeInstanceOf(Date);
      // settled: a late failure result cannot overwrite it
      expect(await repos.generations.setCompose(g._id, { status: 'failed' }, ['pending'])).toBeNull();
    });
  });

  describe('projects.hasActiveForTemplate (T-916)', () => {
    it('is true only while a project/run of that template is in flight', async () => {
      const slug = `tmp-${randomUUID().slice(0, 8)}`;
      expect(await repos.projects.hasActiveForTemplate(slug)).toBe(false);

      const draft = await repos.projects.create({ title: 'T', templateSlug: slug });
      expect(await repos.projects.hasActiveForTemplate(slug)).toBe(false);

      const runId = randomUUID();
      await repos.projects.lock(draft._id, runId);
      expect(await repos.projects.hasActiveForTemplate(slug)).toBe(true);
      expect(await repos.projects.hasActiveForTemplate(`${slug}-other`)).toBe(false);

      // Project finished but its run is still queued → still blocked.
      await repos.projects.setStatus(draft._id, 'completed');
      await repos.runs.create({ projectId: draft._id, _id: runId });
      expect(await repos.projects.hasActiveForTemplate(slug)).toBe(true);

      await repos.runs.finish(runId, { status: 'completed' });
      expect(await repos.projects.hasActiveForTemplate(slug)).toBe(false);
    });
  });

  describe('workspaceVersions + settings', () => {
    it('insert / listByPath newest first', async () => {
      const path = `templates/${randomUUID()}/template.json`;
      await repos.workspaceVersions.insert({ path, backupPath: '.versions/1/a' });
      await new Promise((r) => setTimeout(r, 3));
      await repos.workspaceVersions.insert({ path, backupPath: '.versions/2/a' });
      const list = await repos.workspaceVersions.listByPath(path);
      expect(list.map((v) => v.backupPath)).toEqual(['.versions/2/a', '.versions/1/a']);
    });

    it('deleteByTemplate removes only that template (prefix, not substring)', async () => {
      const a = `tmp-${randomUUID().slice(0, 8)}`;
      const ab = `${a}-b`;
      await repos.workspaceVersions.insert({ path: `templates/${a}/template.json`, backupPath: '.versions/1/x' });
      await repos.workspaceVersions.insert({ path: `templates/${a}/instructions.md`, backupPath: '.versions/2/x' });
      await repos.workspaceVersions.insert({ path: `templates/${ab}/template.json`, backupPath: '.versions/3/x' });
      await repos.workspaceVersions.insert({ path: 'rules/abbott-content.md', backupPath: '.versions/4/x' });
      expect(await repos.workspaceVersions.deleteByTemplate(a)).toBe(2);
      expect(await repos.workspaceVersions.listByPath(`templates/${a}/template.json`)).toHaveLength(0);
      expect(await repos.workspaceVersions.listByPath(`templates/${ab}/template.json`)).toHaveLength(1);
      expect(await repos.workspaceVersions.listByPath('rules/abbott-content.md')).toHaveLength(1);
      expect(await repos.workspaceVersions.deleteByTemplate(a)).toBe(0);
      await repos.workspaceVersions.deleteByTemplate(ab);
    });

    it('settings get/set', async () => {
      expect(await repos.settings.get('k')).toBeUndefined();
      await repos.settings.set('k', { a: 1 });
      expect(await repos.settings.get('k')).toEqual({ a: 1 });
    });
  });
});
