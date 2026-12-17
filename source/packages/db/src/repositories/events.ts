import {
  RunEventDocSchema,
  parseRunEventPayload,
  type RunEvent,
  type RunEventDoc,
  type RunEventPayloads,
  type RunEventType,
} from '@ugc/core';
import type { DbCollections } from '../collections.js';
import { clampLimit, newId } from '../util.js';
import type { CountersRepo } from './counters.js';

export type InsertEventInput<T extends RunEventType = RunEventType> = {
  projectId: string;
  runId: string | null;
  type: T;
  payload: RunEventPayloads[T];
};

/** Mongo doc → wire `RunEvent` (id, ISO createdAt) for Redis/SSE. */
export function toRunEvent(doc: RunEventDoc): RunEvent {
  return {
    id: doc._id,
    projectId: doc.projectId,
    runId: doc.runId,
    seq: doc.seq,
    type: doc.type,
    payload: doc.payload,
    createdAt: doc.createdAt.toISOString(),
  } as RunEvent;
}

export function createEventsRepo(c: DbCollections, counters: CountersRepo) {
  const col = c.runEvents;
  return {
    /**
     * Allocate seq (counters) + insert. Payload is validated against the event type.
     * Does NOT publish to Redis — `@ugc/shared` emitEvent does that.
     */
    async insert<T extends RunEventType>(input: InsertEventInput<T>): Promise<RunEventDoc> {
      const payload = parseRunEventPayload(input.type, input.payload);
      const seq = await counters.nextSeq(input.projectId);
      const doc = RunEventDocSchema.parse({
        _id: newId(),
        projectId: input.projectId,
        runId: input.runId,
        seq,
        type: input.type,
        payload,
        createdAt: new Date(),
      } satisfies RunEventDoc);
      await col.insertOne(doc);
      return doc;
    },

    /** Events with `seq > afterSeq`, ascending (SSE replay). Default limit 1000, max 5000. */
    listAfter(projectId: string, afterSeq: number, limit?: number): Promise<RunEventDoc[]> {
      return col
        .find({ projectId, seq: { $gt: afterSeq } })
        .sort({ seq: 1 })
        .limit(clampLimit(limit, 1000, 5000))
        .toArray();
    },

    /** Highest stored seq of a project (0 if none) — `lastEventSeq`. */
    async lastSeq(projectId: string): Promise<number> {
      const doc = await col.findOne({ projectId }, { sort: { seq: -1 }, projection: { seq: 1 } });
      return doc?.seq ?? 0;
    },
  };
}

export type EventsRepo = ReturnType<typeof createEventsRepo>;
