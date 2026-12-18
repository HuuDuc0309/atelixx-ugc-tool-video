import type { InternalEventReq } from '@ugc/core';
import { createLogger } from '@ugc/shared/agent';
import { describe, expect, it, vi } from 'vitest';
import { createDebugEmitter } from './debug-events.js';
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

describe('createDebugEmitter', () => {
  it('is a silent no-op when the run is not a debug run', async () => {
    const first = client();
    const emitter = createDebugEmitter(first.client, { projectId, runId, debug: false }, logger);
    await emitter.toolCall('mcp__app__generate_video', { prompt: 'x' });
    await emitter.toolResult('mcp__app__generate_video', { ok: true });
    await emitter.emit({ kind: 'assistant', name: null, input: null, output: 'hi' });
    expect(first.emitEvent).not.toHaveBeenCalled();
  });

  it('posts debug events (tool_call/tool_result/error) for a debug run', async () => {
    const second = client();
    const emitter = createDebugEmitter(second.client, { projectId, runId, debug: true }, logger);
    await emitter.toolCall('mcp__app__generate_video', { prompt: 'x' });
    await emitter.toolResult('mcp__app__generate_video', { ok: true, videoUrl: '/v' });
    await emitter.toolResult('mcp__app__get_project_context', { error: { code: 'NOT_FOUND' } }, true);

    expect(second.events).toHaveLength(3);
    expect(second.events[0]).toMatchObject({
      projectId,
      runId,
      type: 'debug',
      payload: { kind: 'tool_call', name: 'mcp__app__generate_video', input: '{"prompt":"x"}', output: null },
    });
    expect(second.events[1]).toMatchObject({
      type: 'debug',
      payload: { kind: 'tool_result', output: '{"ok":true,"videoUrl":"/v"}' },
    });
    // A tool error is its own kind so the admin timeline can flag it.
    expect(second.events[2]).toMatchObject({ type: 'debug', payload: { kind: 'error' } });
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
});
