import {
  AppError,
  DEFAULT_CREDIT_ACCOUNT_ID,
  ProjectSchema,
  type InputValues,
  type Project,
  type ProjectStatus,
  type ReferenceImage,
} from '@ugc/core';
import type { Filter } from 'mongodb';
import type { DbCollections } from '../collections.js';
import { clampLimit, newId, pageByCreatedAt } from '../util.js';

export type CreateProjectInput = {
  title: string;
  templateSlug: string;
  templateVersion?: string | null;
  creditAccountId?: string;
  /** T-933: owner (`users._id`). Omitted = legacy / auth-disabled project. */
  userId?: string | null;
  /** T-911: admin debug project (hidden from the customer history). Default false. */
  debug?: boolean;
  /** T-911: stub video for this debug project (set on submit). Default false. */
  stub?: boolean;
};

export type SetProjectInput = {
  inputValues: InputValues;
  note: string;
  templateVersion: string | null;
};

export type ListProjectsOptions = {
  /** default 20, max 100 */
  limit?: number;
  /** createdAt of the last item of the previous page (exclusive). */
  cursor?: Date | null;
  /** `false` = customer history only (T-911); omitted = every project. */
  debug?: boolean;
  /** T-933: only this user's projects (legacy projects without an owner never match). Omitted = every owner. */
  userId?: string;
};

const SetInputSchema = ProjectSchema.pick({ inputValues: true, note: true, templateVersion: true });

export function createProjectsRepo(c: DbCollections) {
  const col = c.projects;

  return {
    async create(input: CreateProjectInput): Promise<Project> {
      const now = new Date();
      const doc = ProjectSchema.parse({
        _id: newId(),
        title: input.title,
        templateSlug: input.templateSlug,
        templateVersion: input.templateVersion ?? null,
        status: 'draft',
        inputValues: {},
        note: '',
        referenceImages: [],
        creditAccountId: input.creditAccountId ?? DEFAULT_CREDIT_ACCOUNT_ID,
        userId: input.userId ?? null,
        activeRunId: null,
        debug: input.debug ?? false,
        stub: input.stub ?? false,
        createdAt: now,
        updatedAt: now,
        completedAt: null,
      } satisfies Project);
      await col.insertOne(doc);
      return doc;
    },

    get(id: string): Promise<Project | null> {
      return col.findOne({ _id: id });
    },

    /** Like `get` but throws `AppError('NOT_FOUND')`. */
    async getOrThrow(id: string): Promise<Project> {
      const p = await col.findOne({ _id: id });
      if (!p) throw new AppError('NOT_FOUND');
      return p;
    },

    /**
     * Newest first. Pass `nextCursor` back as `cursor` for the next page.
     * T-911: the customer history passes `debug: false`; debug projects stay admin-only.
     */
    async list(
      opts: ListProjectsOptions = {},
    ): Promise<{ items: Project[]; nextCursor: Date | null }> {
      const limit = clampLimit(opts.limit, 20, 100);
      const filter: Filter<Project> = {};
      if (opts.cursor) filter.createdAt = { $lt: opts.cursor };
      // Backward compatible: documents written before T-911 have no `debug` field, so
      // `debug: false` must match "not debug" ($ne) rather than an exact false value.
      if (opts.userId !== undefined) filter.userId = opts.userId;
      if (opts.debug === false) filter.debug = { $ne: true };
      else if (opts.debug === true) filter.debug = true;
      const docs = await col
        .find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .limit(limit + 1)
        .toArray();
      return pageByCreatedAt(docs, limit);
    },

    /** Set inputValues/note/templateVersion while still draft. Throws PROJECT_LOCKED otherwise. */
    async setInput(id: string, input: SetProjectInput): Promise<void> {
      const { inputValues, note, templateVersion } = SetInputSchema.parse(input);
      const res = await col.updateOne(
        { _id: id, status: 'draft' },
        { $set: { inputValues, note, templateVersion, updatedAt: new Date() } },
      );
      if (res.matchedCount === 0) throw await lockedOrNotFound(id);
    },

    /** `$push` reference images while still draft. Throws PROJECT_LOCKED otherwise. */
    async pushReferenceImages(id: string, images: ReferenceImage[]): Promise<void> {
      if (images.length === 0) return;
      const parsed = ProjectSchema.shape.referenceImages.parse(images);
      const res = await col.updateOne(
        { _id: id, status: 'draft' },
        { $push: { referenceImages: { $each: parsed } }, $set: { updatedAt: new Date() } },
      );
      if (res.matchedCount === 0) throw await lockedOrNotFound(id);
    },

    /**
     * Atomic lock draft → running (contract 02). Succeeds for exactly one caller.
     * Throws `AppError('PROJECT_LOCKED')` (or NOT_FOUND) otherwise.
     */
    async lock(id: string, activeRunId: string): Promise<void> {
      const res = await col.updateOne(
        { _id: id, status: 'draft' },
        { $set: { status: 'running', activeRunId, updatedAt: new Date() } },
      );
      if (res.modifiedCount === 0) throw await lockedOrNotFound(id);
    },

    /**
     * Set status (e.g. running → completed/failed on finish/watchdog). `completedAt` is set
     * for completed/failed. With `expectedStatus` the update only applies from that status.
     * Returns true if a document was updated.
     */
    async setStatus(
      id: string,
      status: ProjectStatus,
      opts: { expectedStatus?: ProjectStatus | ProjectStatus[] } = {},
    ): Promise<boolean> {
      const now = new Date();
      const filter: Record<string, unknown> = { _id: id };
      if (opts.expectedStatus !== undefined) {
        filter.status = Array.isArray(opts.expectedStatus)
          ? { $in: opts.expectedStatus }
          : opts.expectedStatus;
      }
      const terminal = status === 'completed' || status === 'failed';
      const res = await col.updateOne(filter, {
        $set: { status, updatedAt: now, ...(terminal ? { completedAt: now } : {}) },
      });
      return res.modifiedCount > 0;
    },

    /**
     * T-916: is anything still in flight for this template? True when a project of the template
     * is `running`, or a run `queued|running` belongs to one (debug projects count too).
     */
    async hasActiveForTemplate(templateSlug: string): Promise<boolean> {
      const running = await col.countDocuments({ templateSlug, status: 'running' }, { limit: 1 });
      if (running > 0) return true;
      const activeRuns = await c.runs
        .aggregate([
          { $match: { status: { $in: ['queued', 'running'] } } },
          {
            $lookup: {
              from: col.collectionName,
              localField: 'projectId',
              foreignField: '_id',
              as: 'project',
              pipeline: [{ $match: { templateSlug } }, { $project: { _id: 1 } }],
            },
          },
          { $match: { 'project.0': { $exists: true } } },
          { $limit: 1 },
          { $project: { _id: 1 } },
        ])
        .toArray();
      return activeRuns.length > 0;
    },
  };

  async function lockedOrNotFound(id: string): Promise<AppError> {
    const exists = await col.countDocuments({ _id: id }, { limit: 1 });
    return new AppError(exists ? 'PROJECT_LOCKED' : 'NOT_FOUND');
  }
}

export type ProjectsRepo = ReturnType<typeof createProjectsRepo>;
