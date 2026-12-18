import { describe, expect, it } from 'vitest';
import {
  VideoModelInfoSchema,
  VideoProviderId,
  checkVideoParams,
  defineVideoModelInfo,
} from './index.js';

describe('VideoModelInfo capability schema', () => {
  it('knows the sandbase provider', () => {
    expect(VideoProviderId).toContain('sandbase');
  });

  it('represents undocumented limits as null, never 0', () => {
    const info = defineVideoModelInfo({
      provider: 'higgsfield',
      model: 'm',
      label: 'M',
      durations: { min: 2, max: 30 },
      aspectRatios: ['9:16'],
      maxRefImages: 6,
      minRefImages: 1,
    });
    expect(info.prompt.maxChars).toBeNull();
    expect(info.inputs.images.maxSizeMb).toBeNull();
    expect(info.output.fps).toBeNull();
    expect(info.pricing.provider.rates).toBeNull();
    expect(info.pricing.internal).toMatchObject({ unit: 'credit', perSec: null });
  });

  it('rejects malformed metadata (empty env alternatives, bad source url, inverted range)', () => {
    const base = defineVideoModelInfo({
      provider: 'gemini',
      model: 'm',
      label: 'M',
      durations: [5],
      aspectRatios: ['9:16'],
      maxRefImages: 1,
      minRefImages: 1,
    });
    expect(VideoModelInfoSchema.safeParse({ ...base, requiredEnv: [] }).success).toBe(false);
    expect(VideoModelInfoSchema.safeParse({ ...base, requiredEnv: [[]] }).success).toBe(false);
    expect(VideoModelInfoSchema.safeParse({ ...base, sourceUrl: 'not a url' }).success).toBe(false);
    expect(
      VideoModelInfoSchema.safeParse({ ...base, durations: { min: 10, max: 2 } }).success,
    ).toBe(false);
    expect(
      VideoModelInfoSchema.safeParse({ ...base, prompt: { required: true, minChars: -1, maxChars: null } })
        .success,
    ).toBe(false);
  });

  it('catalog-only (available=false) models fail param checks', () => {
    const info = defineVideoModelInfo({
      provider: 'sandbase',
      model: 'm',
      label: 'M',
      durations: { min: 4, max: 30 },
      aspectRatios: ['16:9'],
      maxRefImages: 10,
      minRefImages: 1,
      available: false,
      unavailableReason: 'model_unavailable',
    });
    const problems = checkVideoParams(info, { durationSec: 5, aspectRatio: '16:9', refImageCount: 1 });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('not available');
  });
});
