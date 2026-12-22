// End the agent session right after one MCP tool returned (T-920). `generate_video` only hands the
// job to the api's media worker; everything after it (the video, credit, closing the run) is the
// worker's job, so the model must not run another turn (it would only burn tokens/queue time).
//
// T-927: a template with a voice-over needs TWO tools (`generate_voice`, `generate_video`), in any
// order. The hook therefore watches several tool names and `isAccepted()` says when the whole job is
// handed over (video accepted AND the voice is settled): the stop fires after whichever tool completes
// the pair.
//
// Mechanism: a SDK `PostToolUse` hook answering `{ continue: false, stopReason }`. Verified against
// the real CLI with a fake Anthropic server in `sdk.stop.test.ts` (no second model request is made).
import type { HookCallback } from '@anthropic-ai/claude-agent-sdk';

/**
 * `PostToolUse` hook for `toolName` (one name or several): when `isAccepted()` (the work is really
 * handed over, e.g. the first `INVALID_PARAMS` attempt does not count) it calls `onStop` and asks the
 * CLI to stop.
 */
export function createStopAfterToolHook(
  toolName: string | readonly string[],
  isAccepted: () => boolean,
  onStop?: () => void,
): HookCallback {
  const watched = new Set(typeof toolName === 'string' ? [toolName] : toolName);
  return async (input) => {
    if (input.hook_event_name !== 'PostToolUse' || !watched.has(input.tool_name)) return {};
    if (!isAccepted()) return {};
    onStop?.();
    return { continue: false, stopReason: 'video job accepted; the media worker finishes the run' };
  };
}
