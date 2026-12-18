import { describe, expect, it } from 'vitest';
import { VideoModelInfoSchema } from '@ugc/core';
import { isProviderError } from './errors.js';
import { MAGI2_MODEL } from './catalog.js';
import { SandbaseVideoProvider } from './sandbase.js';

describe('SandbaseVideoProvider catalog-only guard', () => {
  it('publishes verified MAGI-2 capabilities but stays unconfigured/unavailable', () => {
    const provider = new SandbaseVideoProvider();
    const [model] = provider.models();
    expect(provider.isConfigured()).toBe(false);
    expect(model).toMatchObject({
      provider: 'tein',
      model: MAGI2_MODEL,
      available: false,
      prompt: { minChars: 1, maxChars: 15_000 },
      output: { durations: { min: 4, max: 30 }, resolutions: ['720p', '1080p', '1080p-uhd'], fps: null },
      pricing: { provider: { formula: 'outputSeconds * rateByResolution' } },
    });
    expect(VideoModelInfoSchema.safeParse(model).success).toBe(true);
  });

  it('rejects generate locally (non-retryable) and never performs HTTP', async () => {
    const original = globalThis.fetch;
    let fetched = false;
    globalThis.fetch = (() => {
      fetched = true;
      return Promise.reject(new Error('must not be called'));
    }) as typeof fetch;
    try {
      const err = await new SandbaseVideoProvider()
        .generate({
          model: MAGI2_MODEL,
          prompt: 'test',
          referenceImages: [],
          durationSec: 5,
          aspectRatio: '9:16',
        })
        .catch((value: unknown) => value);
      expect(isProviderError(err) && !err.retryable && /unavailable/i.test(err.message)).toBe(true);
      expect(fetched).toBe(false);
    } finally {
      globalThis.fetch = original;
    }
  });
});
