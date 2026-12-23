// SSE stream for one project (contracts/08-events-sse.md), framework-free so it can be unit
// tested without a browser: the EventSource factory is injectable.
//
// Reconnect strategy: the browser's EventSource reconnects on its own, but it cannot be told
// which factory to use (mock) nor observed reliably, so on `error` we close it and open a new
// one with `?after=<lastSeq>` (the api also accepts the Last-Event-ID header). Backoff grows
// from 500ms to 8s; a successful `open` resets it.
import { RunEventType, type RunEvent } from '@ugc/core';
import { USE_MOCK } from './env';
import { createMockEventSource } from './mock/mock-events';
import { parseEventData } from './project-events';

/** Minimal surface of EventSource used by the stream (easy to fake in tests). */
export interface EventSourceLike {
  close(): void;
  addEventListener(type: string, listener: (event: { data?: string }) => void): void;
}

/** Builds the stream source. `url`/`after` are ignored by the mock. */
export type EventSourceFactory = (url: string, projectId: string, after: number) => EventSourceLike;

export type StreamStatus = 'connecting' | 'open' | 'reconnecting' | 'closed';

export type ProjectEventsStreamOptions = {
  projectId: string;
  /** Replay events with seq > after (snapshot `lastEventSeq`). */
  after?: number;
  onEvent: (event: RunEvent) => void;
  onStatus?: (status: StreamStatus) => void;
  /** Defaults to the browser EventSource (mock when NEXT_PUBLIC_USE_MOCK=1). */
  factory?: EventSourceFactory;
  /** Base URL of the api; defaults to NEXT_PUBLIC_API_URL. */
  baseUrl?: string;
  reconnectDelayMs?: number;
  maxReconnectDelayMs?: number;
};

export interface ProjectEventsStream {
  close(): void;
  /** Force an immediate reconnect (e.g. after the tab regains focus). */
  reconnect(): void;
  status(): StreamStatus;
}

const RUN_EVENT_TYPES: readonly string[] = RunEventType;

function defaultFactory(): EventSourceFactory {
  if (USE_MOCK) return createMockEventSource;
  // T-933: the stream is the signed-in customer's own → send the session cookie.
  return (url) => new EventSource(url, { withCredentials: true }) as EventSourceLike;
}

export function createProjectEventsStream(opts: ProjectEventsStreamOptions): ProjectEventsStream {
  const factory = opts.factory ?? defaultFactory();
  const baseDelay = opts.reconnectDelayMs ?? 500;
  const maxDelay = opts.maxReconnectDelayMs ?? 8_000;
  const baseUrl = opts.baseUrl;

  let source: EventSourceLike | null = null;
  let lastSeq = opts.after ?? 0;
  let status: StreamStatus = 'connecting';
  let closed = false;
  let attempt = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const setStatus = (next: StreamStatus) => {
    if (status === next) return;
    status = next;
    opts.onStatus?.(next);
  };

  const streamUrl = () => {
    const base = (baseUrl ?? '').replace(/\/+$/, '');
    const qs = lastSeq > 0 ? `?after=${lastSeq}` : '';
    return `${base}/api/projects/${encodeURIComponent(opts.projectId)}/events${qs}`;
  };

  const scheduleReconnect = () => {
    if (closed) return;
    const delay = Math.min(baseDelay * 2 ** attempt, maxDelay);
    attempt += 1;
    setStatus('reconnecting');
    timer = setTimeout(() => {
      timer = null;
      connect();
    }, delay);
  };

  function connect(): void {
    if (closed) return;
    setStatus(attempt === 0 ? 'connecting' : 'reconnecting');
    let es: EventSourceLike;
    try {
      es = factory(streamUrl(), opts.projectId, lastSeq);
    } catch {
      scheduleReconnect();
      return;
    }
    source = es;

    es.addEventListener('open', () => {
      if (closed) return;
      attempt = 0;
      setStatus('open');
    });

    es.addEventListener('error', () => {
      if (closed) return;
      es.close();
      if (source === es) source = null;
      scheduleReconnect();
    });

    for (const type of RUN_EVENT_TYPES) {
      es.addEventListener(type, (message) => {
        if (closed || typeof message.data !== 'string') return;
        const event = parseEventData(message.data);
        if (!event) return;
        // Replay overlap / duplicate frames are dropped by seq.
        if (event.seq <= lastSeq) return;
        lastSeq = event.seq;
        opts.onEvent(event);
      });
    }
  }

  connect();

  return {
    close() {
      if (closed) return;
      closed = true;
      if (timer !== null) clearTimeout(timer);
      timer = null;
      source?.close();
      source = null;
      setStatus('closed');
    },
    reconnect() {
      if (closed) return;
      if (timer !== null) clearTimeout(timer);
      timer = null;
      source?.close();
      source = null;
      attempt = 0;
      connect();
    },
    status: () => status,
  };
}
