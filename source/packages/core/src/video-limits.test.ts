import { describe, expect, it } from 'vitest';
import {
  VideoLimitsSchema,
  VideoModelInfoSchema,
  applyLimitBuffer,
  capTotalConcurrency,
  defineVideoModelInfo,
  lookupVideoLimits,
  mediaVideoQueueName,
  resolveVideoLimits,
  QUEUE_MEDIA_VIDEO,
} from './index.js';

describe('mediaVideoQueueName', () => {
  it('derives media.video.<provider>.<model>', () => {
    expect(mediaVideoQueueName('tein', 'magi-2')).toBe('media.video.tein.magi-2');
    expect(mediaVideoQueueName('gemini', 'gemini-omni-1.1-flash')).toBe('media.video.gemini.gemini-omni-1.1-flash');
  });

  it('normalises a model id with slashes and never produces a character BullMQ rejects', () => {
    const name = mediaVideoQueueName('higgsfield', 'alibaba/wan-3.0/reference-to-video');
    expect(name).toBe('media.video.higgsfield.alibaba.wan-3.0.reference-to-video');
    for (const bad of [
      mediaVideoQueueName('Higgsfield', 'Alibaba/Happy Wan:v2/ref to video'),
      mediaVideoQueueName('x', '../weird//id'),
    ]) {
      expect(bad).toMatch(/^[a-z0-9._-]+$/);
      expect(bad).not.toContain(':');
      expect(bad).not.toContain('/');
    }
  });

  it('is distinct per model and different from the legacy queue', () => {
    const names = new Set([
      mediaVideoQueueName('higgsfield', 'alibaba/wan-3.0/reference-to-video'),
      mediaVideoQueueName('higgsfield', 'alibaba/happy-wan/reference-to-video'),
      mediaVideoQueueName('tein', 'magi-2'),
      mediaVideoQueueName('gemini', 'gemini-omni-1.1-flash'),
    ]);
    expect(names.size).toBe(4);
    expect(names.has(QUEUE_MEDIA_VIDEO)).toBe(false);
  });

  it('rejects ids that normalise to nothing', () => {
    expect(() => mediaVideoQueueName('tein', '///')).toThrow(/cannot derive/);
  });
});

describe('resolveVideoLimits', () => {
  const defaults = { concurrency: 1, perMin: 10 };

  it('applies the -1 buffer with a minimum of 1, to concurrency and perMin', () => {
    expect(applyLimitBuffer(10)).toBe(9);
    expect(applyLimitBuffer(2)).toBe(1);
    expect(applyLimitBuffer(1)).toBe(1);
    const limits = resolveVideoLimits({ catalog: { concurrency: 10, perMin: 60 }, defaults });
    expect(limits).toMatchObject({ concurrency: 9, perMin: 59 });
    expect(resolveVideoLimits({ catalog: { concurrency: 1, perMin: 1 }, defaults })).toMatchObject({
      concurrency: 1,
      perMin: 1,
    });
  });

  it('prefers env over catalog over default, per field', () => {
    const catalog = { concurrency: 10, perMin: 60 };
    expect(resolveVideoLimits({ catalog, env: { concurrency: 4 }, defaults })).toEqual({
      concurrency: 3,
      perMin: 59,
      source: { concurrency: 'env', perMin: 'catalog' },
      declared: { concurrency: 4, perMin: 60 },
    });
    expect(resolveVideoLimits({ catalog: { concurrency: null, perMin: null }, defaults })).toEqual({
      concurrency: 1,
      perMin: 10,
      source: { concurrency: 'default', perMin: 'default' },
      declared: { concurrency: null, perMin: null },
    });
  });

  it('uses the default as is (no buffer) when the limit is unknown, and never below 1', () => {
    expect(resolveVideoLimits({ defaults: { concurrency: 3, perMin: 20 } })).toMatchObject({ concurrency: 3, perMin: 20 });
    expect(resolveVideoLimits({ defaults: { concurrency: 0, perMin: 0 } })).toMatchObject({ concurrency: 1, perMin: 1 });
  });
});

