// `settings` key/value (contract 02: not required in M1, kept ready).
import type { DbCollections } from '../collections.js';

export function createSettingsRepo(c: DbCollections) {
  const col = c.settings;
  return {
    async get(key: string): Promise<unknown> {
      const doc = await col.findOne({ _id: key });
      return doc ? doc.value : undefined;
    },
    async set(key: string, value: unknown): Promise<void> {
      await col.updateOne(
        { _id: key },
        { $set: { value, updatedAt: new Date() } },
        { upsert: true },
      );
    },
  };
}

export type SettingsRepo = ReturnType<typeof createSettingsRepo>;
