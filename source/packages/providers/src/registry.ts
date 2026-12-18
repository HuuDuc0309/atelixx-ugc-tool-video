// Video provider registry (contracts/10-video-provider.md).
// - getVideoProvider(id): the adapter for `id` (instances cached per process).
// - VIDEO_FAKE=1: every id resolves to a FakeVideoProvider (same model list as the real adapter
//   when registered, else DEFAULT_FAKE_MODELS) — full E2E without paid API calls.
// - Provider id with no adapter yet: a placeholder exposing DEFAULT_FAKE_MODELS with
//   isConfigured() = false whose generate() throws a non-retryable ProviderError.
import { VideoProviderId as VIDEO_PROVIDER_IDS } from '@ugc/core';
import { BUILTIN_ADAPTERS } from './adapters.js';
import { ProviderError } from './errors.js';
import { DEFAULT_FAKE_MODELS, FakeVideoProvider } from './fake.js';
import { getPricePerSec, getPricingEntry, loadVideoPricing } from './pricing.js';
import type {
  GenerateVideoOutput,
  VideoModelInfo,
  VideoModelListItem,
  VideoPricing,
  VideoProvider,
  VideoProviderId,
} from './types.js';

export type VideoProviderFactory = () => VideoProvider;

const factories = new Map<VideoProviderId, VideoProviderFactory>(
  Object.entries(BUILTIN_ADAPTERS) as [VideoProviderId, VideoProviderFactory][],
);
const instances = new Map<VideoProviderId, VideoProvider>();
const fakeInstances = new Map<VideoProviderId, FakeVideoProvider>();

/** True when env VIDEO_FAKE is "1" or "true". */
export function isVideoFakeEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  const v = env.VIDEO_FAKE?.trim().toLowerCase();
  return v === '1' || v === 'true';
}

/** Register/override the adapter factory for a provider id (tests, future adapters). */
export function registerVideoProvider(id: VideoProviderId, factory: VideoProviderFactory): void {
  factories.set(id, factory);
  instances.delete(id);
  fakeInstances.delete(id);
}

/** Restore built-in adapters and drop cached instances (tests). */
export function resetVideoProviders(): void {
  factories.clear();
  for (const [id, f] of Object.entries(BUILTIN_ADAPTERS) as [
    VideoProviderId,
    VideoProviderFactory,
  ][]) {
    factories.set(id, f);
  }
  instances.clear();
  fakeInstances.clear();
}

class UnavailableVideoProvider implements VideoProvider {
  constructor(readonly id: VideoProviderId) {}
  models(): VideoModelInfo[] {
    return DEFAULT_FAKE_MODELS[this.id].map((m) => ({
      ...m,
      label: m.label.replace(' (fake)', ''),
    }));
  }
  isConfigured(): boolean {
    return false;
  }
  generate(): Promise<GenerateVideoOutput> {
    return Promise.reject(
      new ProviderError(`video provider ${this.id} is not available`, 'PROVIDER_ERROR', false),
    );
  }
}

function assertProviderId(id: string): asserts id is VideoProviderId {
  if (!(VIDEO_PROVIDER_IDS as readonly string[]).includes(id)) {
    throw new ProviderError(`unknown video provider: ${id}`, 'INVALID_PARAMS', false);
  }
}

function realProvider(id: VideoProviderId): VideoProvider {
  let p = instances.get(id);
  if (!p) {
    const factory = factories.get(id);
    p = factory ? factory() : new UnavailableVideoProvider(id);
    instances.set(id, p);
  }
  return p;
}

function fakeProvider(id: VideoProviderId): FakeVideoProvider {
  let p = fakeInstances.get(id);
  if (!p) {
    const models = factories.has(id)
      ? realProvider(id).models()
      : DEFAULT_FAKE_MODELS[id].map((m) => ({ ...m }));
    p = new FakeVideoProvider({ id, models });
    fakeInstances.set(id, p);
  }
  return p;
}

/** Adapter for `id` (fake when VIDEO_FAKE=1). Throws ProviderError INVALID_PARAMS on unknown id. */
export function getVideoProvider(id: VideoProviderId): VideoProvider {
  assertProviderId(id);
  return isVideoFakeEnabled() ? fakeProvider(id) : realProvider(id);
}

/**
 * All models with runtime status: `configured` = adapter available + env keys present (always
 * true when fake, except catalog-only models), and the current internal credit rate.
 */
export function listVideoModels(
  pricing: VideoPricing | string | undefined = process.env.VIDEO_PRICING,
): VideoModelListItem[] {
  const internalPricing = typeof pricing === 'object' ? pricing : loadVideoPricing(pricing);
  return VIDEO_PROVIDER_IDS.flatMap((id) => {
    const p = getVideoProvider(id);
    const configured = p.isConfigured();
    return p.models().map((m) => ({
      ...m,
      pricing: {
        ...m.pricing,
        internal: {
          ...m.pricing.internal,
          perSec: getPricePerSec(m.provider, m.model, internalPricing),
          byResolution: getPricingEntry(m.provider, m.model, internalPricing)?.byResolution ?? null,
        },
      },
      configured: configured && m.available,
    }));
  });
}

/** Model info for `<provider>/<model>`, or undefined when unknown. */
export function findVideoModel(provider: string, model: string): VideoModelListItem | undefined {
  if (!(VIDEO_PROVIDER_IDS as readonly string[]).includes(provider)) return undefined;
  return listVideoModels().find((m) => m.provider === provider && m.model === model);
}
