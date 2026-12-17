// Transport-agnostic SSE pump (contracts/08-events-sse.md). Kept separate from the Fastify
// adapter so the replay/realtime ordering can be unit-tested without opening a socket.
//
// Ordering guarantee (no loss, no duplicate):
//   1. Subscribe to the realtime channel FIRST — any event published from now on is buffered.
//   2. Replay persisted events with seq > afterSeq, in order; each updates `maxSent`.
//   3. Drain the buffer (events that arrived during 1–2), dropping seq <= maxSent, then flip
//      to direct streaming. Steps 2→3→flip run with NO await between them, so no realtime
//      message can interleave and slip past (Node is single-threaded; a pub/sub `message`
//      is delivered as a macrotask, never mid-synchronous-block).
// `emitEvent` inserts into Mongo before it publishes, so any published event we received is
// already replay-visible: the overlap is deduped by `maxSent`, never lost.
import {
  RunEventSchema,
  SSE_HEARTBEAT_FRAME,
  formatSseEvent,
  type RunEvent,
} from '@ugc/core';
import type { Subscription } from '@ugc/shared';

/** Minimal write surface (Node ServerResponse in prod, a recording array in tests). */
export interface EventSink {
  write(chunk: string): void;
}

export type StartSseStreamDeps = {
  /** Persisted events with seq > afterSeq, ascending (SSE replay). */
  replay(afterSeq: number): Promise<RunEvent[]>;
  /**
   * Subscribe to the project's realtime channel. `onRaw` receives each raw JSON message;
   * `onError` reports a subscriber-connection error (logged, non-fatal — ioredis
   * auto-resubscribes on reconnect). Must resolve only once the subscription is active.
   */
  subscribe(onRaw: (raw: string) => void, onError: (err: Error) => void): Promise<Subscription>;
  /** Heartbeat comment interval (`SSE_HEARTBEAT_MS`). */
  heartbeatMs: number;
  /** Injectable timers for tests; default to unref'd global timers. */
  setInterval?: (fn: () => void, ms: number) => ReturnType<typeof setInterval>;
  clearInterval?: (handle: ReturnType<typeof setInterval>) => void;
  /** Called when a subscriber-connection error arrives (for logging only). */
  onSubscribeError?: (err: Error) => void;
};

export interface SseStream {
  /** Resolves once replay is flushed and realtime streaming is live; rejects on failure. */
  ready: Promise<void>;
  /** Stop the heartbeat and release the subscriber. Idempotent; safe at any point. */
  close(): Promise<void>;
}

function defaultSetInterval(fn: () => void, ms: number): ReturnType<typeof setInterval> {
  const handle = setInterval(fn, ms);
  handle.unref?.();
  return handle;
}

/**
 * Start streaming a project's events into `sink`, replaying everything with seq > afterSeq
 * first. Returns immediately with a handle: `ready` settles once replay has been flushed
 * and realtime streaming is live. The caller owns the transport and must invoke `close()`
 * when the client disconnects (and on its own errors) to release the Redis subscriber.
 */
export function startSseStream(
  sink: EventSink,
  afterSeq: number,
  deps: StartSseStreamDeps,
): SseStream {
  const setIntervalFn = deps.setInterval ?? defaultSetInterval;
  const clearIntervalFn = deps.clearInterval ?? clearInterval;

  let closed = false;
  let replaying = true;
  let maxSent = afterSeq;
  const buffer: RunEvent[] = [];
  let subscription: Subscription | null = null;
  let heartbeat: ReturnType<typeof setInterval> | null = null;

  const writeEvent = (event: RunEvent): void => {
    // Drop anything already sent (replay/realtime overlap) or out of order.
    if (closed || event.seq <= maxSent) return;
    maxSent = event.seq;
    sink.write(formatSseEvent(event));
  };

  const onRaw = (raw: string): void => {
    if (closed) return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return; // malformed frame — ignore rather than kill the stream
    }
    const result = RunEventSchema.safeParse(parsed);
    if (!result.success) return;
    if (replaying) buffer.push(result.data);
    else writeEvent(result.data);
  };

  const close = async (): Promise<void> => {
    if (closed) return;
    closed = true;
    if (heartbeat !== null) {
      clearIntervalFn(heartbeat);
      heartbeat = null;
    }
    const sub = subscription;
    subscription = null;
    if (sub) await sub.close().catch(() => undefined);
  };

  const ready = (async (): Promise<void> => {
    // 1) Subscribe BEFORE replay so nothing published in between is lost.
    const sub = await deps.subscribe(onRaw, (err) => deps.onSubscribeError?.(err));
    subscription = sub;
    if (closed) {
      // Closed while subscribing — release immediately.
      subscription = null;
      await sub.close().catch(() => undefined);
      return;
    }

    // 2) Replay persisted events.
    const replay = await deps.replay(afterSeq);
    if (closed) return;

    // 3) Flush replay, then the buffer, then switch to realtime — all synchronous (no
    //    await), so no realtime message can slip past the `replaying` flag.
    for (const event of replay) writeEvent(event);
    buffer.sort((a, b) => a.seq - b.seq);
    for (const event of buffer) writeEvent(event);
    buffer.length = 0;
    replaying = false;

    heartbeat = setIntervalFn(() => {
      if (!closed) sink.write(SSE_HEARTBEAT_FRAME);
    }, deps.heartbeatMs);
  })();

  // A failed start must not leave a subscriber behind.
  const readyGuarded = ready.catch(async (err: unknown) => {
    await close();
    throw err;
  });

  return { ready: readyGuarded, close };
}
