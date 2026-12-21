import type { DebugEventPayload, InternalEventReq } from '@ugc/core';
import { DEBUG_TRUNCATED_MARK } from '@ugc/core';
import { createLogger } from '@ugc/shared/agent';
import { describe, expect, it, vi } from 'vitest';
import { createDebugEmitter, createDebugObserver } from './debug-events.js';
import type { InternalClient } from './internal-client.js';

const logger = createLogger({ service: 'agent-service-test', level: 'silent' });
const projectId = '11111111-1111-4111-8111-111111111111';
const runId = '22222222-2222-4222-8222-222222222222';

function client() {
  const events: InternalEventReq[] = [];
  const emitEvent = vi.fn(async (event: InternalEventReq) => {
    events.push(event);
  });
  return { client: { emitEvent } as unknown as InternalClient, events, emitEvent };
}

function payloads(events: InternalEventReq[]): DebugEventPayload[] {
  return events.map((e) => e.payload as DebugEventPayload);
}

describe('createDebugEmitter', () => {
  it('is a silent no-op when the run is not a debug run', async () => {
    const first = client();
    const emitter = createDebugEmitter(first.client, { projectId, runId, debug: false }, logger);
    await emitter.toolCall('mcp__app__generate_video', { prompt: 'x' });
    await emitter.toolResult('mcp__app__generate_video', { ok: true });
    await emitter.emit({ kind: 'assistant', name: null, input: null, output: 'hi' });
    expect(first.emitEvent).not.toHaveBeenCalled();
  });

  it('posts tool_call / tool_result with the tool_use id and the error flag', async () => {
    const second = client();
    const emitter = createDebugEmitter(second.client, { projectId, runId, debug: true }, logger);
    await emitter.toolCall('mcp__app__generate_video', { prompt: 'x' }, 'toolu_1');
    await emitter.toolResult('mcp__app__generate_video', { ok: true, videoUrl: '/v' }, { toolUseId: 'toolu_1' });
    await emitter.toolResult('Read', 'ENOENT', { error: true, toolUseId: 'toolu_2' });

    expect(second.events).toHaveLength(3);
    expect(second.events[0]).toMatchObject({
      projectId,
      runId,
      type: 'debug',
      payload: {
        kind: 'tool_call',
        name: 'mcp__app__generate_video',
        input: '{"prompt":"x"}',
        output: null,
        toolUseId: 'toolu_1',
        isError: false,
      },
    });
    expect(second.events[1]).toMatchObject({
      payload: { kind: 'tool_result', output: '{"ok":true,"videoUrl":"/v"}', toolUseId: 'toolu_1', isError: false },
    });
    // A failed tool stays a tool_result (so it pairs with its call) but is flagged.
    expect(second.events[2]).toMatchObject({
      payload: { kind: 'tool_result', name: 'Read', output: 'ENOENT', toolUseId: 'toolu_2', isError: true },
    });
  });

  it('never throws when the api is unreachable', async () => {
    const emitEvent = vi.fn(async () => {
      throw new Error('api down');
    });
    const emitter = createDebugEmitter(
      { emitEvent } as unknown as InternalClient,
      { projectId, runId, debug: true },
      logger,
    );
    await expect(emitter.toolCall('Read', { file_path: 'x' })).resolves.toBeUndefined();
  });

  it('posts events strictly in call order even when earlier posts are slower', async () => {
    const order: string[] = [];
    const emitEvent = vi.fn(async (event: InternalEventReq) => {
      const name = (event.payload as DebugEventPayload).name ?? '';
      // The first event is the slowest: without the queue it would land last.
      await new Promise((r) => setTimeout(r, name === 'a' ? 30 : 1));
      order.push(name);
    });
    const emitter = createDebugEmitter(
      { emitEvent } as unknown as InternalClient,
      { projectId, runId, debug: true },
      logger,
    );
    void emitter.step('a');
    void emitter.step('b');
    void emitter.step('c');
    await emitter.flush();
    expect(order).toEqual(['a', 'b', 'c']);
  });

  it('keeps a 60 KB field whole but cuts one over the field cap with the explicit marker', async () => {
    const c = client();
    const emitter = createDebugEmitter(c.client, { projectId, runId, debug: true }, logger);
    await emitter.toolResult('Read', 'x'.repeat(60_000), { toolUseId: 't1' });
    await emitter.toolResult('Read', 'y'.repeat(70_000), { toolUseId: 't2' });
    const [small, big] = payloads(c.events);
    expect(small!.output).toHaveLength(60_000);
    expect(big!.output).toHaveLength(65_536);
    expect(big!.output!.endsWith(DEBUG_TRUNCATED_MARK)).toBe(true);
  });

  it('enforces the run budget: drops later events with ONE marker, still posts usage / run_finished', async () => {
    const c = client();
    const emitter = createDebugEmitter(
      c.client,
      { projectId, runId, debug: true },
      logger,
      { fieldMaxChars: 1_000, runMaxChars: 2_500, runMaxEvents: 100 },
    );
    for (let i = 0; i < 6; i++) {
      await emitter.emit({ kind: 'assistant', output: `${i}`.repeat(1_000) });
    }
    await emitter.emit({ kind: 'usage', name: 'result', output: '{"numTurns":2}' });
    await emitter.step('run_finished', { status: 'completed' });

    const got = payloads(c.events);
    const assistants = got.filter((p) => p.kind === 'assistant');
    // 2500 chars of budget: two full fields, then a cut third, the rest dropped.
    expect(assistants.length).toBeLessThan(6);
    const total = got.reduce((n, p) => n + (p.input?.length ?? 0) + (p.output?.length ?? 0), 0);
    expect(total).toBeLessThan(2_500 + 1_000);
    expect(got.filter((p) => p.name === 'debug_truncated')).toHaveLength(1);
    expect(got.some((p) => p.kind === 'usage')).toBe(true);
    expect(got.at(-1)).toMatchObject({ kind: 'step', name: 'run_finished' });
  });

  it('enforces the event cap', async () => {
    const c = client();
    const emitter = createDebugEmitter(
      c.client,
      { projectId, runId, debug: true },
      logger,
      { runMaxEvents: 3 },
    );
    for (let i = 0; i < 10; i++) await emitter.emit({ kind: 'assistant', output: `m${i}` });
    const got = payloads(c.events);
    expect(got.filter((p) => p.kind === 'assistant')).toHaveLength(3);
    expect(got.filter((p) => p.name === 'debug_truncated')).toHaveLength(1);
  });
});

