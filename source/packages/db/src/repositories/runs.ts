import { AppError, RunSchema, type ErrorInfo, type Run, type RunTrigger } from '@ugc/core';
import type { DbCollections } from '../collections.js';
import { newId } from '../util.js';

export type CreateRunInput = {
  projectId: string;
  trigger?: RunTrigger;
  /** Optional pre-generated id (e.g. id already used for `projects.lock(id, runId)`). */
  _id?: string;
};

export function createRunsRepo(c: DbCollections) {
  const col = c.runs;
  return {
    /** Insert a run with status `queued`. */
    async create(input: CreateRunInput): Promise<Run> {
      const doc = RunSchema.parse({
        _id: input._id ?? newId(),
        projectId: input.projectId,
        trigger: input.trigger ?? 'create',
        status: 'queued',
        agentModel: null,
        error: null,
        createdAt: new Date(),
        startedAt: null,
        agentFinishedAt: null,
        finishedAt: null,
      } satisfies Run);
      await col.insertOne(doc);
      return doc;
    },

    get(id: string): Promise<Run | null> {
      return col.findOne({ _id: id });
    },

    /** Most recent run of a project (M1: at most one). */
    latestForProject(projectId: string): Promise<Run | null> {
      return col.findOne({ projectId }, { sort: { createdAt: -1, _id: -1 } });
    },

    /**
     * Atomic queued → running (+ startedAt, agentModel). Returns the updated run.
     * Throws `RUN_NOT_ACTIVE` if the run is not queued, `NOT_FOUND` if missing.
     */
    async start(id: string, agentModel: string): Promise<Run> {
      const now = new Date();
      const run = await col.findOneAndUpdate(
        { _id: id, status: 'queued' },
        { $set: { status: 'running', agentModel, startedAt: now } },
        { returnDocument: 'after' },
      );
      if (run) return run;
      const exists = await col.countDocuments({ _id: id }, { limit: 1 });
      throw new AppError(exists ? 'RUN_NOT_ACTIVE' : 'NOT_FOUND');
    },

    /**
     * Atomic queued|running → completed|failed (+ finishedAt, error). Returns the updated run,
     * or `null` if the run was already finished (caller decides: idempotent no-op / 409).
     */
    finish(
      id: string,
      result: { status: 'completed' | 'failed'; error?: ErrorInfo | null },
    ): Promise<Run | null> {
      return col.findOneAndUpdate(
        { _id: id, status: { $in: ['queued', 'running'] } },
        {
          $set: {
            status: result.status,
            error: result.status === 'failed' ? (result.error ?? null) : null,
            finishedAt: new Date(),
          },
        },
        { returnDocument: 'after' },
      );
    },

    /**
     * T-920 handoff: stamp `agentFinishedAt` on a still-running run whose agent session ended after a
     * media job was accepted. The run stays `running` (the media worker closes it). Returns the
     * updated run, or `null` when it was already closed (the worker won the race) or already
     * stamped — callers treat both as an idempotent no-op.
     */
    markAgentFinished(id: string): Promise<Run | null> {
      return col.findOneAndUpdate(
        // `agentFinishedAt: null` also matches runs created before T-920 (field absent).
        { _id: id, status: 'running', agentFinishedAt: null },
        { $set: { agentFinishedAt: new Date() } },
        { returnDocument: 'after' },
      );
    },

    /** Watchdog: queued created before `before`, or running started before `before`. */
    findStale(before: Date): Promise<Run[]> {
      return col
        .find({
          $or: [
            { status: 'queued', createdAt: { $lt: before } },
            { status: 'running', startedAt: { $lt: before } },
          ],
        })
        .toArray();
    },
  };
}

export type RunsRepo = ReturnType<typeof createRunsRepo>;
