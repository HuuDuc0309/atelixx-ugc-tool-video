// Admin debug timeline emitter (T-911, contracts/09): turns the SDK message stream and the
// MCP tool handlers into `debug` events posted to the api (POST /internal/events, type
// 'debug'). Only called for a debug run (`ctx.project.debug === true`) — the api refuses the
// event for anything else, and customers never see this channel.
import { debugJson, type DebugEventPayload } from '@ugc/core';
import type { Logger } from '@ugc/shared/agent';
import type { InternalClient } from './internal-client.js';

export type DebugContext = {
  projectId: string;
  runId: string;
  /** false (or undefined) = normal run: every emit is a silent no-op. */
  debug: boolean;
};

export type DebugEmitter = {
  /** One timeline entry (`at` is stamped here). Never throws — a debug failure must not break the run. */
  emit(payload: Omit<DebugEventPayload, 'at'>): Promise<void>;
  /** Emit a tool_call + (later) its tool_result. */
  toolCall(name: string, input: unknown): Promise<void>;
  toolResult(name: string, output: unknown, error?: boolean): Promise<void>;
  /** A labelled run step (job created, poll status…). */
  step(name: string, output?: unknown): Promise<void>;
};

export function createDebugEmitter(
  client: InternalClient,
  ctx: DebugContext,
  logger: Logger,
): DebugEmitter {
  async function emit(payload: Omit<DebugEventPayload, 'at'>): Promise<void> {
    if (!ctx.debug) return;
    try {
      await client.emitEvent({
        projectId: ctx.projectId,
        runId: ctx.runId,
        type: 'debug',
        payload: { ...payload, at: new Date().toISOString() },
      });
    } catch (err) {
      logger.warn({ err, kind: payload.kind }, 'debug event emit failed (continuing)');
    }
  }

  return {
    emit,

    toolCall(name, input) {
      return emit({ kind: 'tool_call', name, input: debugJson(input), output: null });
    },

    toolResult(name, output, error = false) {
      return emit({
        kind: error ? 'error' : 'tool_result',
        name,
        input: null,
        output: debugJson(output),
      });
    },

    step(name, output) {
      return emit({ kind: 'step', name, input: null, output: debugJson(output) });
    },
  };
}
