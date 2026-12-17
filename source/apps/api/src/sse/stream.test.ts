// SSE pump tests (T-013, contracts/08): replay order, events published while replaying
// (buffered — no loss, no duplicate), realtime dedup by seq, heartbeat, and close()
// releasing the subscriber. No socket, no Redis — a recording sink + fake subscription.
import { SSE_HEARTBEAT_FRAME, formatSseEvent, type RunEvent } from '@ugc/core';
import type { Subscription } from '@ugc/shared';
import { describe, expect, it, vi } from 'vitest';
import { startSseStream, type EventSink, type StartSseStreamDeps } from './stream.js';

function statusEvent(seq: number, message = `m${seq}`): RunEvent {
  return {
    id: `00000000-0000-4000-8000-${String(seq).padStart(12, '0')}`,
    projectId: 'p1',
    runId: 'r1',
    seq,
    type: 'status',
    payload: { step: 'agent', state: 'running', message },
    createdAt: new Date(1_700_000_000_000 + seq * 1000).toISOString(),
  };
}

function recordingSink(): EventSink & { frames: string[]; events(): RunEvent[] } {
  const frames: string[] = [];
  return {
    frames,
    write(chunk: string) {
      frames.push(chunk);
    },
    events(): RunEvent[] {
      return frames
        .filter((f) => f.startsWith('id: '))
        .map((f) => JSON.parse(f.split('\ndata: ')[1]!.trim()) as RunEvent);
    },
  };
}

/** Subscription fake + a way for the test to publish raw channel frames. */
function fakeChannel() {
  let onRaw: ((raw: string) => void) | null = null;
  const state = { closed: 0 };
  const subscription: Subscription = {
    channels: ['project:p1'],
    async close() {
      state.closed += 1;
    },
  };
  return {
    state,
    /** Deliver a RunEvent as Redis would. */
    publish(event: RunEvent) {
      onRaw?.(JSON.stringify(event));
    },
    publishRaw(raw: string) {
      onRaw?.(raw);
    },
    subscribe: async (fn: (raw: string) => void): Promise<Subscription> => {
      onRaw = fn;
      return subscription;
    },
  };
}

function deps(
  replay: StartSseStreamDeps['replay'],
  subscribe: StartSseStreamDeps['subscribe'],
  extra: Partial<StartSseStreamDeps> = {},
): StartSseStreamDeps {
  return { replay, subscribe, heartbeatMs: 15_000, ...extra };
}

