// End the agent session right after one MCP tool returned (T-920). `generate_video` only hands the
// job to the api's media worker; everything after it (the video, credit, closing the run) is the
// worker's job, so the model must not run another turn (it would only burn tokens/queue time).
//
// Mechanism: a SDK `PostToolUse` hook answering `{ continue: false, stopReason }`. Verified against
// the real CLI with a fake Anthropic server in `sdk.stop.test.ts` (no second model request is made).
import type { HookCallback } from '@anthropic-ai/claude-agent-sdk';

/**
 * `PostToolUse` hook for `toolName`: when `isAccepted()` (the tool really accepted the job, e.g. the
 * first `INVALID_PARAMS` attempt does not count) it calls `onStop` and asks the CLI to stop.
 */
export function createStopAfterToolHook(
  toolName: string,
  isAccepted: () => boolean,
  onStop?: () => void,
): HookCallback {
  return async (input) => {
    if (input.hook_event_name !== 'PostToolUse' || input.tool_name !== toolName) return {};
    if (!isAccepted()) return {};
    onStop?.();
    return { continue: false, stopReason: 'video job accepted; the media worker finishes the run' };
  };
}
