// Admin debug timeline emitter (T-911, T-913, contracts/09): turns the SDK message stream and the
// MCP tool handlers into `debug` events posted to the api (POST /internal/events, type
// 'debug'). Only called for a debug run (`ctx.project.debug === true`) — the api refuses the
// event for anything else, and customers never see this channel.
//
// T-913: events are posted strictly in call order (one in flight at a time) so the timeline
// seq matches what the agent did, and every run has a size budget (events + characters).
import {
  DEBUG_FIELD_MAX_CHARS,
  DEBUG_RUN_MAX_CHARS,
  DEBUG_RUN_MAX_EVENTS,
  debugJson,
  truncateDebugText,
  type DebugEventPayload,
  type DebugEventPayloadInput,
} from '@ugc/core';
import type { Logger } from '@ugc/shared/agent';
import type { InternalClient } from './internal-client.js';
import type { AgentDebugObserver } from './sdk.js';

export type DebugContext = {
  projectId: string;
  runId: string;
  /** false (or undefined) = normal run: every emit is a silent no-op. */
  debug: boolean;
};

/** Caps of one debug run (defaults come from `@ugc/core`; tests lower them). */
export type DebugLimits = {
  /** Max characters per input/output field. */
  fieldMaxChars: number;
  /** Max total characters (input + output) across the run. */
  runMaxChars: number;
  /** Max events across the run. */
  runMaxEvents: number;
};

export const DEFAULT_DEBUG_LIMITS: DebugLimits = {
  fieldMaxChars: DEBUG_FIELD_MAX_CHARS,
  runMaxChars: DEBUG_RUN_MAX_CHARS,
  runMaxEvents: DEBUG_RUN_MAX_EVENTS,
};

/** Events that must always get through once the run budget is spent (fields cut small). */
const ALWAYS_KEEP_KINDS = new Set(['usage', 'error', 'session']);
const ALWAYS_KEEP_STEPS = new Set(['run_started', 'run_finished', 'debug_truncated']);
/** Field cap for an always-kept event after the budget is spent. */
const OVER_BUDGET_FIELD_CHARS = 2_000;
/** How many always-kept events may follow the event cap (marker, usage, run_finished…). */
const EXTRA_KEPT_EVENTS = 50;
/** Budget left below this can't hold a useful field: treat the run as over budget. */
const MIN_USEFUL_CHARS = 200;

export type DebugEmitter = {
  /** One timeline entry (`at` is stamped here). Never throws — a debug failure must not break the run. */
  emit(payload: Omit<DebugEventPayloadInput, 'at'>): Promise<void>;
  /** A tool_call; `toolUseId` pairs it with its tool_result. */
  toolCall(name: string, input: unknown, toolUseId?: string | null): Promise<void>;
  /** A tool_result (`error: true` → rendered red). */
  toolResult(
    name: string,
    output: unknown,
    opts?: { error?: boolean; toolUseId?: string | null },
  ): Promise<void>;
  /** A labelled run step (job created, poll status…). */
  step(name: string, output?: unknown): Promise<void>;
  /** Resolves when every event emitted so far has been posted (or failed). */
  flush(): Promise<void>;
};

