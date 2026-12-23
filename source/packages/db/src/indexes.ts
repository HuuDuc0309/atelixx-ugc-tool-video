// Indexes from contracts/02-data-model.md. Idempotent (createIndexes is a no-op if identical).
import { SCRIPT_USAGE_RETENTION_DAYS } from '@ugc/core';
import type { Db } from 'mongodb';
import { getCollections } from './collections.js';

export async function ensureIndexes(db: Db): Promise<void> {
  const c = getCollections(db);
  await Promise.all([
    c.projects.createIndexes([
      { key: { createdAt: -1 }, name: 'createdAt_-1' },
      { key: { status: 1 }, name: 'status_1' },
      // T-933: a customer lists only their own projects (newest first).
      { key: { userId: 1, createdAt: -1 }, name: 'userId_1_createdAt_-1' },
    ]),
    // T-933: Google identity is the unique key; the lower-cased email is unique too (admin allow-list lookups).
    c.users.createIndexes([
      { key: { googleSub: 1 }, name: 'googleSub_1_unique', unique: true },
      { key: { emailLower: 1 }, name: 'emailLower_1_unique', unique: true },
    ]),
    // T-933: Mongo removes a session at `expiresAt`; userId for "log out everywhere".
    c.sessions.createIndexes([
      { key: { expiresAt: 1 }, name: 'expiresAt_1_ttl', expireAfterSeconds: 0 },
      { key: { userId: 1 }, name: 'userId_1' },
    ]),
    // T-934: per-customer script memory. The TTL index is a fixed 90-day garbage collector (Mongo cannot change
    // `expireAfterSeconds` without collMod); the configurable window is applied by the read query.
    c.scriptUsages.createIndexes([
      { key: { runId: 1 }, name: 'runId_1_unique', unique: true },
      { key: { userId: 1, templateSlug: 1, createdAt: -1 }, name: 'userId_1_templateSlug_1_createdAt_-1' },
      {
        key: { createdAt: 1 },
        name: 'createdAt_1_ttl',
        expireAfterSeconds: SCRIPT_USAGE_RETENTION_DAYS * 86_400,
      },
    ]),
    c.messages.createIndexes([
      { key: { projectId: 1, createdAt: 1 }, name: 'projectId_1_createdAt_1' },
    ]),
    c.runs.createIndexes([
      { key: { projectId: 1, createdAt: -1 }, name: 'projectId_1_createdAt_-1' },
      { key: { status: 1 }, name: 'status_1' },
    ]),
    c.generations.createIndexes([
      { key: { runId: 1 }, name: 'runId_1_unique', unique: true },
      { key: { projectId: 1 }, name: 'projectId_1' },
      {
        key: { templateSlug: 1, model: 1, createdAt: -1 },
        name: 'templateSlug_1_model_1_createdAt_-1',
      },
      { key: { status: 1 }, name: 'status_1' },
    ]),
    c.runEvents.createIndexes([
      { key: { projectId: 1, seq: 1 }, name: 'projectId_1_seq_1_unique', unique: true },
    ]),
    c.debugEvents.createIndexes([
      { key: { runId: 1, seq: 1 }, name: 'runId_1_seq_1_unique', unique: true },
    ]),
    c.creditLedger.createIndexes([
      { key: { accountId: 1, createdAt: -1 }, name: 'accountId_1_createdAt_-1' },
      { key: { generationId: 1 }, name: 'generationId_1' },
    ]),
    c.workspaceVersions.createIndexes([
      { key: { path: 1, createdAt: -1 }, name: 'path_1_createdAt_-1' },
    ]),
    // T-922: at most one voice clip per run (a failed attempt keeps the slot, for audit).
    c.voiceClips.createIndexes([
      { key: { runId: 1 }, name: 'runId_1_unique', unique: true },
      { key: { projectId: 1 }, name: 'projectId_1' },
    ]),
  ]);
}
