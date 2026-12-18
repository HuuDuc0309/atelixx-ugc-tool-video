import { afterEach, describe, expect, it, vi } from 'vitest';
import { ListVideoModelsResSchema, defineVideoModelInfo } from '@ugc/core';
import { isProviderError } from './errors.js';
import { FakeVideoProvider } from './fake.js';
import {
  findVideoModel,
  getVideoProvider,
  isVideoFakeEnabled,
  listVideoModels,
  registerVideoProvider,
  resetVideoProviders,
} from './registry.js';
import type { VideoModelInfo, VideoProvider, VideoProviderId } from './types.js';

function stubAdapter(id: VideoProviderId, configured: boolean, model: string): VideoProvider {
  const info: VideoModelInfo = defineVideoModelInfo({
    provider: id,
    model,
    label: `Real ${model}`,
    durations: [5, 10],
    aspectRatios: ['9:16'],
    maxRefImages: 3,
    minRefImages: 1,
  });
  return {
    id,
    models: () => [info],
    isConfigured: () => configured,
    generate: () => Promise.reject(new Error('real adapter must not be called')),
  };
}

describe('registry', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    resetVideoProviders();
  });

  it('VIDEO_FAKE parsing', () => {
    expect(isVideoFakeEnabled({ VIDEO_FAKE: '1' })).toBe(true);
    expect(isVideoFakeEnabled({ VIDEO_FAKE: 'true' })).toBe(true);
    expect(isVideoFakeEnabled({ VIDEO_FAKE: '0' })).toBe(false);
    expect(isVideoFakeEnabled({})).toBe(false);
  });

  it('without adapters: lists contract models with configured=false', () => {
    vi.stubEnv('VIDEO_FAKE', '');
    const models = listVideoModels();
    expect(models.map((m) => `${m.provider}:${m.model}`)).toEqual([
      'gemini:gemini-omni-1.1-flash',
      'higgsfield:alibaba/wan-3.0/reference-to-video',
      'higgsfield:alibaba/happy-wan/reference-to-video',
      'sandbase:sandai/magi-2/reference-to-video',
    ]);
    expect(models.every((m) => m.configured === false)).toBe(true);
    expect(ListVideoModelsResSchema.safeParse({ models }).success).toBe(true);
  });

  it('resolves internal credit pricing separately from provider pricing', () => {
    vi.stubEnv('VIDEO_FAKE', '');
    const models = listVideoModels({
      'higgsfield:alibaba/happy-wan/reference-to-video': { perSec: 200 },
    });
    const happy = models.find((m) => m.model === 'alibaba/happy-wan/reference-to-video');
    expect(happy?.pricing.internal.perSec).toBe(200);
    expect(happy?.pricing.provider.rates?.[0]?.currency).toBe('USD');
    expect(models.find((m) => m.provider === 'gemini')?.pricing.internal.perSec).toBeNull();
    expect(happy?.pricing.internal.byResolution).toBeNull();
  });

  it('exposes byResolution rates in the internal pricing metadata', () => {
    vi.stubEnv('VIDEO_FAKE', '');
    const models = listVideoModels({
      'higgsfield:alibaba/happy-wan/reference-to-video': {
        perSec: 200,
        byResolution: { '480p': 50, '720p': 100, '1080p': 200 },
      },
      'higgsfield:alibaba/wan-3.0/reference-to-video': { byResolution: { '720p': 80 } },
    });
    const happy = models.find((m) => m.model === 'alibaba/happy-wan/reference-to-video');
    expect(happy?.pricing.internal).toMatchObject({
      perSec: 200,
      byResolution: { '480p': 50, '720p': 100, '1080p': 200 },
    });
    const wan = models.find((m) => m.model === 'alibaba/wan-3.0/reference-to-video');
    expect(wan?.pricing.internal.perSec).toBeNull();
    expect(wan?.pricing.internal.byResolution).toEqual({ '720p': 80 });
  });

  it('MAGI-2 is catalog-only: unavailable, never configured, generate makes no request', async () => {
    vi.stubEnv('VIDEO_FAKE', '');
    vi.stubEnv('SANDBASE_API_KEY', 'present-but-ignored');
    const magi = listVideoModels().find((m) => m.provider === 'sandbase');
    expect(magi).toMatchObject({ available: false, configured: false });
    const err = await getVideoProvider('sandbase')
      .generate({
        model: 'sandai/magi-2/reference-to-video',
        prompt: 'p',
        referenceImages: [{ id: 'a', mime: 'image/jpeg', data: Buffer.from([1]) }],
        durationSec: 5,
        aspectRatio: '9:16',
      })
      .catch((e: unknown) => e);
    expect(isProviderError(err) && err.retryable === false).toBe(true);
  });

  it('unconfigured placeholder generate() -> non-retryable ProviderError', async () => {
    vi.stubEnv('VIDEO_FAKE', '');
    const err = await getVideoProvider('gemini')
      .generate({
        model: 'm',
        prompt: 'p',
        referenceImages: [],
        durationSec: 5,
        aspectRatio: '9:16',
      })
      .catch((e: unknown) => e);
    expect(isProviderError(err) && err.retryable === false).toBe(true);
  });

  it('registered adapters report their own configured flag', () => {
    vi.stubEnv('VIDEO_FAKE', '');
    registerVideoProvider('gemini', () => stubAdapter('gemini', true, 'g-real'));
    registerVideoProvider('higgsfield', () => stubAdapter('higgsfield', false, 'h-real'));
    expect(listVideoModels().map((m) => [m.model, m.configured])).toEqual([
      ['g-real', true],
      ['h-real', false],
      ['sandai/magi-2/reference-to-video', false],
    ]);
    expect(findVideoModel('gemini', 'g-real')?.configured).toBe(true);
    expect(findVideoModel('gemini', 'nope')).toBeUndefined();
    expect(findVideoModel('openai', 'g-real')).toBeUndefined();
    expect(getVideoProvider('gemini').id).toBe('gemini');
    expect(getVideoProvider('gemini')).toBe(getVideoProvider('gemini'));
  });

  it('VIDEO_FAKE=1: fake for every provider, mirrors real model list, configured=true', async () => {
    registerVideoProvider('gemini', () => stubAdapter('gemini', false, 'g-real'));
    vi.stubEnv('VIDEO_FAKE', '1');
    const g = getVideoProvider('gemini');
    const h = getVideoProvider('higgsfield');
    expect(g).toBeInstanceOf(FakeVideoProvider);
    expect(h).toBeInstanceOf(FakeVideoProvider);
    expect(listVideoModels().map((m) => [m.model, m.configured])).toEqual([
      ['g-real', true],
      ['alibaba/wan-3.0/reference-to-video', true],
      ['alibaba/happy-wan/reference-to-video', true],
      ['sandai/magi-2/reference-to-video', false],
    ]);
    const out = await g.generate({
      model: 'g-real',
      prompt: 'hello',
      referenceImages: [{ id: 'a', mime: 'image/jpeg', data: Buffer.from([1]) }],
      durationSec: 5,
      aspectRatio: '9:16',
    });
    expect(out.mime).toBe('video/mp4');
  });

  it('unknown provider id -> ProviderError INVALID_PARAMS', () => {
    expect(() => getVideoProvider('openai' as VideoProviderId)).toThrow(/unknown video provider/);
  });
});
