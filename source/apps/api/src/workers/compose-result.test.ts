import { UnrecoverableError } from 'bullmq';
import { describe, expect, it, vi } from 'vitest';
import { enqueueVideoCompose, hasVideoComposeWorker, runComposeResultJob } from './compose-result.js';

const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
const ids = { generationId: '11111111-1111-4111-8111-111111111111', runId: '22222222-2222-4222-8222-222222222222' };

describe('runComposeResultJob (T-927)', () => {
  it('validates the payload and hands it to the compose service', async () => {
    const handleResult = vi.fn(async () => ({ handled: 'succeeded' as const }));
    const payload = { ...ids, status: 'succeeded', outputKey: 'projects/p/generations/g/composed.mp4', durationSec: 8 };
    await expect(runComposeResultJob(payload, { compose: { handleResult }, logger })).resolves.toEqual({ handled: 'succeeded' });
    expect(handleResult).toHaveBeenCalledWith(payload);
  });

  it('drops a malformed payload without retrying (UnrecoverableError, service untouched)', async () => {
    const handleResult = vi.fn();
    for (const bad of [null, {}, { ...ids, status: 'succeeded' }, { ...ids, status: 'failed' }, { ...ids, status: 'weird' }]) {
      await expect(runComposeResultJob(bad, { compose: { handleResult }, logger })).rejects.toBeInstanceOf(UnrecoverableError);
    }
    expect(handleResult).not.toHaveBeenCalled();
  });

  it('a transient failure is rethrown so BullMQ retries the result job', async () => {
    const handleResult = vi.fn(async () => {
      throw new Error('minio down');
    });
    const payload = { ...ids, status: 'failed', error: { code: 'COMPOSE_FAILED', message: 'x' } };
    await expect(runComposeResultJob(payload, { compose: { handleResult }, logger })).rejects.toThrow('minio down');
  });
});

describe('video.compose producer helpers', () => {
  it('enqueues with jobId = generationId and the contract options', async () => {
    const add = vi.fn(async () => undefined);
    const job = { ...ids, projectId: '33333333-3333-4333-8333-333333333333' } as never as Parameters<typeof enqueueVideoCompose>[1];
    await enqueueVideoCompose({ add } as never, job);
    expect(add).toHaveBeenCalledWith('video.compose', job, expect.objectContaining({ jobId: ids.generationId, attempts: 2 }));
  });

  it('hasVideoComposeWorker reflects the connected workers', async () => {
    expect(await hasVideoComposeWorker({ getWorkers: async () => [] } as never)).toBe(false);
    expect(await hasVideoComposeWorker({ getWorkers: async () => [{ id: '1' }] } as never)).toBe(true);
  });
});
