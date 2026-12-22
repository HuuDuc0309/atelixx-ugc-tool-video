import { describe, expect, it, vi } from 'vitest';
import { VIDEO_TOTAL_CONCURRENCY_WARN, QUEUE_MEDIA_VIDEO, mediaVideoQueueName, type VideoPricing } from '@ugc/core';
import { listVideoModels } from '@ugc/providers';
import {
  createMediaVideoQueues,
  describePlan,
  effectiveLimitsFor,
  mediaWorkerSpecs,
  planVideoQueues,
  withEffectiveLimits,
  type VideoLimitsConfig,
} from './video-queues.js';

const PRICING = {
  'gemini:gemini-omni-1.1-flash': { perSec: 100 },
  'higgsfield:alibaba/wan-3.0/reference-to-video': { perSec: 80 },
  'higgsfield:alibaba/happy-wan/reference-to-video': { perSec: 200 },
  'tein:magi-2': { perSec: 89 },
} as VideoPricing;

function config(overrides: Partial<VideoLimitsConfig> = {}): VideoLimitsConfig {
  return {
    VIDEO_PRICING: PRICING,
    VIDEO_LIMITS: {},
    RATE_VIDEO_CONCURRENCY: 1,
    RATE_VIDEO_PER_MIN: 10,
    ...overrides,
  };
}

const bullmq = vi.hoisted(() => ({ created: [] as { name: string; opts: unknown }[] }));
vi.mock('bullmq', () => ({
  Queue: class {
    constructor(public name: string, public opts: unknown) { bullmq.created.push({ name, opts }); }
    add = vi.fn();
    close = vi.fn(async () => undefined);
  },
}));

describe('planVideoQueues', () => {
  const models = listVideoModels(PRICING);

  it('creates one independent queue per priced model with its own effective limits', () => {
    const { plans } = planVideoQueues(models, config());
    const byQueue = Object.fromEntries(plans.map((p) => [p.queueName, p]));
    expect(Object.keys(byQueue).sort()).toEqual([
      'media.video.gemini.gemini-omni-1.1-flash',
      'media.video.higgsfield.alibaba.happy-wan.reference-to-video',
      'media.video.higgsfield.alibaba.wan-3.0.reference-to-video',
      'media.video.tein.magi-2',
    ]);
    // Tein MAGI-2: documented 10 at once / 60 per minute -> run at 9 / 59.
    expect(byQueue['media.video.tein.magi-2']).toMatchObject({ concurrency: 9, perMin: 59 });
    // Unverified models keep the safe default concurrency (1) and the RATE_VIDEO_PER_MIN fallback.
    for (const name of [
      'media.video.gemini.gemini-omni-1.1-flash',
      'media.video.higgsfield.alibaba.happy-wan.reference-to-video',
      'media.video.higgsfield.alibaba.wan-3.0.reference-to-video',
    ]) {
      expect(byQueue[name]).toMatchObject({ concurrency: 1, perMin: 10 });
      expect(byQueue[name]?.limits.source).toEqual({ concurrency: 'default', perMin: 'default' });
    }
    // A slow model's limits never leak into another model (no shared queue/limiter).
    expect(new Set(plans.map((p) => p.queueName)).size).toBe(plans.length);
    expect(plans.map((p) => p.queueName)).not.toContain(QUEUE_MEDIA_VIDEO);
  });

  it('env VIDEO_LIMITS overrides the catalog, the buffer (-1, min 1) applies to env values too', () => {
    const { plans } = planVideoQueues(models, config({
      VIDEO_LIMITS: {
        'tein:magi-2': { concurrency: 25, perMin: 120 },
        'higgsfield:alibaba/wan-3.0/reference-to-video': { concurrency: 1, perMin: 2 },
        'gemini:gemini-omni-1.1-flash': { perMin: 8 },
      },
    }));
    const get = (q: string) => plans.find((p) => p.queueName === q)!;
    expect(get('media.video.tein.magi-2')).toMatchObject({ concurrency: 24, perMin: 119 });
    expect(get('media.video.higgsfield.alibaba.wan-3.0.reference-to-video')).toMatchObject({ concurrency: 1, perMin: 1 });
    expect(get('media.video.gemini.gemini-omni-1.1-flash')).toMatchObject({ concurrency: 1, perMin: 7 });
    expect(get('media.video.tein.magi-2').limits.source).toEqual({ concurrency: 'env', perMin: 'env' });
  });

  it('only plans models that can be enqueued: priced and available', () => {
    const { plans } = planVideoQueues(models, config({ VIDEO_PRICING: { 'tein:magi-2': { perSec: 1 } } as VideoPricing }));
    expect(plans.map((p) => `${p.provider}:${p.model}`)).toEqual(['tein:magi-2']);
    const none = planVideoQueues(models, config({ VIDEO_PRICING: {} as VideoPricing }));
    expect(none.plans).toEqual([]);
    const off = planVideoQueues(models.map((m) => ({ ...m, available: false })), config());
    expect(off.plans).toEqual([]);
  });

  it('RATE_VIDEO_GLOBAL_CONCURRENCY lowers the widest model, keeping 1 each; no ceiling = unchanged', () => {
    const free = planVideoQueues(models, config());
    expect(free).toMatchObject({ total: 12, reduced: false, belowFloor: false, high: false });
    const capped = planVideoQueues(models, config({ RATE_VIDEO_GLOBAL_CONCURRENCY: 6 }));
    expect(capped.total).toBe(6);
    expect(capped.reduced).toBe(true);
    expect(capped.plans.find((p) => p.provider === 'tein')?.concurrency).toBe(3);
    expect(capped.plans.filter((p) => p.provider !== 'tein').every((p) => p.concurrency === 1)).toBe(true);
    const floor = planVideoQueues(models, config({ RATE_VIDEO_GLOBAL_CONCURRENCY: 2 }));
    expect(floor).toMatchObject({ total: 4, belowFloor: true });
  });

  it('flags a high summed concurrency', () => {
    const result = planVideoQueues(models, config({ VIDEO_LIMITS: { 'tein:magi-2': { concurrency: 40 } } }));
    expect(result.total).toBeGreaterThan(VIDEO_TOTAL_CONCURRENCY_WARN - 4);
    expect(result.high).toBe(result.total > VIDEO_TOTAL_CONCURRENCY_WARN);
    const big = planVideoQueues(models, config({ VIDEO_LIMITS: { 'tein:magi-2': { concurrency: 60 } } }));
    expect(big.high).toBe(true);
  });

  it('describes the plan for the startup log without secrets', () => {
    const lines = describePlan(planVideoQueues(models, config()));
    expect(lines.find((l) => l.queue === 'media.video.tein.magi-2')).toMatchObject({
      model: 'tein:magi-2', concurrency: 9, perMin: 59, declared: { concurrency: 10, perMin: 60 },
    });
  });
});

