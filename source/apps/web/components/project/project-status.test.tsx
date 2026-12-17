// The post-submit views render from SSE state + the seeded input; no network.
import { cleanup, render, screen } from '@testing-library/react';
import type { GetProjectRes, RunEvent } from '@ugc/core';
import { STATUS_MESSAGES } from '@ugc/core';
import { afterEach, describe, expect, it } from 'vitest';
import { applyEvents, stateFromSnapshot, type ProjectEventsState } from '@/lib/project-events';
import { ProjectCompleted, ProjectFailed, ProjectRunning, SummaryBubble } from './project-status';
import { doneSnapshot, reloadMidRunInput, runEvent, runningSnapshot } from './test-snapshots';

afterEach(cleanup);

function stateOf(snapshot: GetProjectRes, events: RunEvent[] = []): ProjectEventsState {
  return applyEvents(stateFromSnapshot(snapshot), events);
}

describe('ProjectRunning', () => {
  it('shows the customer bubble from the snapshot input and a friendly status line', () => {
    // Snapshot already applied seq 1..2 (lastEventSeq) — new events start at 3.
    const state = stateOf(runningSnapshot, [
      runEvent(3, 'status', { step: 'agent', state: 'running', message: STATUS_MESSAGES.agent.running }),
    ]);
    render(<ProjectRunning state={state} input={reloadMidRunInput} />);

    expect(screen.getByText('Shop A')).toBeTruthy();
    expect(screen.getByText('Quay cận cảnh mặt hộp.')).toBeTruthy();
    expect(screen.getByAltText('Ảnh bạn đã gửi')).toBeTruthy();
    expect(screen.getByText(STATUS_MESSAGES.agent.running)).toBeTruthy();
    expect(screen.getByText(/Thường mất 2–5 phút/)).toBeTruthy();
  });

  it('updates the line from later status events (video step)', () => {
    const state = stateOf(runningSnapshot, [
      runEvent(3, 'status', { step: 'agent', state: 'running', message: STATUS_MESSAGES.agent.running }),
      runEvent(4, 'status', { step: 'video', state: 'running', message: STATUS_MESSAGES.video.running }),
    ]);
    render(<ProjectRunning state={state} input={reloadMidRunInput} />);
    expect(screen.getByText(STATUS_MESSAGES.video.running)).toBeTruthy();
  });

  it('shows the fallback line before any status event arrives', () => {
    // Snapshot is running but carries no status line (e.g. reload right after submit).
    const state = stateOf(runningSnapshot);
    render(<ProjectRunning state={state} input={reloadMidRunInput} />);
    expect(screen.getByText('Đang đọc thông tin của bạn…')).toBeTruthy();
  });

  it('never leaks technical payloads', () => {
    const state = stateOf(runningSnapshot, [
      runEvent(3, 'status', { step: 'prompt', state: 'running', message: STATUS_MESSAGES.prompt.running }),
    ]);
    const { container } = render(<ProjectRunning state={state} input={reloadMidRunInput} />);
    expect(container.textContent).not.toMatch(/r1|p-running|step|prompt|agent/i);
  });
});

describe('ProjectCompleted', () => {
  it('shows the agent reply, the player and "Làm video mới" + "Tải về"', () => {
    const state = stateOf(doneSnapshot);
    render(
      <ProjectCompleted
        videoUrl="/video/p-done.mp4"
        agentMessage={state.assistantMessages.at(-1) ?? null}
        onNewProject={() => {}}
      />,
    );
    expect(screen.getByText('Video của bạn đã sẵn sàng.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Làm video mới' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Tải về' })).toBeTruthy();
    expect(screen.getByText(/Đã tạo xong/)).toBeTruthy();
    // No form / chat input on the locked screen.
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Gửi' })).toBeNull();
  });
});

describe('ProjectFailed', () => {
  it('shows the friendly error and the "Làm video mới" action', () => {
    render(
      <ProjectFailed message="Tạo video không thành công, vui lòng thử lại sau." onNewProject={() => {}} />,
    );
    expect(screen.getByText('Chưa tạo được video')).toBeTruthy();
    expect(screen.getByText('Tạo video không thành công, vui lòng thử lại sau.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Làm video mới' })).toBeTruthy();
  });
});

describe('SummaryBubble', () => {
  it('renders nothing when there is nothing to echo', () => {
    const { container } = render(<SummaryBubble input={{ inputValues: {}, note: '', images: [] }} />);
    expect(container.innerHTML).toBe('');
  });
});
