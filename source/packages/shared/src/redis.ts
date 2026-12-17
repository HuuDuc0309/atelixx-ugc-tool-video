// Redis clients: one command connection + dedicated subscriber connections (contracts/08).
import { Redis as RedisClass, type RedisOptions } from 'ioredis';
import { projectEventsChannel } from '@ugc/core';

export type RedisClient = RedisClass;

/** Extra options merged into every connection (e.g. `maxRetriesPerRequest`). */
export type CreateRedisOptions = RedisOptions;

const redisByUrl: Record<string, RedisClient> = Object.create(null);

/**
 * One cached command client per URL (a process typically talks to one Redis).
 * Pass `{ fresh: true }` to get an unshared client (tests, extra consumers).
 */
export function createRedis(
  url: string,
  options: CreateRedisOptions & { fresh?: boolean } = {},
): RedisClient {
  const { fresh, ...opts } = options;
  const cached = redisByUrl[url];
  if (!fresh && cached && cached.status !== 'end') return cached;
  const client = new RedisClass(url, {
    // BullMQ workers must explicitly override this with null.
    maxRetriesPerRequest: 3,
    ...opts,
  });
  if (!fresh) redisByUrl[url] = client;
  return client;
}

/** Publish a JSON-serializable payload on a raw channel. Returns the number of subscribers. */
export async function publish(
  client: Pick<RedisClient, 'publish'>,
  channel: string,
  payload: unknown,
): Promise<number> {
  return client.publish(channel, JSON.stringify(payload));
}

export type Subscription = {
  /** Channel(s) currently subscribed. */
  channels: string[];
  /** Unsubscribe + disconnect the dedicated connection. Idempotent. */
  close(): Promise<void>;
};

/**
 * Subscribe with a **dedicated** connection (pub/sub mode cannot run commands like GET).
 * `onMessage` receives the raw string payload — JSON.parse/RunEventSchema belongs to the caller.
 */
export async function subscribe(
  client: RedisClient,
  channels: string | string[],
  onMessage: (channel: string, message: string) => void,
  onError?: (err: Error) => void,
): Promise<Subscription> {
  const chans = Array.isArray(channels) ? [...channels] : [channels];
  if (!chans.length || chans.some((c) => !c)) throw new Error('Subscription requires a channel');
  const sub = client.duplicate();
  sub.on('message', (channel, message) => onMessage(channel, message));
  sub.on('error', (err: Error) => (onError ? onError(err) : logSubError(err)));
  try {
    await sub.subscribe(...chans);
  } catch (err) {
    sub.disconnect();
    throw err;
  }
  let closed = false;
  return {
    channels: chans,
    async close() {
      if (closed) return;
      closed = true;
      try {
        await sub.unsubscribe(...chans);
      } finally {
        sub.disconnect();
      }
    },
  };
}

function logSubError(err: Error): void {
  console.error('[redis subscribe]', err.message);
}

/** Subscribe to a project's event channel (`project:<id>`). Message = RunEvent JSON. */
export function subscribeProjectEvents(
  client: RedisClient,
  projectId: string,
  onEvent: (message: string) => void,
  onError?: (err: Error) => void,
): Promise<Subscription> {
  return subscribe(client, projectEventsChannel(projectId), (_ch, message) => onEvent(message), onError);
}

/** Close cached command clients created by `createRedis` (tests / graceful shutdown). */
export async function closeRedis(): Promise<void> {
  const clients = Object.values(redisByUrl) as RedisClient[];
  for (const key of Object.keys(redisByUrl)) delete redisByUrl[key];
  await Promise.all(clients.map((c) => c.quit().catch(() => c.disconnect())));
}
