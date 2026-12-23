// In-memory double for the script_usages repo (T-934): no Mongo needed.
import { randomUUID } from 'node:crypto';
import { ScriptMetaSchema, type ScriptUsage } from '@ugc/core';
import { describe, expect, it } from 'vitest';
import type { DbCollections } from '../collections.js';
import { createScriptUsagesRepo } from './script-usages.js';

function collections() {
  const docs: ScriptUsage[] = [];
  const c = {
    scriptUsages: {
      async insertOne(doc: ScriptUsage) {
        if (docs.some((d) => d.runId === doc.runId)) {
          throw Object.assign(new Error('E11000 duplicate key'), { code: 11000 });
        }
        docs.push(doc);
      },
      find(q: { userId: string; templateSlug: string; createdAt: { $gte: Date } }) {
        let rows = docs.filter(
          (d) => d.userId === q.userId && d.templateSlug === q.templateSlug && d.createdAt >= q.createdAt.$gte,
        );
        const cursor = {
          sort: (_s: { createdAt: -1 }) => {
            rows = [...rows].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
            return cursor;
          },
          limit: (n: number) => {
            rows = rows.slice(0, n);
            return cursor;
          },
          toArray: async () => rows,
        };
        return cursor;
      },
    },
  };
  return { docs, c: c as unknown as DbCollections };
}

const meta = ScriptMetaSchema.parse({ template: 'A', chain: ['open_rush', 'sell_show'], claims: ['d3_k2'], lineIds: ['1a2b3c4d'], seed: 3 });
const ago = (ms: number) => new Date(Date.now() - ms);

describe('scriptUsages repo (in-memory)', () => {
  it('record validates, defaults generationId and is idempotent per run', async () => {
    const { c, docs } = collections();
    const repo = createScriptUsagesRepo(c);
    const runId = randomUUID();
    expect(await repo.record({ userId: 'u1', templateSlug: 't', runId, meta })).toEqual({ created: true });
    expect(await repo.record({ userId: 'u1', templateSlug: 't', runId, meta })).toEqual({ created: false });
    expect(docs).toHaveLength(1);
    expect(docs[0]).toMatchObject({ userId: 'u1', templateSlug: 't', generationId: null, meta });
  });

  it('rejects a document that is not ids-only (a spoken sentence is not an id)', async () => {
    const { c } = collections();
    const repo = createScriptUsagesRepo(c);
    const bad = { ...meta, lineIds: ['Chị ơi lấy giúp em một lốc nhé'] };
    await expect(repo.record({ userId: 'u1', templateSlug: 't', runId: 'r1', meta: bad })).rejects.toThrow();
  });

  it('recent: same customer + template only, inside the window, newest first, capped by limit', async () => {
    const { c } = collections();
    const repo = createScriptUsagesRepo(c);
    await repo.record({ userId: 'u1', templateSlug: 't', runId: 'a', meta, createdAt: ago(3000) });
    await repo.record({ userId: 'u1', templateSlug: 't', runId: 'b', meta, createdAt: ago(1000) });
    await repo.record({ userId: 'u1', templateSlug: 't', runId: 'c', meta, createdAt: ago(2000) });
    await repo.record({ userId: 'u1', templateSlug: 't', runId: 'old', meta, createdAt: ago(10 * 86_400_000) });
    await repo.record({ userId: 'u1', templateSlug: 'other', runId: 'd', meta });
    await repo.record({ userId: 'u2', templateSlug: 't', runId: 'e', meta });
    const since = ago(7 * 86_400_000);
    const rows = await repo.recent('u1', 't', { limit: 5, since });
    expect(rows.map((r) => r.runId)).toEqual(['b', 'c', 'a']);
    expect((await repo.recent('u1', 't', { limit: 2, since })).map((r) => r.runId)).toEqual(['b', 'c']);
    expect(await repo.recent('u1', 't', { limit: 0, since })).toEqual([]);
    expect(await repo.recent('nobody', 't', { limit: 5, since })).toEqual([]);
  });
});
