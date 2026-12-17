// Video provider types (contracts/10-video-provider.md). Types + pure checks only —
// implementations (adapters, ProviderError, registry, pricing) live in @ugc/providers.
//
// Binary data is typed as `Uint8Array` so this file works in the browser too. Node `Buffer`
// extends `Uint8Array`, so adapters can pass/return Buffers; @ugc/providers may specialise
// the generics with `Buffer` (e.g. `GenerateVideoOutput<Buffer>`).
import { z } from 'zod';
import {
  AspectRatioSchema,
  VideoProviderIdSchema,
  type AspectRatio,
  type VideoProviderId,
} from './enums.js';

export const DurationRangeSchema = z.object({
  min: z.number().int().min(1),
  max: z.number().int().min(1),
});
export type DurationRange = z.infer<typeof DurationRangeSchema>;

/** Allowed durations: explicit list of integer seconds, or an inclusive integer range. */
export const VideoDurationsSchema = z.union([
  z.array(z.number().int().min(1)).min(1),
  DurationRangeSchema,
]);
export type VideoDurations = z.infer<typeof VideoDurationsSchema>;

export const VideoModelInfoSchema = z.object({
  provider: VideoProviderIdSchema,
  model: z.string().min(1),
  label: z.string(),
  durations: VideoDurationsSchema,
  aspectRatios: z.array(AspectRatioSchema),
  maxRefImages: z.number().int().min(0),
  minRefImages: z.number().int().min(0),
});
export type VideoModelInfo = z.infer<typeof VideoModelInfoSchema>;

export type GenerateVideoInput<TData extends Uint8Array = Uint8Array> = {
  model: string;
  prompt: string;
  referenceImages: { id: string; mime: string; data: TData }[];
  durationSec: number;
  aspectRatio: AspectRatio;
  signal?: AbortSignal;
};

export type GenerateVideoOutput<TData extends Uint8Array = Uint8Array> = {
  data: TData;
  mime: 'video/mp4';
  /** Measured with ffprobe when available. */
  durationSec: number | null;
  providerJobId: string | null;
};

export interface VideoProvider<TData extends Uint8Array = Uint8Array> {
  id: VideoProviderId;
  models(): VideoModelInfo[];
  /** True when the required env keys are present. */
  isConfigured(): boolean;
  generate(input: GenerateVideoInput<TData>): Promise<GenerateVideoOutput<TData>>;
}

/** Error codes a provider may raise (ProviderError.code in @ugc/providers). */
export const ProviderErrorCode = ['PROVIDER_ERROR', 'TIMEOUT', 'INVALID_PARAMS'] as const;
export type ProviderErrorCode = (typeof ProviderErrorCode)[number];

/** Pricing entry in env VIDEO_PRICING, keyed by `<provider>:<model>`. */
export const VideoPricingSchema = z.record(
  z.string(),
  z.object({ perSec: z.number().nonnegative() }),
);
export type VideoPricing = z.infer<typeof VideoPricingSchema>;

export function pricingKey(provider: string, model: string): string {
  return `${provider}:${model}`;
}

export function isDurationAllowed(durations: VideoDurations, durationSec: number): boolean {
  if (!Number.isInteger(durationSec)) return false;
  if (Array.isArray(durations)) return durations.includes(durationSec);
  return durationSec >= durations.min && durationSec <= durations.max;
}

/**
 * Check generation params against a model's limits. Returns a list of problems (empty = OK).
 * `refImageCount` is optional (template-level checks don't know it yet).
 */
export function checkVideoParams(
  model: VideoModelInfo,
  params: { durationSec: number; aspectRatio: AspectRatio; refImageCount?: number },
): string[] {
  const problems: string[] = [];
  if (!isDurationAllowed(model.durations, params.durationSec)) {
    const allowed = Array.isArray(model.durations)
      ? model.durations.join(', ')
      : `${model.durations.min}-${model.durations.max}`;
    problems.push(
      `durationSec ${params.durationSec} not allowed for ${model.provider}/${model.model} (allowed: ${allowed})`,
    );
  }
  if (!model.aspectRatios.includes(params.aspectRatio)) {
    problems.push(
      `aspectRatio ${params.aspectRatio} not allowed for ${model.provider}/${model.model}`,
    );
  }
  if (params.refImageCount !== undefined) {
    if (params.refImageCount < model.minRefImages || params.refImageCount > model.maxRefImages) {
      problems.push(
        `reference image count ${params.refImageCount} out of range ${model.minRefImages}-${model.maxRefImages} for ${model.provider}/${model.model}`,
      );
    }
  }
  return problems;
}
