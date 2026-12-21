import { describe, expect, it } from 'vitest';
import { DEBUG_FIELD_MAX_CHARS, DEBUG_TRUNCATED_MARK } from './constants.js';
import { DebugEventKind } from './enums.js';
import {
  DebugEventPayloadSchema,
  RunEventPayloadSchemas,
  RunEventSchema,
  RunEventType,
  STATUS_MESSAGES,
  debugEventsChannel,
  DebugSessionInfoSchema,
  DebugUsageInfoSchema,
  debugJson,
  truncateDebugText,
  formatSseEvent,
  parseRunEventPayload,
  projectEventsChannel,
  statusPayload,
  type RunEvent,
} from './events.js';

const base = {
  id: '3b241101-e2bb-4255-8caf-4136c566a962',
  projectId: '9f1c2b7e-3a4d-4c5e-8f60-71829a0b1c2d',
  runId: '0e6f3a52-1c3b-4b8e-9d4f-2a1b3c4d5e6f',
  seq: 1,
  createdAt: '2026-12-17T10:00:00.000Z',
};

describe('RunEventSchema', () => {
  it('has a payload schema for every event type', () => {
    expect(Object.keys(RunEventPayloadSchemas).sort()).toEqual([...RunEventType].sort());
  });

  it('parses each valid event type', () => {
    const events = [
      { ...base, type: 'run.started', payload: { runId: base.runId } },
      { ...base, type: 'status', payload: { step: 'video', state: 'running', message: 'x' } },
      { ...base, type: 'assistant.message', payload: { text: 'Video của bạn đã sẵn sàng.' } },
      {
        ...base,
        type: 'artifact.created',
        payload: { generationId: 'g', videoUrl: '/api/projects/p/video', durationSec: null },
      },
      { ...base, type: 'run.completed', payload: { runId: base.runId } },
      {
        ...base,
        type: 'run.error',
        payload: { runId: base.runId, code: 'TIMEOUT', message: 'Quá lâu' },
      },
      { ...base, runId: null, type: 'run.locked', payload: {} },
    ];
    for (const e of events) expect(RunEventSchema.safeParse(e).success, e.type).toBe(true);
  });

  it('rejects mismatched payloads, unknown type, bad error code, bad seq', () => {
    expect(
      RunEventSchema.safeParse({ ...base, type: 'status', payload: { text: 'x' } }).success,
    ).toBe(false);
    expect(RunEventSchema.safeParse({ ...base, type: 'run.unknown', payload: {} }).success).toBe(
      false,
    );
    expect(
      RunEventSchema.safeParse({
        ...base,
        type: 'run.error',
        payload: { runId: 'r', code: 'BOOM', message: 'x' },
      }).success,
    ).toBe(false);
    expect(
      RunEventSchema.safeParse({ ...base, seq: 0, type: 'run.locked', payload: {} }).success,
    ).toBe(false);
  });

  it('parseRunEventPayload validates by type', () => {
    expect(parseRunEventPayload('run.completed', { runId: 'r' })).toEqual({ runId: 'r' });
    expect(() => parseRunEventPayload('artifact.created', { generationId: 'g' })).toThrow();
  });
});

describe('status helpers', () => {
  it('STATUS_MESSAGES matches contract 08', () => {
    expect(STATUS_MESSAGES.agent.running).toBe('Đang đọc mẫu video và thông tin của bạn…');
    expect(STATUS_MESSAGES.prompt.running).toBe('Đang viết kịch bản hình ảnh cho video…');
    expect(STATUS_MESSAGES.prompt.done).toBe('Đã chuẩn bị xong, bắt đầu tạo video.');
    expect(STATUS_MESSAGES.video.running).toBe('Đang tạo video, thường mất vài phút…');
    expect(STATUS_MESSAGES.video.done).toBe('Video đã sẵn sàng.');
  });

  it('statusPayload uses standard message, or error message for error state', () => {
    expect(statusPayload('video', 'running')).toEqual({
      step: 'video',
      state: 'running',
      message: STATUS_MESSAGES.video.running,
    });
    expect(statusPayload('video', 'error', 'Không đủ credit')).toEqual({
      step: 'video',
      state: 'error',
      message: 'Không đủ credit',
    });
    expect(statusPayload('agent', 'error').message.length).toBeGreaterThan(0);
  });
});

