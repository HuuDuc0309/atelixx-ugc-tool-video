// @ugc/shared integration tests (contracts/03, 08).
// - emitEvent is tested with stub repos + a stub Redis publisher (always runs).
// - Live Mongo/Redis/MinIO cases run only when the test env provides URLs
//   (`MONGO_URL`, `REDIS_URL`, `MINIO_*`), otherwise they are skipped gracefully.
import { randomUUID } from 'node:crypto';
import { projectEventsChannel, type RunEvent } from '@ugc/core';
import { afterAll, describe, expect, it } from 'vitest';
import { emitEvent, type EmitDeps } from './events.js';
import { closeDb, connectDb, createRepositories, seed, type Repositories } from '@ugc/db';
import { closeRedis, createRedis, subscribe, type RedisClient } from './redis.js';
import { createStorage } from './storage.js';
import { PACKAGE_NAME } from './index.js';

describe('@ugc/shared', () => {
  it('exports the package name', () => {
    expect(PACKAGE_NAME).toBe('@ugc/shared');
  });
});

// --- emitEvent with stubs (no services) -----------------------------------------------

type StubDeps = {
  repos: Pick<Repositories, 'events'>;
  redis: Pick<RedisClient, 'publish'>;
  published: { channel: string; payload: string }[];
  inserts: number;
};

function stubDeps(): StubDeps {
  const published: { channel: string; payload: string }[] = [];
  const deps = {
    inserts: 0,
    published,
    repos: {
      events: {
        async insert(input: { projectId: string; runId: string | null; type: string; payload: unknown }) {
          deps.inserts += 1;
          return {
            _id: randomUUID(),
            projectId: input.projectId,
            runId: input.runId,
            seq: deps.inserts,
            type: input.type,
            payload: input.payload,
            createdAt: new Date('2026-01-02T03:04:05.000Z'),
          };
        },
      },
    },
    redis: {
      async publish(channel: string, payload: string) {
        published.push({ channel, payload });
        return 1;
      },
    },
  } as unknown as StubDeps;
  return deps;
}

describe('emitEvent (stubbed repos + redis)', () => {
  it('inserts once, publishes the RunEvent JSON on project:<id>, returns the wire event', async () => {
    const deps = stubDeps();
    const projectId = randomUUID();
    const event = await emitEvent(deps, {
      projectId,
      runId: 'r1',
      type: 'status',
      payload: { step: 'agent', state: 'running', message: 'Đang đọc mẫu video…' },
    });

    expect(deps.inserts).toBe(1);
    expect(event).toMatchObject({
      projectId,
      runId: 'r1',
      seq: 1,
      type: 'status',
      createdAt: '2026-01-02T03:04:05.000Z',
    });
    expect(deps.published).toHaveLength(1);
    expect(deps.published[0]!.channel).toBe(projectEventsChannel(projectId));
    expect(JSON.parse(deps.published[0]!.payload)).toEqual(event);
  });

  it('increments seq per project through the repo', async () => {
    const deps = stubDeps();
    const projectId = randomUUID();
    const a = await emitEvent(deps, { projectId, runId: null, type: 'run.locked', payload: {} });
    const b = await emitEvent(deps, { projectId, runId: null, type: 'run.locked', payload: {} });
    expect([a.seq, b.seq]).toEqual([1, 2]);
    expect(deps.published).toHaveLength(2);
  });

  it('does not publish when the insert fails (payload validated by the repo)', async () => {
    const deps = stubDeps();
    // simulate @ugc/db rejecting an invalid payload (it validates before writing)
    deps.repos.events.insert = (async () => {
      throw new Error('invalid payload');
    }) as never;
    await expect(
      emitEvent(deps, { projectId: randomUUID(), runId: 'r1', type: 'run.locked', payload: {} }),
    ).rejects.toThrow(/invalid payload/);
    expect(deps.published).toHaveLength(0);
  });
});

// --- live backends (opt-in through env) -------------------------------------------------