describe('createDebugObserver', () => {
  it('maps SDK observations to the contract kinds', async () => {
    const c = client();
    const emitter = createDebugEmitter(c.client, { projectId, runId, debug: true }, logger);
    const observer = createDebugObserver(emitter);

    observer.prompt('SYSTEM', 'system');
    observer.prompt('USER');
    observer.session({
      model: 'chang-chanh',
      cwd: '/workspace',
      tools: ['Read'],
      skills: [],
      mcpServers: [{ name: 'app', status: 'connected' }],
      permissionMode: 'dontAsk',
      claudeCodeVersion: '2.1.0',
      stub: true,
    });
    observer.thinking('hmm');
    observer.assistant('hello');
    observer.toolCall('Read', { file_path: 'a' }, 'toolu_9');
    observer.toolResult('Read', 'body', { toolUseId: 'toolu_9' });
    observer.usage({
      subtype: 'success',
      isError: false,
      numTurns: 2,
      durationMs: 1500,
      durationApiMs: 1200,
      totalCostUsd: 0.01,
      stopReason: null,
      tokens: { input: 10, output: 5, cacheRead: 0, cacheCreation: 0 },
      modelUsage: {},
    });
    await emitter.flush();

    const got = payloads(c.events);
    expect(got.map((p) => p.kind)).toEqual([
      'prompt',
      'prompt',
      'session',
      'thinking',
      'assistant',
      'tool_call',
      'tool_result',
      'usage',
    ]);
    expect(got[0]).toMatchObject({ name: 'system', input: 'SYSTEM' });
    expect(got[1]).toMatchObject({ name: 'user', input: 'USER' });
    expect(JSON.parse(got[2]!.output!)).toMatchObject({ model: 'chang-chanh', stub: true });
    expect(got[5]).toMatchObject({ toolUseId: 'toolu_9' });
    expect(got[6]).toMatchObject({ toolUseId: 'toolu_9', output: 'body' });
    expect(JSON.parse(got[7]!.output!)).toMatchObject({ numTurns: 2, totalCostUsd: 0.01 });
  });
});
