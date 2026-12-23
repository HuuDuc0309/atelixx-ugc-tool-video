// script_usages (T-934, contracts/02): per-customer short-term script memory. One row per real accepted video:
// ids / hashes only (never the spoken text). Keyed by (userId, templateSlug).
import { ScriptUsageSchema, type ScriptMeta, type ScriptUsage } from '@ugc/core';
import type { DbCollections } from '../collections.js';
import { isDuplicateKeyError, newId } from '../util.js';

export type RecordScriptUsageInput = {
  userId: string;
  templateSlug: string;
  runId: string;
  generationId?: string | null;
  meta: ScriptMeta;
  /** Tests only; default now. */
  createdAt?: Date;
};

export type RecentScriptUsagesOptions = {
  /** Newest N rows (N >= 1). */
  limit: number;
  /** Only rows created at or after this instant (the TTL window). */
  since: Date;
};

export function createScriptUsagesRepo(c: DbCollections) {
  const col = c.scriptUsages;
  return {
    /**
     * Remember one video. Idempotent per `runId` (unique index): a repeat call (agent retry) returns
     * `{ created: false }` and writes nothing.
     */
    async record(input: RecordScriptUsageInput): Promise<{ created: boolean }> {
      const doc = ScriptUsageSchema.parse({
        _id: newId(),
        userId: input.userId,
        templateSlug: input.templateSlug,
        runId: input.runId,
        generationId: input.generationId ?? null,
        meta: input.meta,
        createdAt: input.createdAt ?? new Date(),
      } satisfies ScriptUsage);
      try {
        await col.insertOne(doc);
        return { created: true };
      } catch (err) {
        if (isDuplicateKeyError(err)) return { created: false };
        throw err;
      }
    },

    /** A customer's newest videos of one template inside the window, newest first. */
    async recent(userId: string, templateSlug: string, options: RecentScriptUsagesOptions): Promise<ScriptUsage[]> {
      if (options.limit < 1) return [];
      return col
        .find({ userId, templateSlug, createdAt: { $gte: options.since } })
        .sort({ createdAt: -1 })
        .limit(options.limit)
        .toArray();
    },
  };
}

export type ScriptUsagesRepo = ReturnType<typeof createScriptUsagesRepo>;
