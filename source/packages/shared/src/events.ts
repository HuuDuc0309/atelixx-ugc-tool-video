// emitEvent: the single write+publish helper for run events (contracts/08-events-sse.md).
// Reuses `repos.events.insert` from @ugc/db (seq allocation + payload validation), then
// publishes the RunEvent JSON on `project:<projectId>`. Only api calls this.
import {
  projectEventsChannel,
  type RunEvent,
  type RunEventType,
  type RunEventPayloads,
} from '@ugc/core';
import { createRepositories, toRunEvent, type Repositories } from '@ugc/db';
import type { RunEventDoc } from '@ugc/core';
import {
  publish,
  subscribe,
  subscribeProjectEvents,
  type RedisClient,
  type Subscription,
} from './redis.js';

export type { Subscription };
/** Mongo doc → wire `RunEvent` (re-export of `@ugc/db` for emitEvent callers). */
export { toRunEvent };

export type { RunEventDoc };

export type EmitDeps = { redis: Pick<RedisClient, 'publish'> } & (
  | { repos: Pick<Repositories, 'events'>; db?: never }
  | { db: Parameters<typeof createRepositories>[0]; repos?: never }
);

export type EmitInput<T extends RunEventType = RunEventType> = {
  projectId: string;
  runId: string | null;
  type: T;
  payload: RunEventPayloads[T];
};

/**
 * Allocate seq (counters) → insert `run_events` → `PUBLISH project:<id> <RunEvent JSON>`.
 * Invalid payloads throw before anything is written (validated by @ugc/core schema).
 */
export async function emitEvent<T extends RunEventType>(
  deps: EmitDeps,
  input: EmitInput<T>,
): Promise<RunEvent<T>> {
  const repos = deps.repos ?? createRepositories(deps.db);
  const doc = await repos.events.insert(input);
  const event = toRunEvent(doc) as RunEvent<T>;
  await publish(deps.redis, projectEventsChannel(input.projectId), event);
  return event;
}

export { subscribe, subscribeProjectEvents };
