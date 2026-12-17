import { WorkspaceVersionSchema, type WorkspaceVersion } from '@ugc/core';
import type { DbCollections } from '../collections.js';
import { clampLimit, newId } from '../util.js';

export function createWorkspaceVersionsRepo(c: DbCollections) {
  const col = c.workspaceVersions;
  return {
    async insert(input: { path: string; backupPath: string }): Promise<WorkspaceVersion> {
      const doc = WorkspaceVersionSchema.parse({
        _id: newId(),
        path: input.path,
        backupPath: input.backupPath,
        createdAt: new Date(),
      } satisfies WorkspaceVersion);
      await col.insertOne(doc);
      return doc;
    },

    get(id: string): Promise<WorkspaceVersion | null> {
      return col.findOne({ _id: id });
    },

    /** Versions of one file, newest first. Default limit 50, max 200. */
    listByPath(path: string, limit?: number): Promise<WorkspaceVersion[]> {
      return col
        .find({ path })
        .sort({ createdAt: -1, _id: -1 })
        .limit(clampLimit(limit, 50, 200))
        .toArray();
    },
  };
}

export type WorkspaceVersionsRepo = ReturnType<typeof createWorkspaceVersionsRepo>;
