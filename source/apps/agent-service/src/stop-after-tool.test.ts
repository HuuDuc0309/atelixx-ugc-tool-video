import { describe, expect, it, vi } from 'vitest';
import { createStopAfterToolHook } from './stop-after-tool.js';

const ctxArg = { signal: new AbortController().signal };
const post = (tool_name: string) =>
  ({ hook_event_name: 'PostToolUse', tool_name, tool_input: {}, tool_response: {}, tool_use_id: 't' }) as never;

describe('createStopAfterToolHook (T-920)', () => {
  it('stops the session after the watched tool once it reports the job accepted', async () => {
    const onStop = vi.fn();
    const hook = createStopAfterToolHook('mcp__app__generate_video', () => true, onStop);
    expect(await hook(post('mcp__app__generate_video'), 't', ctxArg)).toEqual({
      continue: false,
      stopReason: expect.stringContaining('accepted'),
    });
    expect(onStop).toHaveBeenCalledOnce();
  });

  it('lets the session go on when the tool was refused (INVALID_PARAMS can be fixed and retried)', async () => {
    const onStop = vi.fn();
    const hook = createStopAfterToolHook('mcp__app__generate_video', () => false, onStop);
    expect(await hook(post('mcp__app__generate_video'), 't', ctxArg)).toEqual({});
    expect(onStop).not.toHaveBeenCalled();
  });

  it('ignores every other tool and every other hook event', async () => {
    const onStop = vi.fn();
    const hook = createStopAfterToolHook('mcp__app__generate_video', () => true, onStop);
    expect(await hook(post('mcp__app__run_script'), 't', ctxArg)).toEqual({});
    expect(await hook(post('Read'), 't', ctxArg)).toEqual({});
    expect(await hook({ hook_event_name: 'PreToolUse', tool_name: 'mcp__app__generate_video' } as never, 't', ctxArg)).toEqual({});
    expect(onStop).not.toHaveBeenCalled();
  });
});
