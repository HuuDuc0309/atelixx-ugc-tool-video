import {
  AppError,
  GenerationSchema,
  type ErrorInfo,
  type Generation,
  type GenerationOutput,
  type GenerationStatus,
  type ProviderCost,
} from '@ugc/core';
import type { Filter } from 'mongodb';
import type { DbCollections } from '../collections.js';
import { clampLimit, isDuplicateKeyError, newId, pageByCreatedAt } from '../util.js';

/** Fields the caller provides; the rest (status, timestamps, output...) are initialised here. */
export type InsertGenerationInput = Pick<
  Generation,
  | 'projectId'
  | 'runId'
  | 'templateSlug'
  | 'templateVersion'
  | 'provider'
  | 'model'
  | 'agentModel'
  | 'masterPrompt'
  | 'referenceImageIds'
  | 'params'
  | 'estimatedCost'
> & {
  _id?: string;
  /** T-911: admin debug stub generation (fake provider, no credit). Default false. */
  stub?: boolean;
};

export type ListGenerationsOptions = {
  templateSlug?: string;
  model?: string;
  agentModel?: string;
  status?: GenerationStatus;
  /** default 50, max 200 */
  limit?: number;
  /** createdAt of the last item of the previous page (exclusive). */
  cursor?: Date | null;
};

export function createGenerationsRepo(c: DbCollections) {
  const col = c.generations;
  return {
    /**
     * Insert a `queued` generation. Unique index on `runId` ⇒ a second insert for the same run
     * throws `AppError('GENERATION_EXISTS')` (caller must compensate the reserved credit,
     * or use `createGenerationWithReserve`).
     */
    async insert(input: InsertGenerationInput): Promise<Generation> {
      const doc = GenerationSchema.parse({
        _id: input._id ?? newId(),
        projectId: input.projectId,
        runId: input.runId,
        templateSlug: input.templateSlug,
        templateVersion: input.templateVersion,
        provider: input.provider,
        model: input.model,
        agentModel: input.agentModel,
        masterPrompt: input.masterPrompt,
        referenceImageIds: input.referenceImageIds,
        params: input.params,
        status: 'queued',
        error: null,
        estimatedCost: input.estimatedCost,
        actualCost: null,
        providerCost: null,
        output: null,
        providerJobId: null,
        stub: input.stub ?? false,
        createdAt: new Date(),
        startedAt: null,
        finishedAt: null,
      } satisfies Generation);
      try {
        await col.insertOne(doc);
      } catch (err) {
        if (isDuplicateKeyError(err)) {
          throw new AppError('GENERATION_EXISTS', undefined, { cause: err });
        }
        throw err;
      }
      return doc;
    },

    get(id: string): Promise<Generation | null> {
      return col.findOne({ _id: id });
    },

    getByRunId(runId: string): Promise<Generation | null> {
      return col.findOne({ runId });
    },

    /** Most recent generation of a project (for `result`). */
    latestForProject(projectId: string): Promise<Generation | null> {
      return col.findOne({ projectId }, { sort: { createdAt: -1, _id: -1 } });
    },

    /** Unfinished (queued|running) generations of a run (watchdog). */
    listUnfinishedByRun(runId: string): Promise<Generation[]> {
      return col.find({ runId, status: { $in: ['queued', 'running'] } }).toArray();
    },

    /**
     * queued|running → running. Keeps the first `startedAt` (safe on BullMQ retry).
     * Returns the updated doc, or null if already terminal (succeeded/failed) or missing.
     */
    markRunning(id: string): Promise<Generation | null> {
      const now = new Date();
      return col.findOneAndUpdate(
        { _id: id, status: { $in: ['queued', 'running'] } },
        [{ $set: { status: 'running', startedAt: { $ifNull: ['$startedAt', now] } } }],
        { returnDocument: 'after' },
      );
    },

    async setProviderJobId(id: string, providerJobId: string): Promise<void> {
      await col.updateOne({ _id: id }, { $set: { providerJobId } });
    },

    /**
     * queued|running → succeeded. Returns the updated doc, or null if already terminal.
     * Only the caller that gets a doc back should finalize credit (idempotency guard).
     */
    markSucceeded(
      id: string,
      result: {
        output: GenerationOutput;
        actualCost: number;
        providerJobId?: string | null;
        /** Real provider cost (USD) when reported; stored for admin reconciliation. */
        providerCost?: ProviderCost | null;
      },
    ): Promise<Generation | null> {
      const output = GenerationSchema.shape.output.parse(result.output);
      const actualCost = GenerationSchema.shape.actualCost.parse(result.actualCost);
      const providerCost = GenerationSchema.shape.providerCost.parse(result.providerCost ?? null);
      return col.findOneAndUpdate(
        { _id: id, status: { $in: ['queued', 'running'] } },
        {
          $set: {
            status: 'succeeded',
            output,
            actualCost,
            providerCost,
            error: null,
            finishedAt: new Date(),
            ...(result.providerJobId !== undefined ? { providerJobId: result.providerJobId } : {}),
          },
        },
        { returnDocument: 'after' },
      );
    },

    /**
     * queued|running → failed. Returns the updated doc, or null if already terminal.
     * Only the caller that gets a doc back should refund credit (idempotency guard:
     * media worker and watchdog can race, only one wins).
     */
    markFailed(id: string, error: ErrorInfo): Promise<Generation | null> {
      const err = GenerationSchema.shape.error.parse(error);
      return col.findOneAndUpdate(
        { _id: id, status: { $in: ['queued', 'running'] } },
        { $set: { status: 'failed', error: err, finishedAt: new Date() } },
        { returnDocument: 'after' },
      );
    },

    /** Admin log: filters + createdAt cursor, newest first. */
    async list(
      opts: ListGenerationsOptions = {},
    ): Promise<{ items: Generation[]; nextCursor: Date | null }> {
      const limit = clampLimit(opts.limit, 50, 200);
      const filter: Filter<Generation> = {};
      if (opts.templateSlug) filter.templateSlug = opts.templateSlug;
      if (opts.model) filter.model = opts.model;
      if (opts.agentModel) filter.agentModel = opts.agentModel;
      if (opts.status) filter.status = opts.status;
      if (opts.cursor) filter.createdAt = { $lt: opts.cursor };
      const docs = await col
        .find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .limit(limit + 1)
        .toArray();
      return pageByCreatedAt(docs, limit);
    },
  };
}

export type GenerationsRepo = ReturnType<typeof createGenerationsRepo>;