const REDIS_URL = process.env.REDIS_URL;
const MONGO_URL = process.env.MONGO_URL;
const MINIO = process.env.MINIO_ACCESS_KEY
  ? {
      endpoint: process.env.MINIO_ENDPOINT ?? 'localhost',
      port: Number(process.env.MINIO_PORT ?? 9000),
      accessKey: process.env.MINIO_ACCESS_KEY,
      secretKey: process.env.MINIO_SECRET_KEY ?? '',
      bucket: process.env.MINIO_BUCKET ?? 'media',
    }
  : null;

let redis: RedisClient | null = null;
if (REDIS_URL) redis = createRedis(REDIS_URL, { fresh: true });

afterAll(async () => {
  if (redis) await redis.quit().catch(() => redis?.disconnect());
  await closeRedis();
  await closeDb();
});

describe.skipIf(!redis)('redis pub/sub (live)', () => {
  it('publish + subscribe round-trips a payload on a dedicated connection', async () => {
    const messages: string[] = [];
    const sub = await subscribe(redis!, `test:${randomUUID()}`, (_ch, m) => messages.push(m));
    await redis!.publish(sub.channels[0]!, JSON.stringify({ hello: 1 }));
    await new Promise((r) => setTimeout(r, 100));
    await sub.close();
    expect(messages).toEqual(['{"hello":1}']);
  });
});

describe.skipIf(!redis || !MONGO_URL)('emitEvent (live Mongo + Redis)', () => {
  it('allocates increasing seq, inserts and publishes to subscribers', async () => {
    const db = await connectDb(MONGO_URL!, {
      dbName: `ugc_test_${randomUUID().replace(/-/g, '').slice(0, 12)}`,
    });
    await seed(db, { defaultCreditBalance: 100 });
    const repos: Repositories = createRepositories(db);
    const projectId = randomUUID();

    const received: RunEvent[] = [];
    const sub = await subscribe(redis!, projectEventsChannel(projectId), (_ch, m) =>
      received.push(JSON.parse(m) as RunEvent),
    );

    const e1 = await emitEvent({ repos, redis: redis! }, {
      projectId,
      runId: 'r1',
      type: 'status',
      payload: { step: 'agent', state: 'running', message: 'Đang đọc mẫu…' },
    });
    const e2 = await emitEvent({ repos, redis: redis! }, {
      projectId,
      runId: 'r1',
      type: 'assistant.message',
      payload: { text: 'Xin chào' },
    });
    expect([e1.seq, e2.seq]).toEqual([1, 2]);

    await new Promise((r) => setTimeout(r, 150));
    await sub.close();
    expect(received.map((e) => e.seq)).toEqual([1, 2]);

    const docs = await repos.events.listAfter(projectId, 0);
    expect(docs.map((d) => d.seq)).toEqual([1, 2]);
    await expect(repos.events.lastSeq(projectId)).resolves.toBe(2);
  });
});

describe.skipIf(!MINIO)('storage (live MinIO)', () => {
  it('putObject / statObject / getObject / getRange round-trip', async () => {
    const storage = createStorage(MINIO!);
    const key = `tests/${randomUUID()}/hello.txt`;
    await storage.putObject(key, Buffer.from('0123456789'), 'text/plain');
    expect((await storage.statObject(key)).size).toBe(10);

    const chunks: Buffer[] = [];
    for await (const c of await storage.getObject(key)) chunks.push(c as Buffer);
    expect(Buffer.concat(chunks).toString()).toBe('0123456789');

    const rChunks: Buffer[] = [];
    for await (const c of await storage.getRange(key, 2, 5)) rChunks.push(c as Buffer);
    expect(Buffer.concat(rChunks).toString()).toBe('2345');
  });

  it('presignGet signs a URL and rewrites the host when publicEndpoint is set', async () => {
    const storage = createStorage(MINIO!);
    const key = `tests/${randomUUID()}/hello.txt`;
    await storage.putObject(key, 'x', 'text/plain');
    const url = await storage.presignGet(key, 60);
    expect(url).toContain(`/${MINIO!.bucket}/`);
    expect(url).toContain('X-Amz-Signature');

    const pub = createStorage({ ...MINIO!, endpoint: 'minio', port: 9000, publicEndpoint: 'http://localhost:9010' });
    const pubUrl = await pub.presignGet(key, 60);
    expect(pubUrl.startsWith('http://localhost:9010/')).toBe(true);
    expect(pubUrl).toContain('X-Amz-Signature');
  });
});
