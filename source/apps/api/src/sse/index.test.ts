// SSE route tests (T-013, contracts/08): real Fastify server on an ephemeral port, fake
// repositories and a fake Redis subscriber — no Mongo/Redis/MinIO needed. Covers the 404
// before hijack, the ?after / Last-Event-ID cursor, replay + realtime frames over HTTP and
// the subscriber being released when the client aborts (no leak).
import { AppError, type RunEvent } from '@ugc/core';
import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ApiContext } from '../server.js';
import { createSseRoutes } from './index.js';

function statusEvent(seq: number, message = `m${seq}`): RunEvent {
  return {
    id: `00000000-0000-4000-8000-${String(seq).padStart(12, '0')}`,
    projectId: 'p1',
    runId: 'r1',
    seq,
    type: 'status',
    payload: { step: 'agent', state: 'running', message },
    createdAt: new Date(1_700_000_000_000 + seq * 1000).toISOString(),
  };
}

/** The subset of ioredis `subscribe()` (packages/shared/redis.ts) touches. */
type FakeRedis = {
  duplicate(): unknown;
  /** Subscriber connections still open (must drop back to 0 when the client goes away). */
  openSubscribers(): number;
  publish(event: RunEvent): void;
  subscribeCalls(): number;
};

function fakeRedis(): FakeRedis {
  const listeners: { onMessage: ((ch: string, msg: string) => void)[]; closed: boolean }[] = [];
  let subscribeCalls = 0;
  return {
    duplicate() {
      const entry = { onMessage: [] as ((ch: string, msg: string) => void)[], closed: false };
      listeners.push(entry);
      return {
        on(event: string, handler: (...args: never[]) => void) {
          if (event === 'message') entry.onMessage.push(handler as never);
        },
        async subscribe() {
          subscribeCalls += 1;
        },
        async unsubscribe() {},
        disconnect() {
          entry.closed = true;
        },
      };
    },
    openSubscribers: () => listeners.filter((l) => !l.closed).length,
    publish(event: RunEvent) {
      for (const l of listeners) {
        for (const fn of l.onMessage) fn('project:p1', JSON.stringify(event));
      }
    },
    subscribeCalls: () => subscribeCalls,
  };
}

type FakeRepos = {
  getOrThrow(id: string): Promise<{ _id: string }>;
  listAfter(projectId: string, after: number): Promise<RunEvent[]>;
  stored: RunEvent[];
};

function fakeRepos(): FakeRepos {
  const state: FakeRepos = {
    stored: [],
    async getOrThrow(id: string) {
      if (id !== 'p1') throw new AppError('NOT_FOUND');
      return { _id: id };
    },
    async listAfter(_projectId: string, after: number) {
      return state.stored.filter((e) => e.seq > after);
    },
  };
  return state;
}

const openApps: FastifyInstance[] = [];

afterEach(async () => {
  await Promise.all(openApps.splice(0).map((app) => app.close()));
});

async function start(repos: FakeRepos, redis: unknown): Promise<string> {
  const ctx = {
    config: { WEB_ORIGIN: 'http://localhost:3000', SERVICE_TOKEN: 't', SSE_HEARTBEAT_MS: 15_000, AUTH_REQUIRED: false },
    logger: { info() {}, warn() {}, error() {}, debug() {}, fatal() {}, child() {} },
    db: { command: async () => ({ ok: 1 }) },
    redis,
    repos: {
      projects: { getOrThrow: repos.getOrThrow },
      events: {
        listAfter: async (projectId: string, after: number, limit: number) =>
          (await repos.listAfter(projectId, after)).slice(0, limit).map((event) => ({
            ...event, _id: event.id, createdAt: new Date(event.createdAt),
          })),
      },
    },
  } as unknown as ApiContext;
  const app = Fastify();
  app.register(cors, { origin: ctx.config.WEB_ORIGIN });
  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof AppError) return reply.status(err.httpStatus).send(err.toBody());
    return reply.status(400).send({ error: { code: 'INVALID_PARAMS' } });
  });
  app.register(createSseRoutes(ctx), { prefix: '/api' });
  openApps.push(app);
  await app.listen({ port: 0, host: '127.0.0.1' });
  const address = app.server.address();
  if (typeof address !== 'object' || address === null) throw new Error('no address');
  return `http://127.0.0.1:${address.port}`;
}

/** Read frames until `predicate` is satisfied (or time out). */
async function readUntil(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  predicate: (text: string) => boolean,
  timeoutMs = 5_000,
): Promise<string> {
  const decoder = new TextDecoder();
  let text = '';
  const deadline = Date.now() + timeoutMs;
  while (!predicate(text)) {
    if (Date.now() > deadline) throw new Error(`timed out; got: ${text}`);
    const { value, done } = await reader.read();
    if (done) break;
    text += decoder.decode(value, { stream: true });
  }
  return text;
}

function eventSeqs(frames: string): number[] {
  return [...frames.matchAll(/^id: (\d+)$/gm)].map((m) => Number(m[1]));
}