describe('mediaWorkerSpecs (legacy queue)', () => {
  it('always adds ONE drain worker (concurrency 1) on the old shared media.video queue', () => {
    const models = listVideoModels(PRICING);
    const specs = mediaWorkerSpecs(planVideoQueues(models, config()), config({ RATE_VIDEO_PER_MIN: 7 }));
    const legacy = specs.filter((spec) => spec.legacy);
    expect(legacy).toEqual([{ queueName: QUEUE_MEDIA_VIDEO, concurrency: 1, perMin: 7, legacy: true }]);
    expect(specs.filter((spec) => !spec.legacy)).toHaveLength(4);
    expect(specs.find((spec) => spec.queueName === 'media.video.tein.magi-2')).toMatchObject({ concurrency: 9, perMin: 59 });
  });

  it('keeps draining the legacy queue even when no model is priced', () => {
    const none = planVideoQueues(listVideoModels(PRICING), config({ VIDEO_PRICING: {} as VideoPricing }));
    expect(mediaWorkerSpecs(none, config()).map((spec) => spec.queueName)).toEqual([QUEUE_MEDIA_VIDEO]);
  });
});

describe('effective limits for admin', () => {
  it('adds effectiveLimits to every model', () => {
    const result = withEffectiveLimits(listVideoModels(PRICING), config());
    const tein = result.find((m) => m.provider === 'tein')!;
    expect(tein.effectiveLimits).toMatchObject({ concurrency: 9, perMin: 59 });
    expect(effectiveLimitsFor(tein, config({ VIDEO_LIMITS: { 'tein:magi-2': { concurrency: 3 } } }))).toMatchObject({
      concurrency: 2, perMin: 59, source: { concurrency: 'env', perMin: 'catalog' },
    });
  });
});

describe('createMediaVideoQueues', () => {
  it('creates one producer per model queue, lazily and once, with a BullMQ-valid name', async () => {
    bullmq.created.length = 0;
    const queues = createMediaVideoQueues({ url: 'redis://x' } as never);
    expect(bullmq.created).toHaveLength(0);
    const a = queues.forModel('tein', 'magi-2');
    expect(queues.forModel('tein', 'magi-2')).toBe(a);
    queues.forModel('higgsfield', 'alibaba/wan-3.0/reference-to-video');
    expect(bullmq.created.map((q) => q.name)).toEqual([
      mediaVideoQueueName('tein', 'magi-2'),
      'media.video.higgsfield.alibaba.wan-3.0.reference-to-video',
    ]);
    for (const { name } of bullmq.created) expect(name).not.toContain(':');
    await queues.close();
  });
});
