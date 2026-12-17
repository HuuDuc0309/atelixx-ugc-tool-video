// Fake SSE source for the mock (NEXT_PUBLIC_USE_MOCK=1). Drives `store.mockEventsFor` in
// real time from `submittedAt`, so a reload mid-run resumes correctly: the first connection
// replays everything that has already "happened", then streams the rest on schedule.
import type { RunEvent } from '@ugc/core';
import type { EventSourceFactory, EventSourceLike } from '../project-events-stream';
import { findMockProject, mockEventsFor } from './store';

type Listener = (event: { data?: string }) => void;

class MockEventSource implements EventSourceLike {
  private listeners = new Map<string, Set<Listener>>();
  private timers: ReturnType<typeof setTimeout>[] = [];
  private closed = false;

  constructor(projectId: string, after: number, startAt: number) {
    const entry = findMockProject(projectId);
    this.emitOpen();
    if (!entry || entry.submittedAt === null) return; // draft/unknown: stay silent like a held connection

    // Replay: everything that already happened, skipping seq the client already applied.
    for (const event of mockEventsFor(entry, startAt)) {
      if (event.seq > after) queueMicrotask(() => this.emit(event));
    }

    // Stream the rest on schedule (offset from submittedAt).
    const elapsed = startAt - entry.submittedAt;
    const offsets = mockEventsFor(entry, Number.MAX_SAFE_INTEGER).map(
      (e) => Date.parse(e.createdAt) - entry.submittedAt!,
    );

    offsets
      .filter((at) => at > elapsed)
      .forEach((at) => {
        this.timers.push(
          setTimeout(() => {
            if (this.closed) return;
            const events = mockEventsFor(entry, entry.submittedAt! + at);
            const event = events[events.length - 1];
            if (event && event.seq > after) this.emit(event);
          }, at - elapsed),
        );
      });
  }

  private emit(event: RunEvent): void {
    if (this.closed) return;
    const set = this.listeners.get(event.type);
    if (set) for (const listener of set) listener({ data: JSON.stringify(event) });
  }

  private emitOpen(): void {
    queueMicrotask(() => {
      if (this.closed) return;
      for (const listener of this.listeners.get('open') ?? []) listener({});
    });
  }

  addEventListener(type: string, listener: Listener): void {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(listener);
  }

  close(): void {
    this.closed = true;
    for (const timer of this.timers) clearTimeout(timer);
    this.timers = [];
    this.listeners.clear();
  }
}

/**
 * EventSourceFactory for the mock stream. `url` is ignored; `after` is the last seq the client
 * has already applied.
 */
export const createMockEventSource: EventSourceFactory = (_url, projectId, after) =>
  new MockEventSource(projectId, after, Date.now());
