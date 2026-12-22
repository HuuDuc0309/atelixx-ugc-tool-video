import {
  AppError,
  FitAppliedSchema,
  GenerationComposeSchema,
  GenerationCostsSchema,
  GenerationOutputSchema,
  GenerationSchema,
  GenerationWarningSchema,
  type ComposeStatus,
  type ErrorInfo,
  type FitApplied,
  type Generation,
  type GenerationCompose,
  type GenerationCosts,
  type GenerationOutput,
  type GenerationStatus,
  type GenerationWarning,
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

/** `compose` as the caller states it; the repo owns `startedAt` / `finishedAt`. */
export type SetComposeInput = Omit<GenerationCompose, 'startedAt' | 'finishedAt'>;
/** Where a compose transition may start from: a status, or `'none'` = no `compose` field yet. */
export type ComposeFrom = ComposeStatus | 'none';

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

    /**
     * T-922: set `costs` (USD breakdown). Returns the updated doc, or null when the generation is missing.
     * Overwrites; compute the whole breakdown with `buildGenerationCosts`.
     */
    setCosts(id: string, costs: GenerationCosts): Promise<Generation | null> {
      const value = GenerationCostsSchema.parse(costs);
      return col.findOneAndUpdate({ _id: id }, { $set: { costs: value } }, { returnDocument: 'after' });
    },

    /**
     * T-922: append an admin-only warning, at most one per `code` (idempotent). Returns true when it
     * was added, false when that code was already there (or the generation is missing).
     */
    async addWarning(id: string, warning: GenerationWarning): Promise<boolean> {
      const value = GenerationWarningSchema.parse(warning);
      const res = await col.updateOne(
        { _id: id, 'warnings.code': { $ne: value.code } },
        { $push: { warnings: value } },
      );
      return res.modifiedCount === 1;
    },

    /**
     * T-922: write `compose` (status + outputKey/error/fitApplied). The repo stamps `startedAt` (kept
     * from the first write) and, for a terminal state (`succeeded`/`failed`/`skipped`), `finishedAt`.
     * `from` guards the transition: only a doc whose current state is listed is updated (`'none'` =
     * no `compose` yet), so exactly one caller wins `none → pending` (the one that enqueues the job).
     * Returns the updated doc, or null when the guard did not match / the generation is missing.
     * To store the mixed video use `markComposed` (it also swaps `output`).
     */
    setCompose(
      id: string,
      input: SetComposeInput,
      from?: readonly ComposeFrom[],
    ): Promise<Generation | null> {
      const compose = GenerationComposeSchema.omit({ startedAt: true, finishedAt: true }).parse(input);
      const filter: Filter<Generation> = { _id: id };
      if (from && from.length > 0) {
        const statuses = from.filter((s): s is ComposeStatus => s !== 'none');
        const alternatives: Filter<Generation>[] = [];
        if (from.includes('none')) alternatives.push({ compose: { $exists: false } });
        if (statuses.length > 0) alternatives.push({ 'compose.status': { $in: statuses } });
        filter.$or = alternatives;
      }
      const now = new Date();
      const terminal = compose.status !== 'pending';
      const fixed: Record<string, unknown> = { ...compose };
      if (terminal) fixed.finishedAt = now;
      return col.findOneAndUpdate(
        filter,
        [
          {
            $set: {
              compose: {
                $mergeObjects: [
                  { $literal: fixed },
                  compose.status === 'skipped'
                    ? {}
                    : { startedAt: { $ifNull: ['$compose.startedAt', now] } },
                ],
              },
            },
          },
        ],
        { returnDocument: 'after' },
      );
    },

    /**
     * T-922: the video-service mixed the voice in. Atomic `compose.pending → succeeded`: the mixed file
     * becomes `output`, the original video moves to `rawOutput`, `compose` records `outputKey`
     * (= `output.key`), `fitApplied`, `finishedAt`. Returns the updated doc, or null when `compose` was
     * not `pending` (already settled by the watchdog / a duplicate result) — only a non-null caller may
     * continue with settlement.
     */
    markComposed(
      id: string,
      result: { output: GenerationOutput; fitApplied?: FitApplied },
    ): Promise<Generation | null> {
      const output = GenerationOutputSchema.parse(result.output);
      const fitApplied = result.fitApplied ? FitAppliedSchema.parse(result.fitApplied) : undefined;
      return col.findOneAndUpdate(
        { _id: id, 'compose.status': 'pending' },
        [
          {
            $set: {
              rawOutput: '$output',
              output: { $literal: output },
              compose: {
                $mergeObjects: [
                  '$compose',
                  {
                    $literal: {
                      status: 'succeeded',
                      outputKey: output.key,
                      ...(fitApplied ? { fitApplied } : {}),
                      finishedAt: new Date(),
                    },
                  },
                ],
              },
            },
          },
        ],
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