describe('VIDEO_LIMITS env schema', () => {
  it('accepts concurrency and/or perMin, rejects empty/zero/unknown shapes', () => {
    expect(VideoLimitsSchema.safeParse({ 'tein:magi-2': { concurrency: 10, perMin: 60 } }).success).toBe(true);
    expect(VideoLimitsSchema.safeParse({ 'tein:magi-2': { perMin: 5 } }).success).toBe(true);
    expect(VideoLimitsSchema.safeParse({ 'tein:magi-2': {} }).success).toBe(false);
    expect(VideoLimitsSchema.safeParse({ 'tein:magi-2': { concurrency: 0 } }).success).toBe(false);
    expect(VideoLimitsSchema.safeParse({ 'tein:magi-2': { concurrency: 1.5 } }).success).toBe(false);
  });

  it('looks up by provider:model and ignores prototype keys', () => {
    const limits = VideoLimitsSchema.parse({ 'tein:magi-2': { concurrency: 7 } });
    expect(lookupVideoLimits(limits, 'tein', 'magi-2')).toEqual({ concurrency: 7 });
    expect(lookupVideoLimits(limits, 'tein', 'other')).toBeUndefined();
    expect(lookupVideoLimits(undefined, 'tein', 'magi-2')).toBeUndefined();
    expect(lookupVideoLimits({}, 'constructor', '')).toBeUndefined();
  });
});

describe('capTotalConcurrency', () => {
  const plan = (...values: number[]) => values.map((concurrency, index) => ({ id: index, concurrency }));

  it('leaves everything alone without a cap or when the sum fits', () => {
    expect(capTotalConcurrency(plan(9, 3), undefined)).toMatchObject({ total: 12, reduced: false, belowFloor: false });
    expect(capTotalConcurrency(plan(9, 3), 12).items.map((i) => i.concurrency)).toEqual([9, 3]);
  });

  it('takes slots from the widest model first, one at a time, keeping min 1 each', () => {
    const capped = capTotalConcurrency(plan(9, 3, 1), 8);
    expect(capped.items.map((i) => i.concurrency)).toEqual([4, 3, 1]);
    expect(capped).toMatchObject({ total: 8, reduced: true, belowFloor: false });
  });

  it('reports belowFloor when the cap is lower than the number of models', () => {
    const capped = capTotalConcurrency(plan(5, 5, 1), 2);
    expect(capped.items.map((i) => i.concurrency)).toEqual([1, 1, 1]);
    expect(capped).toMatchObject({ total: 3, reduced: true, belowFloor: true });
  });

  it('does not mutate its input', () => {
    const input = plan(9, 3);
    capTotalConcurrency(input, 4);
    expect(input.map((i) => i.concurrency)).toEqual([9, 3]);
  });
});

describe('VideoModelInfo.limits', () => {
  it('is optional (custom adapters/tests) and validated when present', () => {
    const base = defineVideoModelInfo({
      provider: 'tein',
      model: 'm',
      label: 'M',
      durations: { min: 4, max: 30 },
      aspectRatios: ['16:9'],
      maxRefImages: 1,
      minRefImages: 0,
    });
    expect(base.limits).toBeUndefined();
    const limits = {
      concurrency: 10,
      perMin: 60,
      scope: 'account',
      verified: true,
      sourceUrl: 'https://tein.ai/docs',
      notes: [],
    };
    expect(VideoModelInfoSchema.safeParse({ ...base, limits }).success).toBe(true);
    expect(VideoModelInfoSchema.safeParse({ ...base, limits: { ...limits, concurrency: 0 } }).success).toBe(false);
    expect(VideoModelInfoSchema.safeParse({ ...base, limits: { ...limits, scope: 'planet' } }).success).toBe(false);
  });
});
