// In-memory doubles for the debug timeline repo (T-911): no Mongo needed.
import { randomUUID } from 'node:crypto';
import { DebugEventDocSchema, type Counter, type DebugEventDoc } from '@ugc/core';
import { describe, expect, it } from 'vitest';
import type { DbCollections } from '../collections.js';
import { createDebugEventsRepo, toDebugEvent } from './debug-events.js';

function collections() {
  const docs: DebugEventDoc[] = [];
  const counters = new Map<string, Counter>();
  const c = {
    debugEvents: {
      async insertOne(doc: DebugEventDoc) {
        docs.push(doc);
      },
      find(query: { runId: string }) {
        const rows = docs.filter((d) => d.runId === query.runId).sort((a, b) => a.seq - b.seq);
        return {
          sort() {
            return this;
          },
          limit(n: number) {
            rows.splice(n);
            return this;
          },
          async toArray() {
            return rows;
          },
        };
      },
    },
    counters: {
      async findOneAndUpdate(filter: { _id: string }, update: { $inc: { seq: number } }) {
        const current = counters.get(filter._id) ?? { _id: filter._id, seq: 0 };
        current.seq += update.$inc.seq;
        counters.set(filter._id, current);
        return current;
      },
    },
  };
  return { c: c as unknown as DbCollections, docs, counters };
}

describe('debug events repo', () => {
  it('allocates a per-run seq and stores a validated document', async () => {
    const { c, docs } = collections();
    const repo = createDebugEventsRepo(c);
    const runId = randomUUID();

    const first = await repo.insert({
      projectId: randomUUID(),
      runId,
      kind: 'tool_call',
      name: 'mcp__app__generate_video',
      input: '{"prompt":"x"}',
      output: null,
      at: new Date().toISOString(),
    });
    const second = await repo.insert({
      projectId: first.projectId,
      runId,
      kind: 'tool_result',
      name: 'mcp__app__generate_video',
      input: null,
      output: '{"ok":true}',
      toolUseId: 'toolu_1',
      isError: false,
      at: new Date().toISOString(),
    });

    expect([first.seq, second.seq]).toEqual([1, 2]);
    expect(docs).toHaveLength(2);
    expect(DebugEventDocSchema.safeParse(second).success).toBe(true);

    const wire = toDebugEvent(second);
    expect(wire).toMatchObject({
      runId,
      seq: 2,
      kind: 'tool_result',
      output: '{"ok":true}',
      toolUseId: 'toolu_1',
      isError: false,
    });
    // A tool_call stored without the T-913 fields reads back as null / false.
    expect(toDebugEvent(first)).toMatchObject({ toolUseId: null, isError: false });
    // A legacy row (no fields at all) maps to the same defaults.
    const legacy = { ...first } as Record<string, unknown>;
    delete legacy.toolUseId;
    delete legacy.isError;
    expect(toDebugEvent(legacy as unknown as typeof first)).toMatchObject({ toolUseId: null, isError: false });
    expect(typeof wire.createdAt).toBe('string');
  });

  it('lists a run timeline ascending by seq', async () => {
    const { c } = collections();
    const repo = createDebugEventsRepo(c);
    const runId = randomUUID();
    for (const kind of ['prompt', 'step', 'assistant'] as const) {
      await repo.insert({ projectId: randomUUID(), runId, kind, name: null, input: null, output: null, at: new Date().toISOString() });
    }
    const list = await repo.listByRun(runId);
    expect(list.map((d) => d.kind)).toEqual(['prompt', 'step', 'assistant']);
    expect(list.map((d) => d.seq)).toEqual([1, 2, 3]);
  });
});
