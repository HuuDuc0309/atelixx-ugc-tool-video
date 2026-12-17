import { eventCounterId } from '@ugc/core';
import type { DbCollections } from '../collections.js';
import { isDuplicateKeyError } from '../util.js';

export function createCountersRepo(c: DbCollections) {
  const col = c.counters;
  return {
    /** Atomic per-project event seq (1, 2, 3...). Contract 02 pattern. */
    async nextSeq(projectId: string): Promise<number> {
      const _id = eventCounterId(projectId);
      // Concurrent first upserts may race on _id; the server usually retries, retry here too.
      for (let attempt = 0; ; attempt++) {
        try {
          const doc = await col.findOneAndUpdate(
            { _id },
            { $inc: { seq: 1 } },
            { upsert: true, returnDocument: 'after' },
          );
          if (!doc) throw new Error(`counter upsert returned null for ${_id}`);
          return doc.seq;
        } catch (err) {
          if (attempt < 3 && isDuplicateKeyError(err)) continue;
          throw err;
        }
      }
    },

    /** Last seq handed out (0 if none). */
    async currentSeq(projectId: string): Promise<number> {
      const doc = await col.findOne({ _id: eventCounterId(projectId) });
      return doc?.seq ?? 0;
    },
  };
}

export type CountersRepo = ReturnType<typeof createCountersRepo>;
