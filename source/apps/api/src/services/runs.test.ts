import { AppError, DEFAULT_ERROR_MESSAGES, type Project, type Run } from '@ugc/core';
import { describe, expect, it, vi } from 'vitest';
import { createRunFinalizer } from './runs.js';

function setup(runStatus: Run['status'] = 'running') {
  const run = { _id: 'r1', projectId: 'p1', status: runStatus, error: null } as unknown as Run;
  const project = { _id: 'p1', status: 'running' } as unknown as Project;
  const messages: { text: string }[] = [];
  const emitted: { type: string; payload: unknown }[] = [];
  const emit = vi.fn(async (input: { type: string; payload: unknown }) => {
    emitted.push({ type: input.type, payload: input.payload });
    return input as never;
  });
  const warn = vi.fn();
  const finalize = createRunFinalizer({
    repos: {
      runs: {
        // atomic like the Mongo conditional update: the first caller flips the status, the rest get null
        finish: async (id: string, r: { status: 'completed' | 'failed'; error?: Run['error'] }) => {
          if (id !== 'r1' || (run.status !== 'queued' && run.status !== 'running')) return null;
          run.status = r.status;
          run.error = r.status === 'failed' ? (r.error ?? null) : null;
          return run;
        },
        get: async (id: string) => (id === 'r1' ? run : null),
      },
      projects: {
        setStatus: async (_id: string, status: Project['status'], o: { expectedStatus?: string } = {}) => {
          if (o.expectedStatus && project.status !== o.expectedStatus) return false;
          project.status = status;
          return true;
        },
      },
      messages: { insert: async (m: { text: string }) => { messages.push(m); return m; } },
    } as never,
    emit: emit as never,
    logger: { warn },
  });
  return { finalize, run, project, messages, emitted, emit, warn };
}

describe('createRunFinalizer (T-920, shared by agent finish + media worker)', () => {
  it('completed: message, project, run.completed then run.locked', async () => {
    const t = setup();
    expect(await t.finalize({ runId: 'r1', status: 'completed', assistantMessage: 'Xong.' })).toEqual({ closed: true });
    expect(t.run.status).toBe('completed');
    expect(t.project.status).toBe('completed');
    expect(t.messages).toEqual([{ projectId: 'p1', role: 'assistant', text: 'Xong.', runId: 'r1' }]);
    expect(t.emitted.map((e) => e.type)).toEqual(['run.completed', 'run.locked']);
  });

  it('failed without an error object falls back to the standard INTERNAL message', async () => {
    const t = setup();
    await t.finalize({ runId: 'r1', status: 'failed' });
    expect(t.emitted[0]).toEqual({
      type: 'run.error',
      payload: { runId: 'r1', code: 'INTERNAL', message: DEFAULT_ERROR_MESSAGES.INTERNAL },
    });
    expect(t.messages).toHaveLength(0); // blank/absent message is not stored
  });

  it('three racing closers (agent finish, media worker, retry) close the run exactly once', async () => {
    const t = setup();
    const results = await Promise.all([
      t.finalize({ runId: 'r1', status: 'completed', assistantMessage: 'worker' }),
      t.finalize({ runId: 'r1', status: 'failed', error: { code: 'TIMEOUT', message: 'late' } }),
      t.finalize({ runId: 'r1', status: 'completed', assistantMessage: 'again' }),
    ]);
    expect(results.filter((r) => r.closed)).toHaveLength(1);
    expect(t.emitted.filter((e) => e.type === 'run.locked')).toHaveLength(1);
    expect(t.messages).toHaveLength(1);
  });

  it('an already closed run is a silent no-op (watchdog won): nothing written, nothing emitted', async () => {
    const t = setup('failed');
    expect(await t.finalize({ runId: 'r1', status: 'completed', assistantMessage: 'x' })).toEqual({ closed: false });
    expect(t.messages).toHaveLength(0);
    expect(t.emitted).toHaveLength(0);
    expect(t.project.status).toBe('running'); // never resurrected/overwritten by the loser
  });

  it('unknown run → NOT_FOUND', async () => {
    const t = setup();
    await expect(t.finalize({ runId: 'nope', status: 'completed' })).rejects.toBeInstanceOf(AppError);
  });

  it('a Redis hiccup on an event does not undo or fail the persisted close', async () => {
    const t = setup();
    t.emit.mockRejectedValueOnce(new Error('redis down'));
    await expect(t.finalize({ runId: 'r1', status: 'completed' })).resolves.toEqual({ closed: true });
    expect(t.warn).toHaveBeenCalledOnce();
    expect(t.emitted.map((e) => e.type)).toEqual(['run.locked']);
  });
});
