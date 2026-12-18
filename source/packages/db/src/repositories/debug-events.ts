// Admin debug timeline (T-911, contracts/09): one row per agent step of a debug run.
// Own collection + own per-run seq so the customer `run_events` stream stays untouched.
import {
  DebugEventDocSchema,
  debugEventCounterId,
  type DebugEvent,
  type DebugEventDoc,
  type DebugEventPayload,
} from '@ugc/core';
import type { DbCollections } from '../collections.js';
import { clampLimit, newId } from '../util.js';

export type InsertDebugEventInput = DebugEventPayload & { projectId: string; runId: string };

/** Mongo doc → wire event for Redis/SSE (ISO `createdAt`). */
export function toDebugEvent(doc: DebugEventDoc): DebugEvent {
  return {
    id: doc._id,
    projectId: doc.projectId,
    runId: doc.runId,
    seq: doc.seq,
    kind: doc.kind,
    name: doc.name,
    input: doc.input,
    output: doc.output,
    at: doc.at.toISOString(),
    createdAt: doc.createdAt.toISOString(),
  };
}

export function createDebugEventsRepo(c: DbCollections) {
  const col = c.debugEvents;
  const counters = c.counters;

  return {
    /** Allocate the per-run seq (atomic counter) + insert. Returns the stored document. */
    async insert(input: InsertDebugEventInput): Promise<DebugEventDoc> {
      const payload = DebugEventDocSchema.omit({ _id: true, seq: true, createdAt: true }).parse({
        projectId: input.projectId,
        runId: input.runId,
        kind: input.kind,
        name: input.name,
        input: input.input,
        output: input.output,
        at: new Date(input.at),
      });
      const counterId = debugEventCounterId(input.runId);
      const counter = await counters.findOneAndUpdate(
        { _id: counterId },
        { $inc: { seq: 1 } },
        { upsert: true, returnDocument: 'after' },
      );
      if (!counter) throw new Error(`debug event counter upsert returned null for ${counterId}`);
      const doc = DebugEventDocSchema.parse({
        _id: newId(),
        ...payload,
        seq: counter.seq,
        createdAt: new Date(),
      });
      await col.insertOne(doc);
      return doc;
    },

    /** Timeline of one run, ascending by seq. */
    listByRun(runId: string, limit?: number): Promise<DebugEventDoc[]> {
      return col
        .find({ runId })
        .sort({ seq: 1 })
        .limit(clampLimit(limit, 500, 2000))
        .toArray();
    },
  };
}

export type DebugEventsRepo = ReturnType<typeof createDebugEventsRepo>;
