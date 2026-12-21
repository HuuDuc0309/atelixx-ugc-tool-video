import type { DebugEventDto } from '@ugc/core';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AgentConsole } from './agent-console';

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
    createdAt: new Date(1_700_000_000_000 + seq * 1500).toISOString(),
    ...partial,
  };
}

describe('AgentConsole', () => {
  it('renders session, prompts, thinking, paired tools (incl. an error) and the usage footer', () => {
    const events = [
      ev({ kind: 'prompt', name: 'system', input: 'SYSTEM TEXT' }),
      ev({ kind: 'prompt', name: 'user', input: 'USER TEXT' }),
      ev({ kind: 'session', name: 'init', output: '{"model":"chang-chanh","cwd":"/workspace","tools":["Read"],"stub":true}' }),
      ev({ kind: 'thinking', output: 'pondering the template' }),
      ev({ kind: 'tool_call', name: 'Read', input: '{"file_path":"a.md"}', toolUseId: 'toolu_1' }),
      ev({ kind: 'tool_result', name: 'Read', output: 'file body here', toolUseId: 'toolu_1' }),
      ev({ kind: 'tool_call', name: 'mcp__app__generate_video', input: '{"prompt":"line one\\nline two"}', toolUseId: 'toolu_2' }),
      ev({ kind: 'tool_result', name: 'mcp__app__generate_video', output: '{"error":{"code":"TIMEOUT"}}', toolUseId: 'toolu_2', isError: true }),
      ev({ kind: 'assistant', output: 'Xong rồi.' }),
      ev({
        kind: 'usage',
        name: 'result',
        output: '{"numTurns":3,"durationMs":4200,"totalCostUsd":0.0123,"tokens":{"input":100,"output":50,"cacheRead":5,"cacheCreation":1}}',
      }),
    ];
    render(<AgentConsole events={events} status={null} running={false} />);

    expect(screen.getByText('chang-chanh')).toBeTruthy();
    expect(screen.getByText('System prompt')).toBeTruthy();
    expect(screen.getByText('User prompt')).toBeTruthy();
    expect(screen.getByText('pondering the template')).toBeTruthy();
    expect(screen.getByText('file body here')).toBeTruthy();
    // MCP tool name is shortened; its failed result is flagged.
    expect(screen.getByText('app · generate_video')).toBeTruthy();
    expect(screen.getByText('Lỗi')).toBeTruthy();
    expect(screen.getByText('Xong rồi.')).toBeTruthy();
    // Footer: turns, duration, cost.
    expect(screen.getByText('4.2s')).toBeTruthy();
    expect(screen.getByText('$0.0123')).toBeTruthy();
  });

  it('shows the waiting state before the agent starts', () => {
    render(<AgentConsole events={[]} status={null} running />);
    expect(screen.getByText('Đang khởi động agent…')).toBeTruthy();
  });
});
