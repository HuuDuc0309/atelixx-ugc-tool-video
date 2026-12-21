// Unit tests for the pure event → state derivation (lib/project-events.ts) and the SSE stream
// (lib/project-events-stream.ts, with a fake EventSource) — no browser, no real EventSource.
import type { GetProjectRes, RunEvent } from '@ugc/core';
import { STATUS_MESSAGES } from '@ugc/core';
import { describe, expect, it, vi } from 'vitest';
import {
  applyEvent,
  applyEvents,
  initialProjectEventsState,
  isTerminal,
  parseEventData,
  projectEventsReducer,
  stateFromSnapshot,
  type ProjectEventsState,
} from './project-events';
import { createProjectEventsStream, type EventSourceFactory, type EventSourceLike } from './project-events-stream';

// --- fixtures -----------------------------------------------------------------------------

const PROJECT_ID = 'p1';
const RUN_ID = 'r1';

/** Deterministic uuid-shaped id (RunEvent.id must be a uuid). */
function uuid(n: number): string {
  return `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
}

function ev(seq: number, type: RunEvent['type'], payload: unknown, createdAt = '2026-12-17T10:00:00.000Z'): RunEvent {
  return {
    id: uuid(seq),
    projectId: PROJECT_ID,
    runId: RUN_ID,
    seq,
    type,
    payload,
    createdAt,
  } as RunEvent;
}

const RUNNING_SNAPSHOT: GetProjectRes = {
  project: {
    id: PROJECT_ID,
    title: 'Review tại cửa hàng',
    templateSlug: 'review-cua-hang',
    status: 'running',
    inputValues: { storeName: 'Shop A' },
    note: 'Lưu ý: quay ngang mặt hộp',
    referenceImages: [],
    createdAt: '2026-12-17T09:00:00.000Z',
    updatedAt: '2026-12-17T09:05:00.000Z',
    completedAt: null,
  },
  template: {
    slug: 'review-cua-hang',
    name: 'Review tại cửa hàng',
    description: '',
    coverUrl: null,
    previewUrl: null,
    previewDurationSec: null,
    inputSchema: {
      textFields: [{ key: 'storeName', label: 'Tên cửa hàng', type: 'text', required: true, maxLength: 60, multiline: false }],
      imageSlots: [{ key: 'product', label: 'Hộp sữa', min: 1, max: 2 }],
    },
  },
  messages: [{ id: 'm1', role: 'user', text: 'Lưu ý: quay ngang mặt hộp', createdAt: '2026-12-17T09:00:00.000Z' }],
  run: {
    id: RUN_ID,
    status: 'running',
    error: null,
    createdAt: '2026-12-17T09:05:00.000Z',
    finishedAt: null,
  },
  result: null,
  lastEventSeq: 2,
};

// --- stateFromSnapshot --------------------------------------------------------------------

describe('stateFromSnapshot', () => {
  it('draft → idle, unlocked', () => {
    const s = stateFromSnapshot({
      ...RUNNING_SNAPSHOT,
      project: { ...RUNNING_SNAPSHOT.project, status: 'draft' },
      run: null,
      lastEventSeq: 0,
    });
    expect(s.phase).toBe('idle');
    expect(s.locked).toBe(false);
    expect(s.lastSeq).toBe(0);
  });

  it('running without video → running, locked, seq from snapshot', () => {
    const s = stateFromSnapshot(RUNNING_SNAPSHOT);
    expect(s.phase).toBe('running');
    expect(s.locked).toBe(true);
    expect(s.lastSeq).toBe(2);
    expect(s.runId).toBe(RUN_ID);
    expect(s.video).toBeNull();
    expect(s.assistantMessages).toEqual([]);
  });

  it('completed with result → video phase', () => {
    const s = stateFromSnapshot({
      ...RUNNING_SNAPSHOT,
      project: { ...RUNNING_SNAPSHOT.project, status: 'completed', completedAt: '2026-12-17T09:10:00.000Z' },
      run: { ...RUNNING_SNAPSHOT.run!, status: 'completed', finishedAt: '2026-12-17T09:10:00.000Z' },
      result: {
        generationId: 'g1',
        status: 'succeeded',
        videoUrl: '/api/projects/p1/video',
        durationSec: 8,
        error: null,
      },
    });
    expect(s.phase).toBe('video');
    expect(s.locked).toBe(true);
    expect(s.video?.videoUrl).toBe('/api/projects/p1/video');
    expect(s.error).toBeNull();
    expect(isTerminal(s)).toBe(true);
  });

  it('completed without video → error with run error message', () => {
    const s = stateFromSnapshot({
      ...RUNNING_SNAPSHOT,
      project: { ...RUNNING_SNAPSHOT.project, status: 'completed' },
      run: {
        ...RUNNING_SNAPSHOT.run!,
        status: 'failed',
        error: { code: 'PROVIDER_ERROR', message: 'Tạo video không thành công.' },
      },
    });
    expect(s.phase).toBe('error');
    expect(s.error?.code).toBe('PROVIDER_ERROR');
    expect(isTerminal(s)).toBe(true);
  });

  it('failed → error, falls back to DEFAULT message when run.error is null', () => {
    const s = stateFromSnapshot({
      ...RUNNING_SNAPSHOT,
      project: { ...RUNNING_SNAPSHOT.project, status: 'failed' },
      run: { ...RUNNING_SNAPSHOT.run!, status: 'failed', error: null },
    });
    expect(s.phase).toBe('error');
    expect(s.error?.message.length).toBeGreaterThan(0);
  });
});

// --- applyEvent ---------------------------------------------------------------------------

const start = (): ProjectEventsState =>
  applyEvent(initialProjectEventsState, ev(1, 'run.started', { runId: RUN_ID }));

describe('applyEvent', () => {
  it('ignores events with seq <= lastSeq (replay overlap)', () => {
    const base = start();
    const dup = applyEvent(base, ev(1, 'run.started', { runId: 'other' }));
    expect(dup).toBe(base);
  });

  it('run.started → running + locked', () => {
    const s = start();
    expect(s.phase).toBe('running');
    expect(s.locked).toBe(true);
    expect(s.runId).toBe(RUN_ID);
    expect(s.lastSeq).toBe(1);
  });

  it('status updates step + message', () => {
    const s = applyEvent(start(), ev(2, 'status', { step: 'agent', state: 'running', message: STATUS_MESSAGES.agent.running }));
    expect(s.step).toBe('agent');
    expect(s.statusMessage).toBe(STATUS_MESSAGES.agent.running);
    expect(s.phase).toBe('running');
  });

  it('status can move idle → running (event before snapshot)', () => {
    const s = applyEvent(initialProjectEventsState, ev(2, 'status', { step: 'agent', state: 'running', message: 'x' }));
    expect(s.phase).toBe('running');
  });

  it('assistant.message accumulates', () => {
    let s = applyEvent(start(), ev(2, 'assistant.message', { text: 'a' }));
    s = applyEvent(s, ev(3, 'assistant.message', { text: 'b' }));
    expect(s.assistantMessages).toEqual(['a', 'b']);
  });

  it('artifact.created → video phase and clears error', () => {
    let s = applyEvent(start(), ev(2, 'run.error', { runId: RUN_ID, code: 'PROVIDER_ERROR', message: 'fail' }));
    expect(s.phase).toBe('error');
    s = applyEvent(s, ev(3, 'artifact.created', { generationId: 'g1', videoUrl: '/v.mp4', durationSec: 8 }));
    expect(s.phase).toBe('video');
    expect(s.video?.videoUrl).toBe('/v.mp4');
    expect(s.error).toBeNull();
  });

  it('run.completed with video stays video', () => {
    let s = applyEvent(start(), ev(2, 'artifact.created', { generationId: 'g1', videoUrl: '/v.mp4', durationSec: 8 }));
    s = applyEvent(s, ev(3, 'run.completed', { runId: RUN_ID }));
    expect(s.phase).toBe('video');
  });

  it('run.completed without video → error', () => {
    const s = applyEvent(start(), ev(2, 'run.completed', { runId: RUN_ID }));
    expect(s.phase).toBe('error');
  });

  it('run.error keeps a delivered video visible', () => {
    let s = applyEvent(start(), ev(2, 'artifact.created', { generationId: 'g1', videoUrl: '/v.mp4', durationSec: 8 }));
    s = applyEvent(s, ev(3, 'run.error', { runId: RUN_ID, code: 'PROVIDER_ERROR', message: 'late failure' }));
    expect(s.phase).toBe('video');
    expect(s.error).toBeNull();
  });

  it('run.error without video → error with payload message', () => {
    const s = applyEvent(start(), ev(2, 'run.error', { runId: RUN_ID, code: 'RATE_LIMITED', message: 'Quá nhiều yêu cầu.' }));
    expect(s.phase).toBe('error');
    expect(s.error?.code).toBe('RATE_LIMITED');
    expect(s.error?.message).toBe('Quá nhiều yêu cầu.');
  });

  it('run.locked sets locked without touching phase', () => {
    const s = applyEvent(start(), ev(2, 'run.locked', {}));
    expect(s.locked).toBe(true);
    expect(s.phase).toBe('running');
  });
});

// --- applyEvents / reducer / parse --------------------------------------------------------

describe('applyEvents', () => {
  it('sorts by seq and applies in order', () => {
    const s = applyEvents(initialProjectEventsState, [
      ev(3, 'artifact.created', { generationId: 'g1', videoUrl: '/v.mp4', durationSec: 8 }),
      ev(1, 'run.started', { runId: RUN_ID }),
      ev(2, 'status', { step: 'video', state: 'running', message: 'Đang tạo video…' }),
      ev(2, 'status', { step: 'agent', state: 'running', message: 'duplicate seq ignored' }),
    ]);
    expect(s.step).toBe('video');
    expect(s.phase).toBe('video');
    expect(s.events.map((e) => e.seq)).toEqual([1, 2, 3]);
  });
});

describe('projectEventsReducer', () => {
  it('submitted: idle → running optimistically', () => {
    const s = projectEventsReducer(initialProjectEventsState, { type: 'submitted', runId: RUN_ID });
    expect(s.phase).toBe('running');
    expect(s.locked).toBe(true);
    expect(s.runId).toBe(RUN_ID);
  });

  it('submitted is ignored when not idle', () => {
    const base = stateFromSnapshot(RUNNING_SNAPSHOT);
    expect(projectEventsReducer(base, { type: 'submitted', runId: 'x' })).toBe(base);
  });

  it('snapshot replaces the state, then stream events with higher seq are re-applied', () => {
    // The stream already delivered seq 3 (video) while the snapshot (fetched before) says seq 2.
    const withVideo = applyEvents(initialProjectEventsState, [
      ev(3, 'artifact.created', { generationId: 'g1', videoUrl: '/v.mp4', durationSec: 8 }),
    ]);
    const merged = projectEventsReducer(withVideo, { type: 'snapshot', snapshot: RUNNING_SNAPSHOT });
    // Snapshot says running (lastEventSeq 2) but the stream event seq 3 is re-applied → video.
    expect(merged.phase).toBe('video');
    expect(merged.lastSeq).toBe(3);
  });
});

describe('parseEventData', () => {
  it('parses a valid SSE data frame', () => {
    const raw = JSON.stringify(ev(1, 'run.started', { runId: RUN_ID }));
    const parsed = parseEventData(raw);
    expect(parsed?.type).toBe('run.started');
    expect(parsed?.payload).toEqual({ runId: RUN_ID });
  });

  it('returns null on invalid json / unknown type', () => {
    expect(parseEventData('not json')).toBeNull();
    expect(parseEventData(JSON.stringify({ type: 'nope' }))).toBeNull();
  });
});

// --- stream -------------------------------------------------------------------------------

type Listener = (event: { data?: string }) => void;

class FakeEventSource implements EventSourceLike {
  listeners = new Map<string, Listener>();
  closed = false;

  addEventListener(type: string, listener: Listener): void {
    this.listeners.set(type, listener);
  }
  close(): void {
    this.closed = true;
  }
  emit(type: string, data?: string): void {
    this.listeners.get(type)?.({ data });
  }
}

function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void } {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

describe('createProjectEventsStream', () => {
  it('delivers typed frames to onEvent, dedupes by seq, resumes with ?after=', async () => {
    const sources: FakeEventSource[] = [];
    const urls: string[] = [];
    const events: RunEvent[] = [];
    const gate = deferred<void>();

    const factory: EventSourceFactory = (url, _projectId, _after) => {
      urls.push(url);
      const source = new FakeEventSource();
      sources.push(source);
      return source;
    };

    const stream = createProjectEventsStream({
      projectId: PROJECT_ID,
      after: 2,
      onEvent: (event) => {
        events.push(event);
        if (events.length === 1) gate.resolve();
      },
      factory,
    });

    expect(urls[0]).toBe(`/api/projects/${PROJECT_ID}/events?after=2`);
    sources[0]!.emit('open');
    sources[0]!.emit('status', JSON.stringify(ev(3, 'status', { step: 'video', state: 'running', message: 'Đang tạo video…' })));
    // Duplicate frame (same seq) must be dropped.
    sources[0]!.emit('status', JSON.stringify(ev(3, 'status', { step: 'video', state: 'running', message: 'dup' })));
    // Unknown event type frame is ignored.
    sources[0]!.emit('nope', JSON.stringify(ev(4, 'run.locked', {})));

    await gate.promise;
    expect(events.map((e) => e.seq)).toEqual([3]);
    expect(stream.status()).toBe('open');
    stream.close();
    expect(sources[0]!.closed).toBe(true);
  });

  it('reconnects with ?after=<lastSeq> after an error and applies backlog', async () => {
    vi.useFakeTimers();
    try {
      const sources: FakeEventSource[] = [];
      const events: RunEvent[] = [];
      const factory: EventSourceFactory = (_url, _projectId, _after) => {
        const source = new FakeEventSource();
        sources.push(source);
        return source;
      };

      const stream = createProjectEventsStream({
        projectId: PROJECT_ID,
        after: 0,
        onEvent: (event) => events.push(event),
        factory,
      });

      const first = sources[0]!;
      first.emit('open');
      first.emit('run.started', JSON.stringify(ev(1, 'run.started', { runId: RUN_ID })));
      first.emit('error'); // connection drops

      await vi.advanceTimersByTimeAsync(500);
      expect(sources.length).toBe(2);
      // Reconnect asks for everything after the last applied seq.
      expect(stream.status()).toBe('reconnecting');
      // Backlog replay on the new connection, including a gap-fill for seq 2.
      sources[1]!.emit('open');
      sources[1]!.emit('status', JSON.stringify(ev(2, 'status', { step: 'agent', state: 'running', message: 'ok' })));
      sources[1]!.emit('status', JSON.stringify(ev(3, 'status', { step: 'prompt', state: 'running', message: 'ok2' })));
      expect(events.map((e) => e.seq)).toEqual([1, 2, 3]);
      stream.close();
    } finally {
      vi.useRealTimers();
    }
  });
});
