import type { DebugEventDto } from '@ugc/core';
import { describe, expect, it } from 'vitest';
import { applyFilters, DEFAULT_FILTERS, groupEvents, hasRunFinished, transcriptText } from './group-events';

let seq = 0;
function ev(partial: Partial<DebugEventDto> & Pick<DebugEventDto, 'kind'>): DebugEventDto {
  seq += 1;
  return {
    id: `e${seq}`,
    projectId: 'p',
    runId: 'r',
    seq,
    name: null,
    input: null,
    output: null,
    toolUseId: null,
    isError: false,
    createdAt: new Date(1_700_000_000_000 + seq * 1000).toISOString(),
    ...partial,
  };
}

describe('groupEvents', () => {
  it('pairs tool_call + tool_result by toolUseId even when results arrive out of order', () => {
    const model = groupEvents([
      ev({ kind: 'tool_call', name: 'Read', input: '{"file_path":"a"}', toolUseId: 'A' }),
      ev({ kind: 'tool_call', name: 'Read', input: '{"file_path":"b"}', toolUseId: 'B' }),
      ev({ kind: 'tool_result', name: 'Read', output: 'body B', toolUseId: 'B' }),
      ev({ kind: 'tool_result', name: 'Read', output: 'boom', toolUseId: 'A', isError: true }),
    ]);
    expect(model.blocks).toHaveLength(2);
    const [a, b] = model.blocks;
    expect(a).toMatchObject({ type: 'tool', toolUseId: 'A', result: { output: 'boom', isError: true } });
    expect(b).toMatchObject({ type: 'tool', toolUseId: 'B', result: { output: 'body B', isError: false } });
  });

  it('leaves a tool without result pending, and pairs legacy rows (no id) by name FIFO', () => {
    const pending = groupEvents([ev({ kind: 'tool_call', name: 'Grep', input: '{}', toolUseId: 'X' })]);
    expect(pending.blocks[0]).toMatchObject({ type: 'tool', result: null });

    const legacy = groupEvents([
      ev({ kind: 'tool_call', name: 'mcp__app__generate_video', input: '{"prompt":"p"}' }),
      ev({ kind: 'tool_result', name: 'mcp__app__generate_video', output: '{"ok":true}' }),
    ]);
    expect(legacy.blocks).toHaveLength(1);
    expect(legacy.blocks[0]).toMatchObject({ type: 'tool', result: { output: '{"ok":true}' } });
  });

  it('keeps an orphan tool_result visible', () => {
    const model = groupEvents([ev({ kind: 'tool_result', name: 'Read', output: 'x', toolUseId: 'Z' })]);
    expect(model.blocks[0]).toMatchObject({ type: 'tool', input: null, result: { output: 'x' } });
  });

  it('merges consecutive assistant texts, drops file events, hides query/result steps', () => {
    const model = groupEvents([
      ev({ kind: 'step', name: 'query', output: '{}' }),
      ev({ kind: 'assistant', output: 'one' }),
      ev({ kind: 'file', name: 'x' }),
      ev({ kind: 'assistant', output: 'two' }),
      ev({ kind: 'thinking', output: 'hmm' }),
      ev({ kind: 'assistant', output: 'three' }),
    ]);
    expect(model.blocks.map((b) => b.type)).toEqual(['assistant', 'thinking', 'assistant']);
    expect(model.blocks[0]).toMatchObject({ text: 'one\n\ntwo' });
  });

  it('feeds header/footer from session, usage and run_finished (not the stream)', () => {
    const model = groupEvents([
      ev({ kind: 'prompt', name: 'system', input: 'SYS' }),
      ev({ kind: 'prompt', name: 'user', input: 'USR' }),
      ev({ kind: 'prompt', input: 'legacy user' }),
      ev({ kind: 'session', name: 'init', output: '{"model":"m","tools":["Read"],"stub":true}' }),
      ev({ kind: 'usage', name: 'result', output: '{"numTurns":4,"totalCostUsd":0.5,"tokens":{"input":9,"output":3}}' }),
      ev({ kind: 'step', name: 'run_finished', output: '{"status":"completed"}' }),
    ]);
    expect(model.session).toMatchObject({ model: 'm', stub: true, tools: ['Read'] });
    expect(model.usage).toMatchObject({ numTurns: 4, totalCostUsd: 0.5, tokens: { input: 9, output: 3 } });
    expect(model.finished?.status).toBe('completed');
    expect(model.blocks.filter((b) => b.type === 'prompt').map((b) => (b as { role: string }).role)).toEqual([
      'system',
      'user',
      'user',
    ]);
    expect(model.blocks.some((b) => b.type === 'step' && b.name === 'run_finished')).toBe(true);
  });

  it('flags a budget-truncated log', () => {
    const model = groupEvents([ev({ kind: 'step', name: 'debug_truncated', output: '{}' })]);
    expect(model.truncated).toBe(true);
  });

  it('filters thinking / steps and prints a transcript', () => {
    const events = [
      ev({ kind: 'thinking', output: 'secret thoughts' }),
      ev({ kind: 'step', name: 'media_job_status', output: '{"status":"running"}' }),
      ev({ kind: 'assistant', output: 'hello' }),
    ];
    const blocks = groupEvents(events).blocks;
    expect(applyFilters(blocks, { ...DEFAULT_FILTERS, thinking: false, steps: false }).map((b) => b.type)).toEqual([
      'assistant',
    ]);
    const text = transcriptText(events, { ...DEFAULT_FILTERS, thinking: false });
    expect(text).toContain('ASSISTANT');
    expect(text).not.toContain('secret thoughts');
  });
});

describe('hasRunFinished (T-920)', () => {
  it('is false after the agent handed off (agent_finished = still waiting for the video) and true on run_finished', () => {
    const handedOff = [
      ev({ kind: 'step', name: 'media_job_created' }),
      ev({ kind: 'usage', name: 'result' }),
      ev({ kind: 'step', name: 'agent_finished', output: '{"status":"handoff"}' }),
    ];
    expect(hasRunFinished(handedOff)).toBe(false);
    expect(hasRunFinished([...handedOff, ev({ kind: 'step', name: 'media_job_status' })])).toBe(false);
    expect(hasRunFinished([...handedOff, ev({ kind: 'step', name: 'run_finished', output: '{"status":"completed"}' })])).toBe(true);
  });

  it('ignores a non-step event that happens to be named run_finished', () => {
    expect(hasRunFinished([ev({ kind: 'error', name: 'run_finished' })])).toBe(false);
  });

  it('still feeds the footer from the worker run_finished, whichever order the agent events land in', () => {
    const model = groupEvents([
      ev({ kind: 'step', name: 'run_finished', output: '{"status":"completed","source":"media_worker"}' }),
      ev({ kind: 'step', name: 'agent_finished', output: '{"status":"handoff"}' }),
    ]);
    expect(model.finished?.status).toBe('completed');
  });
});