describe('GET /api/projects/:id/events', () => {
  it('404 for an unknown project, before any stream headers', async () => {
    const base = await start(fakeRepos(), fakeRedis());
    const res = await fetch(`${base}/api/projects/nope/events`);
    expect(res.status).toBe(404);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe('NOT_FOUND');
  });

  it('400 for a non-numeric ?after', async () => {
    const base = await start(fakeRepos(), fakeRedis());
    const res = await fetch(`${base}/api/projects/p1/events?after=abc`);
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe('INVALID_PARAMS');
  });

  it('replays missing events then streams realtime, with SSE headers', async () => {
    const repos = fakeRepos();
    repos.stored = [statusEvent(1), statusEvent(2), statusEvent(3)];
    const redis = fakeRedis();
    const base = await start(repos, redis);

    const res = await fetch(`${base}/api/projects/p1/events?after=2`, {
      headers: { origin: 'http://localhost:3000' },
    });
    expect(res.headers.get('access-control-allow-origin')).toBe('http://localhost:3000');
    expect(redis.openSubscribers()).toBe(1);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/event-stream');
    expect(res.headers.get('cache-control')).toContain('no-cache');

    const reader = res.body!.getReader();
    let frames = await readUntil(reader, (t) => eventSeqs(t).includes(3));
    expect(eventSeqs(frames)).toEqual([3]);

    redis.publish(statusEvent(4));
    frames += await readUntil(reader, (t) => eventSeqs(t).includes(4));
    expect(eventSeqs(frames)).toEqual([3, 4]);

    // Frame shape: id / event / data (JSON RunEvent).
    expect(frames).toContain('event: status');
    expect(frames).toMatch(/data: \{"id":".*","projectId":"p1".*"seq":4/);

    await reader.cancel();
    await vi.waitFor(() => expect(redis.openSubscribers()).toBe(0));
  });

  it('accepts Last-Event-ID and never re-sends an event the client already has', async () => {
    const repos = fakeRepos();
    repos.stored = [statusEvent(1), statusEvent(2)];
    const redis = fakeRedis();
    const base = await start(repos, redis);

    const res = await fetch(`${base}/api/projects/p1/events`, {
      headers: { 'last-event-id': '2' },
    });
    const reader = res.body!.getReader();
    // Nothing new to replay: publishing 2 (a duplicate) must not produce a frame.
    redis.publish(statusEvent(2));
    redis.publish(statusEvent(3));
    const frames = await readUntil(reader, (t) => eventSeqs(t).includes(3));
    expect(eventSeqs(frames)).toEqual([3]);

    await reader.cancel();
    await vi.waitFor(() => expect(redis.openSubscribers()).toBe(0));
  });

  it('replays more than one repository page without truncating history', async () => {
    const repos = fakeRepos();
    repos.stored = Array.from({ length: 1_005 }, (_, i) => statusEvent(i + 1));
    const redis = fakeRedis();
    const base = await start(repos, redis);
    const res = await fetch(`${base}/api/projects/p1/events`);
    const reader = res.body!.getReader();
    const frames = await readUntil(reader, (text) => eventSeqs(text).includes(1_005));
    expect(eventSeqs(frames)).toEqual(repos.stored.map((event) => event.seq));
    await reader.cancel();
    await vi.waitFor(() => expect(redis.openSubscribers()).toBe(0));
  });

  it.each(['-1', '1.5', '9007199254740992', '1&after=2', '']) (
    'rejects invalid or repeated query cursor %s before subscribing', async (cursor) => {
      const redis = fakeRedis();
      const base = await start(fakeRepos(), redis);
      const res = await fetch(`${base}/api/projects/p1/events?after=${cursor}`);
      expect(res.status).toBe(400);
      expect(redis.subscribeCalls()).toBe(0);
    },
  );

  it('prefers Last-Event-ID over the original reconnect URL and keeps run.locked open', async () => {
    const repos = fakeRepos();
    repos.stored = [statusEvent(1), statusEvent(2), statusEvent(3)];
    const redis = fakeRedis();
    const base = await start(repos, redis);
    const res = await fetch(`${base}/api/projects/p1/events?after=1`, {
      headers: { 'last-event-id': '2' },
    });
    const reader = res.body!.getReader();
    const frames = await readUntil(reader, (text) => eventSeqs(text).includes(3));
    expect(eventSeqs(frames)).toEqual([3]);
    redis.publish({ ...statusEvent(4), type: 'run.locked', payload: {} });
    await readUntil(reader, (text) => text.includes('event: run.locked'));
    expect(redis.openSubscribers()).toBe(1);
    await openApps[openApps.length - 1]!.close();
    expect(redis.openSubscribers()).toBe(0);
    await reader.cancel();
  });

  it('releases the subscriber when the client aborts during replay', async () => {
    const repos = fakeRepos();
    repos.stored = [statusEvent(1), statusEvent(2)];
    const redis = fakeRedis();
    const base = await start(repos, redis);

    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    repos.listAfter = async () => { await gate; return repos.stored; };
    const controller = new AbortController();
    await fetch(`${base}/api/projects/p1/events`, { signal: controller.signal });
    expect(redis.openSubscribers()).toBe(1);
    controller.abort();
    await vi.waitFor(() => expect(redis.openSubscribers()).toBe(0));
    release();
  });
});
