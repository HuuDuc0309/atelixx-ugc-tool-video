'use client';

// React hook over the project SSE stream (contracts/08). The reducer lives in
// project-events.ts (pure, unit-tested); this file only wires it to EventSource + React.
//
//   const { state, streamStatus, reload } = useProjectEvents(projectId);
//   state.phase   → 'idle' | 'running' | 'video' | 'error'
//   state.locked  → input is closed (submitted)
import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { api } from './api';
import {
  initialProjectEventsState,
  projectEventsReducer,
  stateFromSnapshot,
  type ProjectEventsState,
} from './project-events';
import { createProjectEventsStream, type StreamStatus } from './project-events-stream';

export type UseProjectEventsResult = {
  state: ProjectEventsState;
  streamStatus: StreamStatus;
  /** True until the first snapshot (`GET /api/projects/:id`) resolves. */
  loading: boolean;
  /** Snapshot error (Vietnamese message); the stream keeps trying meanwhile. */
  loadError: string | null;
  /** Re-fetch the snapshot and re-open the stream (e.g. a "Thử lại" button). */
  reload(): void;
  /** Call right after `api.submitProject` resolves so the screen shows "running" instantly. */
  markSubmitted(runId: string): void;
};

/**
 * @param projectId project to follow
 * @param initialSnapshot snapshot the page already fetched (skips a duplicate request)
 */
export function useProjectEvents(
  projectId: string,
  initialSnapshot?: Parameters<typeof stateFromSnapshot>[0],
): UseProjectEventsResult {
  const [state, dispatch] = useReducer(
    projectEventsReducer,
    initialSnapshot ? stateFromSnapshot(initialSnapshot) : initialProjectEventsState,
  );
  const [streamStatus, setStreamStatus] = useState<StreamStatus>('connecting');
  const [loading, setLoading] = useState(!initialSnapshot);
  const [loadError, setLoadError] = useState<string | null>(null);

  const streamRef = useRef<ReturnType<typeof createProjectEventsStream> | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const snapshot = await api.getProject(projectId);
      dispatch({ type: 'snapshot', snapshot });
    } catch (err) {
      setLoadError(
        err instanceof Error && err.message ? err.message : 'Không tải được dự án này.',
      );
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    if (!initialSnapshot) void load();
  }, [initialSnapshot, load]);

  useEffect(() => {
    const stream = createProjectEventsStream({
      projectId,
      after: stateRef.current.lastSeq,
      onEvent: (event) => dispatch({ type: 'event', event }),
      onStatus: setStreamStatus,
    });
    streamRef.current = stream;
    return () => {
      stream.close();
      streamRef.current = null;
    };
    // Re-subscribing on every projectId change; the stream resumes from `after=lastSeq`.
  }, [projectId]);

  // Reload when the tab becomes visible again after being hidden for a while: EventSource
  // connections can be dropped silently by the browser.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible' && streamRef.current?.status() !== 'open') {
        streamRef.current?.reconnect();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);

  const reload = useCallback(() => {
    void load();
    streamRef.current?.reconnect();
  }, [load]);

  const markSubmitted = useCallback((runId: string) => {
    dispatch({ type: 'submitted', runId });
  }, []);

  return { state, streamStatus, loading, loadError, reload, markSubmitted };
}
