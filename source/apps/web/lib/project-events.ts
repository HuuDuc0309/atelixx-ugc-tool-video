// Pure state derivation for a project's run events (contracts/08-events-sse.md).
// No React, no EventSource — unit-tested in project-events.test.ts.
import {
  DEFAULT_ERROR_MESSAGES,
  RunEventSchema,
  type ErrorCode,
  type GetProjectRes,
  type RunEvent,
  type StatusStep,
} from '@ugc/core';

/**
 * What the customer screen should show:
 * - `idle`    draft, nothing submitted yet (show the form)
 * - `running` submitted, waiting for the video (show StatusView running)
 * - `video`   video is ready
 * - `error`   run failed
 * `locked` is separate (a project with a video is also locked).
 */
export type ProjectPhase = 'idle' | 'running' | 'video' | 'error';

export type ProjectVideo = { generationId: string; videoUrl: string; durationSec: number | null };

export type ProjectEventsState = {
  /** Events received on the stream (deduped, ascending seq). Snapshot history is not included. */
  events: RunEvent[];
  /** Highest seq applied (snapshot `lastEventSeq` or last event). Used for `?after=`. */
  lastSeq: number;
  phase: ProjectPhase;
  /** Project is no longer editable (submitted). */
  locked: boolean;
  runId: string | null;
  /** Latest `status` step/message (Vietnamese, safe to show). Null before the first status. */
  step: StatusStep | null;
  statusMessage: string | null;
  video: ProjectVideo | null;
  /** Error to show the customer (`message` is Vietnamese). */
  error: { code: ErrorCode; message: string } | null;
  /** Assistant replies (from snapshot messages + `assistant.message` events). */
  assistantMessages: string[];
};

export const initialProjectEventsState: ProjectEventsState = {
  events: [],
  lastSeq: 0,
  phase: 'idle',
  locked: false,
  runId: null,
  step: null,
  statusMessage: null,
  video: null,
  error: null,
  assistantMessages: [],
};

/** True when nothing more is expected on the stream (video or error, and locked). */
export function isTerminal(state: ProjectEventsState): boolean {
  return state.locked && (state.phase === 'video' || state.phase === 'error');
}

/** Build the starting state from `GET /api/projects/:id` (page load / reload mid-run). */
export function stateFromSnapshot(snapshot: GetProjectRes): ProjectEventsState {
  const { project, run, result, messages, lastEventSeq } = snapshot;
  const video: ProjectVideo | null =
    result && result.status === 'succeeded' && result.videoUrl
      ? { generationId: result.generationId, videoUrl: result.videoUrl, durationSec: result.durationSec }
      : null;

  let phase: ProjectPhase;
  switch (project.status) {
    case 'draft':
      phase = 'idle';
      break;
    case 'running':
      phase = video ? 'video' : 'running';
      break;
    case 'completed':
      phase = video ? 'video' : 'error';
      break;
    case 'failed':
      phase = video ? 'video' : 'error';
      break;
  }

  const error =
    phase === 'error'
      ? (run?.error ?? result?.error ?? { code: 'INTERNAL' as const, message: DEFAULT_ERROR_MESSAGES.INTERNAL })
      : null;

  return {
    ...initialProjectEventsState,
    lastSeq: lastEventSeq,
    phase,
    locked: project.status !== 'draft',
    runId: run?.id ?? null,
    video,
    error,
    assistantMessages: messages.filter((m) => m.role === 'assistant').map((m) => m.text),
  };
}

/** Apply one event. Events with `seq <= lastSeq` are duplicates (replay overlap) and ignored. */
export function applyEvent(state: ProjectEventsState, event: RunEvent): ProjectEventsState {
  if (event.seq <= state.lastSeq) return state;
  const next: ProjectEventsState = {
    ...state,
    events: [...state.events, event],
    lastSeq: event.seq,
  };

  switch (event.type) {
    case 'run.started':
      return {
        ...next,
        phase: 'running',
        locked: true,
        runId: event.payload.runId,
        step: null,
        statusMessage: null,
        video: null,
        error: null,
      };
    case 'status':
      return {
        ...next,
        phase: state.phase === 'idle' ? 'running' : state.phase,
        step: event.payload.step,
        statusMessage: event.payload.message,
      };
    case 'assistant.message':
      return { ...next, assistantMessages: [...state.assistantMessages, event.payload.text] };
    case 'artifact.created':
      return {
        ...next,
        phase: 'video',
        video: {
          generationId: event.payload.generationId,
          videoUrl: event.payload.videoUrl,
          durationSec: event.payload.durationSec,
        },
        error: null,
      };
    case 'run.completed':
      // A completed run without a video should not happen; surface it as an error.
      return state.video
        ? { ...next, phase: 'video' }
        : {
            ...next,
            phase: 'error',
            error: { code: 'INTERNAL', message: DEFAULT_ERROR_MESSAGES.INTERNAL },
          };
    case 'run.error':
      // Keep an already delivered video visible; otherwise show the error.
      return state.video
        ? next
        : {
            ...next,
            phase: 'error',
            error: {
              code: event.payload.code,
              message: event.payload.message || DEFAULT_ERROR_MESSAGES[event.payload.code],
            },
          };
    case 'run.locked':
      return { ...next, locked: true };
  }
}

/** Apply events in seq order (input may be unsorted / contain duplicates). */
export function applyEvents(state: ProjectEventsState, events: readonly RunEvent[]): ProjectEventsState {
  return [...events].sort((a, b) => a.seq - b.seq).reduce(applyEvent, state);
}

/** Parse an SSE `data:` string into a RunEvent, or null if invalid. */
export function parseEventData(data: string): RunEvent | null {
  try {
    const parsed = RunEventSchema.safeParse(JSON.parse(data));
    return parsed.success ? (parsed.data as RunEvent) : null;
  } catch {
    return null;
  }
}

// ----- reducer used by the hook -----

export type ProjectEventsAction =
  | { type: 'reset'; state: ProjectEventsState }
  /**
   * `GET /api/projects/:id` result (page load, or reloaded later). Events already received on
   * the stream with a higher seq are re-applied on top of the snapshot so nothing is lost.
   */
  | { type: 'snapshot'; snapshot: GetProjectRes }
  | { type: 'event'; event: RunEvent }
  /** Optimistic: submit returned 202 → show running before `run.started` arrives. */
  | { type: 'submitted'; runId: string };

export function projectEventsReducer(
  state: ProjectEventsState,
  action: ProjectEventsAction,
): ProjectEventsState {
  switch (action.type) {
    case 'reset':
      return action.state;
    case 'snapshot': {
      const base = stateFromSnapshot(action.snapshot);
      return applyEvents(base, state.events.filter((e) => e.seq > base.lastSeq));
    }
    case 'event':
      return applyEvent(state, action.event);
    case 'submitted':
      if (state.phase !== 'idle') return state;
      return { ...state, phase: 'running', locked: true, runId: action.runId, error: null };
  }
}