export function createDebugEmitter(
  client: InternalClient,
  ctx: DebugContext,
  logger: Logger,
  limits: Partial<DebugLimits> = {},
): DebugEmitter {
  const cap: DebugLimits = { ...DEFAULT_DEBUG_LIMITS, ...limits };
  let usedChars = 0;
  let sentEvents = 0;
  let truncationAnnounced = false;
  /** Tail of the posting queue: each event waits for the one before it. */
  let tail: Promise<void> = Promise.resolve();

  async function post(payload: DebugEventPayload): Promise<void> {
    try {
      await client.emitEvent({
        projectId: ctx.projectId,
        runId: ctx.runId,
        type: 'debug',
        payload,
      });
    } catch (err) {
      logger.warn({ err, kind: payload.kind }, 'debug event emit failed (continuing)');
    }
  }

  /** Apply the field cap + the run budget. Returns null when the event must be dropped. */
  function fit(payload: DebugEventPayloadInput): DebugEventPayload | null {
    const keep =
      ALWAYS_KEEP_KINDS.has(payload.kind) ||
      (payload.kind === 'step' && payload.name != null && ALWAYS_KEEP_STEPS.has(payload.name));
    const remainingChars = cap.runMaxChars - usedChars;
    const overBudget = remainingChars < MIN_USEFUL_CHARS || sentEvents >= cap.runMaxEvents;

    if (overBudget && !keep) return null;
    // Even the always-kept events stop a little past the cap (a runaway loop of errors).
    if (sentEvents >= cap.runMaxEvents + EXTRA_KEPT_EVENTS) return null;

    let fieldMax = cap.fieldMaxChars;
    if (overBudget) fieldMax = Math.min(fieldMax, OVER_BUDGET_FIELD_CHARS);
    else fieldMax = Math.min(fieldMax, remainingChars);

    const input = payload.input == null ? null : truncateDebugText(payload.input, fieldMax);
    // The output may use whatever the input left of the budget (but never above the field cap).
    const outputMax = overBudget
      ? fieldMax
      : Math.max(MIN_USEFUL_CHARS, Math.min(cap.fieldMaxChars, remainingChars - (input?.length ?? 0)));
    const output = payload.output == null ? null : truncateDebugText(payload.output, outputMax);
    usedChars += (input?.length ?? 0) + (output?.length ?? 0);
    sentEvents += 1;
    return {
      kind: payload.kind,
      name: payload.name ?? null,
      input,
      output,
      toolUseId: payload.toolUseId ?? null,
      isError: payload.isError === true,
      at: payload.at,
    };
  }

  function emit(payload: Omit<DebugEventPayloadInput, 'at'>): Promise<void> {
    if (!ctx.debug) return Promise.resolve();
    // Stamp now (call order = real order), post later (one at a time).
    const stamped: DebugEventPayloadInput = { ...payload, at: new Date().toISOString() };
    const job = tail.then(async () => {
      const fitted = fit(stamped);
      if (fitted) {
        await post(fitted);
        return;
      }
      if (!truncationAnnounced) {
        truncationAnnounced = true;
        // One marker so the admin knows the log stopped on purpose (always sent: small).
        usedChars += 200;
        await post({
          kind: 'step',
          name: 'debug_truncated',
          input: null,
          toolUseId: null,
          isError: false,
          output: JSON.stringify({
            reason: 'run_budget',
            maxChars: cap.runMaxChars,
            maxEvents: cap.runMaxEvents,
            note: 'Later events of this run are not recorded.',
          }),
          at: stamped.at,
        });
      }
    });
    tail = job;
    return job;
  }

  return {
    emit,

    toolCall(name, input, toolUseId = null) {
      return emit({
        kind: 'tool_call',
        name,
        input: debugJson(input, cap.fieldMaxChars),
        output: null,
        toolUseId,
      });
    },

    toolResult(name, output, opts = {}) {
      return emit({
        kind: 'tool_result',
        name,
        input: null,
        output: debugJson(output, cap.fieldMaxChars),
        toolUseId: opts.toolUseId ?? null,
        isError: opts.error === true,
      });
    },

    step(name, output) {
      return emit({ kind: 'step', name, input: null, output: debugJson(output, cap.fieldMaxChars) });
    },

    flush: () => tail,
  };
}

/**
 * Adapter: the SDK wrapper's observer → debug events (T-913). Called by the worker for a debug
 * run only. Each call is fire-and-forget; the emitter keeps them in call order.
 */
export function createDebugObserver(emitter: DebugEmitter): AgentDebugObserver {
  const json = (value: unknown): string | null => debugJson(value);
  return {
    prompt: (input, role = 'user') =>
      void emitter.emit({ kind: 'prompt', name: role, input, output: null }),
    session: (info) => void emitter.emit({ kind: 'session', name: 'init', output: json(info) }),
    assistant: (text) => void emitter.emit({ kind: 'assistant', output: text }),
    thinking: (text) => void emitter.emit({ kind: 'thinking', output: text }),
    toolCall: (name, input, toolUseId) => void emitter.toolCall(name, input, toolUseId ?? null),
    toolResult: (name, output, meta) => void emitter.toolResult(name, output, meta),
    file: (path, summary) => void emitter.emit({ kind: 'file', name: path, output: json(summary) }),
    step: (name, output) => void emitter.step(name, output),
    error: (name, output) => void emitter.emit({ kind: 'error', name, output: json(output) }),
    usage: (info) => void emitter.emit({ kind: 'usage', name: 'result', output: json(info) }),
  };
}
