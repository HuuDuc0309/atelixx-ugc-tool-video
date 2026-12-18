// Provider types (contracts/10-video-provider.md), re-exported from @ugc/core and specialised
// with Node `Buffer` for this package (api-only, Node runtime).
import type {
  GenerateVideoInput as CoreGenerateVideoInput,
  GenerateVideoOutput as CoreGenerateVideoOutput,
  VideoModelInfo,
  VideoProvider as CoreVideoProvider,
} from '@ugc/core';

export type {
  AspectRatio,
  ProviderCost,
  ProviderErrorCode,
  VideoDurations,
  VideoModelInfo,
  VideoPricing,
  VideoProviderId,
} from '@ugc/core';

export type GenerateVideoInput = CoreGenerateVideoInput<Buffer>;
export type GenerateVideoOutput = CoreGenerateVideoOutput<Buffer>;
export type VideoProvider = CoreVideoProvider<Buffer>;
export type ReferenceImage = GenerateVideoInput['referenceImages'][number];

/** Item returned by listVideoModels(): metadata + key status + resolved internal credit rate. */
export type VideoModelListItem = VideoModelInfo & { configured: boolean };

/** Max wall time for one provider call (contract 10). Adapters use it for their poll loop. */
export const VIDEO_GENERATE_TIMEOUT_MS = 15 * 60 * 1000;