describe('startSseStream', () => {
  it('replays persisted events in seq order, framed per contract', async () => {
    const sink = recordingSink();
    const channel = fakeChannel();
    const stream = startSseStream(
      sink,
      0,
      deps(async () => [statusEvent(1), statusEvent(2), statusEvent(3)], channel.subscribe),
    );
    await stream.ready;

    expect(sink.events().map((e) => e.seq)).toEqual([1, 2, 3]);
    expect(sink.frames[0]).toBe(formatSseEvent(statusEvent(1)));
    expect(sink.frames[0]).toMatch(/^id: 1\nevent: status\ndata: \{.*\}\n\n$/);
    await stream.close();
  });

  it('resumes from Last-Event-ID / ?after (only seq > after)', async () => {
    const sink = recordingSink();
    const channel = fakeChannel();
    const stream = startSseStream(
      sink,
      5,
      deps(
        async (after) => [statusEvent(after + 1), statusEvent(after + 2)],
        channel.subscribe,
      ),
    );
    await stream.ready;
    expect(sink.events().map((e) => e.seq)).toEqual([6, 7]);
    await stream.close();
  });

  it('keeps events published during replay, in order, without duplicates', async () => {
    const sink = recordingSink();
    const channel = fakeChannel();
    const stream = startSseStream(
      sink,
      0,
      deps(async () => {
        // Redis delivers 2/3 (already persisted — overlap with replay) and 4 (persisted
        // after the replay snapshot) while Mongo is still being read.
        channel.publish(statusEvent(2, 'live-2'));
        channel.publish(statusEvent(3, 'live-3'));
        channel.publish(statusEvent(4, 'live-4'));
        return [statusEvent(1), statusEvent(2, 'replayed-2'), statusEvent(3, 'replayed-3')];
      }, channel.subscribe),
    );
    await stream.ready;

    const events = sink.events();
    expect(events.map((e) => e.seq)).toEqual([1, 2, 3, 4]);
    // Persisted copy wins for the overlap; the buffered seq 4 is not lost.
    expect((events[1]!.payload as { message: string }).message).toBe('replayed-2');
    expect((events[3]!.payload as { message: string }).message).toBe('live-4');
    await stream.close();
  });

  it('drops realtime duplicates and out-of-order frames (seq <= maxSent)', async () => {
    const sink = recordingSink();
    const channel = fakeChannel();
    const stream = startSseStream(
      sink,
      0,
      deps(async () => [statusEvent(1), statusEvent(2)], channel.subscribe),
    );
    await stream.ready;

    channel.publish(statusEvent(2));
    channel.publish(statusEvent(1));
    channel.publish(statusEvent(3));
    channel.publish(statusEvent(3));
    expect(sink.events().map((e) => e.seq)).toEqual([1, 2, 3]);
    await stream.close();
  });

  it('ignores malformed / schema-invalid channel messages instead of crashing', async () => {
    const sink = recordingSink();
    const channel = fakeChannel();
    const stream = startSseStream(sink, 0, deps(async () => [], channel.subscribe));
    await stream.ready;

    channel.publishRaw('not json');
    channel.publishRaw(JSON.stringify({ seq: 1, type: 'nope' }));
    channel.publish(statusEvent(1));
    expect(sink.events().map((e) => e.seq)).toEqual([1]);
    await stream.close();
  });

  it('writes `: ping` heartbeats and clears the timer on close', async () => {
    const sink = recordingSink();
    const channel = fakeChannel();
    let tick: (() => void) | null = null;
    const clear = vi.fn();
    const stream = startSseStream(
      sink,
      0,
      deps(async () => [], channel.subscribe, {
        heartbeatMs: 15_000,
        setInterval: (fn) => {
          tick = fn;
          return 1 as unknown as ReturnType<typeof setInterval>;
        },
        clearInterval: clear,
      }),
    );
    await stream.ready;

    expect(tick).toBeTypeOf('function');
    tick!();
    expect(sink.frames).toContain(SSE_HEARTBEAT_FRAME);
    await stream.close();
    expect(clear).toHaveBeenCalledTimes(1);
  });

  it('close() releases the subscriber exactly once and ignores later writes', async () => {
    const sink = recordingSink();
    const channel = fakeChannel();
    const stream = startSseStream(sink, 0, deps(async () => [], channel.subscribe));
    await stream.ready;

    await stream.close();
    await stream.close();
    expect(channel.state.closed).toBe(1);

    const before = sink.frames.length;
    channel.publish(statusEvent(9));
    expect(sink.frames.length).toBe(before);
  });

  it('releases the subscriber when closed while replay is still running', async () => {
    const sink = recordingSink();
    const channel = fakeChannel();
    let releaseReplay!: () => void;
    const gate = new Promise<void>((resolve) => {
      releaseReplay = resolve;
    });
    const stream = startSseStream(
      sink,
      0,
      deps(async () => {
        await gate;
        return [statusEvent(1)];
      }, channel.subscribe),
    );
    // Subscriber is open, replay is pending: a client disconnect here must not leak it.
    await vi.waitFor(() => expect(channel.state.closed).toBe(0));
    await stream.close();
    expect(channel.state.closed).toBe(1);

    releaseReplay();
    await stream.ready;
    expect(channel.state.closed).toBe(1); // still exactly one
    expect(sink.frames).toEqual([]); // nothing written after close
  });

  it('releases the subscriber when subscribe itself fails', async () => {
    const sink = recordingSink();
    const stream = startSseStream(
      sink,
      0,
      deps(async () => [], async () => {
        throw new Error('redis down');
      }),
    );
    await expect(stream.ready).rejects.toThrow('redis down');
    // ready rejected → close already ran; calling it again is a no-op.
    await stream.close();
  });

  it('releases the subscriber when replay fails', async () => {
    const sink = recordingSink();
    const channel = fakeChannel();
    const stream = startSseStream(
      sink,
      0,
      deps(async () => {
        throw new Error('mongo down');
      }, channel.subscribe),
    );
    await expect(stream.ready).rejects.toThrow('mongo down');
    expect(channel.state.closed).toBe(1);
  });
});