describe('debug events (T-911)', () => {
  it('DebugEventPayloadSchema accepts every kind and defaults name/input/output to null', () => {
    for (const kind of DebugEventKind) {
      const parsed = DebugEventPayloadSchema.parse({ kind, at: base.createdAt });
      expect(parsed).toEqual({
        kind,
        name: null,
        input: null,
        output: null,
        toolUseId: null,
        isError: false,
        at: base.createdAt,
      });
    }
    expect(
      DebugEventPayloadSchema.safeParse({ kind: 'nope', at: base.createdAt }).success,
    ).toBe(false);
    // Oversized fields are rejected (the agent truncates before sending).
    expect(
      DebugEventPayloadSchema.safeParse({
        kind: 'assistant',
        output: 'x'.repeat(DEBUG_FIELD_MAX_CHARS + 1),
        at: base.createdAt,
      }).success,
    ).toBe(false);
  });

  it('debugJson truncates to the cap and serializes objects', () => {
    expect(debugJson({ a: 1 })).toBe('{"a":1}');
    expect(debugJson('plain')).toBe('plain');
    expect(debugJson(null)).toBeNull();
    expect(debugJson(undefined)).toBeNull();
    // Cut text keeps within the cap and ends with the explicit marker (T-913).
    const long = debugJson('x'.repeat(DEBUG_FIELD_MAX_CHARS + 10), 30)!;
    expect(long).toHaveLength(30);
    expect(long.endsWith(DEBUG_TRUNCATED_MARK)).toBe(true);
    expect(debugJson('x'.repeat(DEBUG_FIELD_MAX_CHARS))).toHaveLength(DEBUG_FIELD_MAX_CHARS);
    expect(truncateDebugText('short', 100)).toBe('short');
    // A circular object must not throw.
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    expect(typeof debugJson(circular)).toBe('string');
  });

  it('keeps toolUseId / isError on a tool_result payload (T-913)', () => {
    const parsed = DebugEventPayloadSchema.parse({
      kind: 'tool_result',
      name: 'Read',
      output: 'file body',
      toolUseId: 'toolu_01',
      isError: true,
      at: base.createdAt,
    });
    expect(parsed).toMatchObject({ toolUseId: 'toolu_01', isError: true });
  });

  it('DebugSessionInfo / DebugUsageInfo parse tolerant JSON with defaults (T-913)', () => {
    const session = DebugSessionInfoSchema.parse({ model: 'm', tools: ['Read'], mcpServers: [{ name: 'app' }] });
    expect(session).toMatchObject({ model: 'm', tools: ['Read'], skills: [], stub: false });
    expect(session.mcpServers).toEqual([{ name: 'app', status: '' }]);

    const usage = DebugUsageInfoSchema.parse({ numTurns: 3, durationMs: 1200, totalCostUsd: 0.0123 });
    expect(usage).toMatchObject({ numTurns: 3, isError: false, tokens: { input: 0, output: 0 } });
  });

  it('debugEventsChannel is separate from the customer project channel', () => {
    expect(debugEventsChannel('r1')).toBe('debug:r1');
    expect(debugEventsChannel('r1')).not.toBe(projectEventsChannel('r1'));
  });
});

describe('SSE / redis helpers', () => {
  it('formats an SSE frame and channel name', () => {
    const e: RunEvent<'run.completed'> = {
      ...base,
      seq: 7,
      type: 'run.completed',
      payload: { runId: 'r' },
    };
    expect(formatSseEvent(e)).toBe(`id: 7\nevent: run.completed\ndata: ${JSON.stringify(e)}\n\n`);
    expect(projectEventsChannel('p1')).toBe('project:p1');
  });

  it('RunEvent union narrows on type (compile-time check)', () => {
    const e = RunEventSchema.parse({
      ...base,
      type: 'status',
      payload: { step: 'agent', state: 'done', message: 'm' },
    });
    const asUnion: RunEvent = e;
    if (asUnion.type === 'status') expect(asUnion.payload.step).toBe('agent');
  });
});
