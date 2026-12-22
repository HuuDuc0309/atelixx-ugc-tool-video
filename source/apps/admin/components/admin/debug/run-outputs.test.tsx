// Voice-over outputs of the debug console (T-925): panels, warnings, USD table, original video button.
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { DebugEventDto, DebugRunStatusDto } from '@ugc/core';
import { createMockApi } from '@/lib/mock/mock-api';
import { AgentConsole } from './agent-console';
import { describeFit, describeStepError, fmtUsdAmount } from './run-outputs';

describe('run-outputs helpers', () => {
  it('formats USD with 2–6 decimals and describes the fit result', () => {
    expect(fmtUsdAmount(0.0165)).toBe('$0.0165');
    expect(fmtUsdAmount(1.5)).toBe('$1.50');
    expect(fmtUsdAmount(0)).toBe('$0.00');
    expect(describeFit({ removedSec: 1.2, gaps: 5, tempoApplied: 1.04 })).toBe(
      'Đã cắt 1.2s ở 5 khoảng lặng · tăng tốc ×1.04',
    );
    expect(describeStepError({ error: { code: 'X', message: 'boom' } })).toBe('X: boom');
  });
});

async function statusAndEvents(note: string): Promise<{ status: DebugRunStatusDto; events: DebugEventDto[] }> {
  const api = createMockApi();
  const { runId } = await api.admin.createDebugRun({ templateSlug: 'mo-hop', inputValues: {}, note, stub: true });
  return { status: await api.admin.getDebugRun(runId), events: (await api.admin.listDebugEvents(runId)).events };
}

describe('AgentConsole with a voice-over run', () => {
  afterEach(cleanup);

  it('shows VO lines, compose result, cost table and the original video toggle', async () => {
    const { status, events } = await statusAndEvents('');
    render(<AgentConsole events={events} status={status} running={false} />);
    expect(screen.getByText('Giọng đọc (VO)')).toBeTruthy();
    expect(screen.getAllByText(/Mình mở hộp sữa Grow này cho bé nhé/).length).toBeGreaterThan(0);
    expect(screen.getByText('Đã ghép')).toBeTruthy();
    expect(screen.getByText('Video cuối (đã ghép VO)')).toBeTruthy();
    expect(screen.getByText('Chi phí (USD)')).toBeTruthy();
    expect(screen.getByText('$0.42464')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.click(screen.getByText('Xem video gốc (không VO)'));
    expect(screen.getByText('Video gốc (không VO)')).toBeTruthy();
  });

  it('shows the admin-only warning when the voice failed', async () => {
    const { status, events } = await statusAndEvents('loi-voice');
    render(<AgentConsole events={events} status={status} running={false} />);
    expect(screen.getByText(/Giọng đọc lỗi — khách nhận video gốc/)).toBeTruthy();
    expect(screen.queryByText('Xem video gốc (không VO)')).toBeNull();
  });
});
