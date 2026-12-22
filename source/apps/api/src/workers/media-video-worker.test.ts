// BullMQ wiring of one media worker (T-921). `bullmq` is mocked: no Redis needed, the constructor
// arguments and the processor's 429 handling are what is under test.
import { Readable } from 'node:stream';
import { describe, expect, it, vi } from 'vitest';
import { MEDIA_VIDEO_JOB_OPTIONS, mediaVideoQueueName } from '@ugc/core';
import { ProviderError } from '@ugc/providers';

const bull = vi.hoisted(() => {
  const state = {
    workers: [] as {
      name: string;
      processor: (job: unknown) => Promise<void>;
      opts: Record<string, unknown>;
      rateLimit: ReturnType<typeof vi.fn>;
    }[],
  };
  class RateLimitError extends Error {
    constructor() { super('bullmq:rateLimitExceeded'); this.name = 'RateLimitError'; }
  }
  class Worker {
    rateLimit = vi.fn(async () => undefined);
    on = vi.fn();
    constructor(public name: string, processor: (job: unknown) => Promise<void>, public opts: Record<string, unknown>) {
      state.workers.push({ name, processor, opts, rateLimit: this.rateLimit });
    }
    static RateLimitError() { return new RateLimitError(); }
  }
  class UnrecoverableError extends Error {}
  return { state, Worker, RateLimitError, UnrecoverableError };
});
vi.mock('bullmq', () => ({ Worker: bull.Worker, UnrecoverableError: bull.UnrecoverableError }));

import { createMediaVideoWorker, type Deps } from './media-video.js';

function deps(overrides: Record<string, unknown> = {}): Omit<Deps, 'attempts' | 'attemptsMade'> {
  const generation = {
    _id: '11111111-1111-4111-8111-111111111111', projectId: '22222222-2222-4222-8222-222222222222',
    runId: '33333333-3333-4333-8333-333333333333', templateSlug: 't', templateVersion: '1',
    provider: 'tein', model: 'magi-2', agentModel: null, masterPrompt: 'p', referenceImageIds: ['img-1'],
    params: { durationSec: 8, aspectRatio: '9:16' }, status: 'running', error: null, estimatedCost: 10,
    actualCost: null, output: null, providerJobId: null, stub: false, createdAt: new Date(),
    startedAt: new Date(), finishedAt: null,
  };
  return {
    repos: {
      projects: { get: vi.fn(async () => ({
        _id: generation.projectId, title: 'v', templateSlug: 't', templateVersion: '1', status: 'running',
        inputValues: {}, note: '', creditAccountId: 'default', activeRunId: generation.runId, debug: false,
        stub: false, createdAt: new Date(), updatedAt: new Date(), completedAt: null,
        referenceImages: [{ id: 'img-1', slot: 'product', mime: 'image/png', size: 3, key: 'k/img-1.png', createdAt: new Date() }],
      })) },
      generations: {
        claim: vi.fn(async () => ({ ...generation })),
        requeue: vi.fn(async () => true),
        markSucceeded: vi.fn(), markFailed: vi.fn(),
      },
      events: { insert: vi.fn() },
    },
    storage: { getObject: vi.fn(async () => Readable.from([Buffer.from('png')])), putObject: vi.fn() },
    getVideoProvider: vi.fn(() => ({
      id: 'tein', models: () => [], isConfigured: () => true,
      generate: vi.fn(async () => { throw new ProviderError('429', 'PROVIDER_ERROR', true, { rateLimit: { retryAfterMs: 20_000 } }); }),
    })),
    probe: vi.fn(), credit: { reserve: vi.fn(), finalize: vi.fn(), refund: vi.fn() },
    publisher: { publish: vi.fn() },
    logger: { error: vi.fn(), warn: vi.fn() },
    ...overrides,
  } as unknown as Omit<Deps, 'attempts' | 'attemptsMade'>;
}

describe('createMediaVideoWorker', () => {
  it('binds one worker to its own queue with its effective concurrency and per-minute limiter', () => {
    bull.state.workers.length = 0;
    const connection = { url: 'redis://x' } as never;
    createMediaVideoWorker(deps(), { connection, queueName: mediaVideoQueueName('tein', 'magi-2'), concurrency: 9, perMin: 59 });
    createMediaVideoWorker(deps(), {
      connection, queueName: mediaVideoQueueName('higgsfield', 'alibaba/wan-3.0/reference-to-video'), concurrency: 1, perMin: 10,
    });
    const [tein, wan] = bull.state.workers;
    expect(tein?.name).toBe('media.video.tein.magi-2');
    expect(tein?.opts).toMatchObject({ concurrency: 9, limiter: { max: 59, duration: 60_000 }, maxStalledCount: 0 });
    expect(wan?.name).toBe('media.video.higgsfield.alibaba.wan-3.0.reference-to-video');
    expect(wan?.opts).toMatchObject({ concurrency: 1, limiter: { max: 10, duration: 60_000 } });
  });

  it('on a pre-accept 429 pauses only its own queue for Retry-After and hands the job back (RateLimitError)', async () => {
    bull.state.workers.length = 0;
    createMediaVideoWorker(deps(), { connection: {} as never, queueName: 'media.video.tein.magi-2', concurrency: 2, perMin: 5 });
    const worker = bull.state.workers[0]!;
    const job = { data: { generationId: '11111111-1111-4111-8111-111111111111' }, attemptsMade: 0, opts: { ...MEDIA_VIDEO_JOB_OPTIONS } };
    await expect(worker.processor(job)).rejects.toBeInstanceOf(bull.RateLimitError);
    expect(worker.rateLimit).toHaveBeenCalledExactlyOnceWith(20_000);
  });

  it('other errors pass through untouched (no queue pause)', async () => {
    bull.state.workers.length = 0;
    const d = deps();
    (d.getVideoProvider as ReturnType<typeof vi.fn>).mockReturnValue({
      generate: vi.fn(async () => { throw new ProviderError('boom', 'PROVIDER_ERROR', false); }),
    });
    d.repos.generations.markFailed = vi.fn(async () => null) as never;
    createMediaVideoWorker(d, { connection: {} as never, queueName: 'media.video.tein.magi-2', concurrency: 1, perMin: 1 });
    const worker = bull.state.workers[0]!;
    const job = { data: { generationId: '11111111-1111-4111-8111-111111111111' }, attemptsMade: 0, opts: { ...MEDIA_VIDEO_JOB_OPTIONS } };
    await expect(worker.processor(job)).resolves.toBeUndefined();
    expect(worker.rateLimit).not.toHaveBeenCalled();
  });
});
