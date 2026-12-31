// Video provider types (contracts/10-video-provider.md). Types + pure checks only —
// implementations (adapters, ProviderError, registry, pricing) live in @ugc/providers.
//
// Binary data is typed as `Uint8Array` so this file works in the browser too. Node `Buffer`
// extends `Uint8Array`, so adapters can pass/return Buffers; @ugc/providers may specialise
// the generics with `Buffer` (e.g. `GenerateVideoOutput<Buffer>`).
import { z } from 'zod';
import {
  DEFAULT_CREDIT_PER_USD,
  DEFAULT_MODEL_PROMPT_CHARS,
  MAX_PROMPT_CHARS,
  MAX_VIDEO_USD_PER_SEC,
  REF_IMAGES_HARD_CEILING,
} from './constants.js';
import {
  AspectRatioSchema,
  VideoProviderIdSchema,
  type AspectRatio,
  type VideoProviderId,
} from './enums.js';

export const DurationRangeSchema = z
  .object({
    min: z.number().int().min(1),
    max: z.number().int().min(1),
  })
  .refine((range) => range.min <= range.max, { message: 'min must be <= max' });
export type DurationRange = z.infer<typeof DurationRangeSchema>;

/** Allowed durations: explicit list of integer seconds, or an inclusive integer range. */
export const VideoDurationsSchema = z.union([
  z.array(z.number().int().min(1)).min(1),
  DurationRangeSchema,
]);
export type VideoDurations = z.infer<typeof VideoDurationsSchema>;

const NullableNonNegativeIntSchema = z.number().int().nonnegative().nullable();
const NullablePositiveNumberSchema = z.number().positive().nullable();

/** Provider-documented limits for one input media kind. null means not documented. */
export const VideoMediaCapabilitySchema = z.object({
  minCount: NullableNonNegativeIntSchema,
  maxCount: NullableNonNegativeIntSchema,
  formats: z.array(z.string().min(1)).nullable(),
  mimeTypes: z.array(z.string().min(1)).nullable(),
  maxSizeMb: NullablePositiveNumberSchema,
  minDurationSec: NullablePositiveNumberSchema,
  maxDurationSec: NullablePositiveNumberSchema,
  totalMaxDurationSec: NullablePositiveNumberSchema,
  resolutions: z.array(z.string().min(1)).nullable(),
  notes: z.array(z.string()),
});
export type VideoMediaCapability = z.infer<typeof VideoMediaCapabilitySchema>;

export const VideoPromptCapabilitySchema = z.object({
  required: z.boolean(),
  minChars: NullableNonNegativeIntSchema,
  maxChars: NullableNonNegativeIntSchema,
});
export type VideoPromptCapability = z.infer<typeof VideoPromptCapabilitySchema>;

/** Provider output capability as documented (may be wider than what the app exposes). */
export const VideoOutputCapabilitySchema = z.object({
  durations: VideoDurationsSchema.nullable(),
  aspectRatios: z.array(z.string().min(1)).nullable(),
  resolutions: z.array(z.string().min(1)).nullable(),
  fps: z.array(z.number().positive()).nullable(),
  audio: z.boolean().nullable(),
  maxOutputs: z.number().int().positive().nullable(),
  notes: z.array(z.string()),
});
export type VideoOutputCapability = z.infer<typeof VideoOutputCapabilitySchema>;

export const ProviderPriceRateSchema = z.object({
  amount: z.number().nonnegative(),
  currency: z.string().min(1),
  unit: z.string().min(1),
  conditions: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])),
});
export type ProviderPriceRate = z.infer<typeof ProviderPriceRateSchema>;

/** Public provider price is separate from the app's own VIDEO_PRICING price (USD per second). */
export const VideoPricingMetadataSchema = z.object({
  provider: z.object({
    formula: z.string().nullable(),
    rates: z.array(ProviderPriceRateSchema).nullable(),
    notes: z.array(z.string()),
  }),
  internal: z.object({
    unit: z.literal('USD'),
    formula: z.literal('perSec(resolution) * durationSec'),
    /** Default rate (USD/s) used when the resolution has no `byResolution` entry. */
    perSec: z.number().nonnegative().nullable(),
    /** Per-resolution rates (USD/s) from VIDEO_PRICING, or null when none are configured. */
    byResolution: z.record(z.string(), z.number().nonnegative()).nullable(),
    env: z.literal('VIDEO_PRICING'),
  }),
});
export type VideoPricingMetadata = z.infer<typeof VideoPricingMetadataSchema>;

/** Whose quota the provider limit counts against. `unknown` = the docs do not say. */
export const VideoLimitScopeSchema = z.enum(['account', 'api-key', 'unknown']);
export type VideoLimitScope = z.infer<typeof VideoLimitScopeSchema>;

/**
 * Provider-documented rate limits of one model (T-921). `concurrency` = jobs running at once,
 * `perMin` = new generations per minute; `null` = not documented (never `0`). These are the
 * PROVIDER's numbers: the app runs at `max(1, limit - 1)` (see `resolveVideoLimits`).
 */
export const VideoModelLimitsSchema = z.object({
  concurrency: z.number().int().min(1).nullable(),
  perMin: z.number().int().min(1).nullable(),
  scope: VideoLimitScopeSchema,
  /** true = the numbers were read from official documentation (see `sourceUrl`). */
  verified: z.boolean(),
  sourceUrl: z.string().url(),
  notes: z.array(z.string()),
});
export type VideoModelLimits = z.infer<typeof VideoModelLimitsSchema>;

export const VideoLimitSourceSchema = z.enum(['env', 'catalog', 'default']);
export type VideoLimitSource = z.infer<typeof VideoLimitSourceSchema>;

/** What the app really runs a model at (after env > catalog > default and the -1 buffer). */
export const EffectiveVideoLimitsSchema = z.object({
  concurrency: z.number().int().min(1),
  perMin: z.number().int().min(1),
  source: z.object({ concurrency: VideoLimitSourceSchema, perMin: VideoLimitSourceSchema }),
  /** The raw limit before the buffer (null when the value is a default). */
  declared: z.object({
    concurrency: z.number().int().min(1).nullable(),
    perMin: z.number().int().min(1).nullable(),
  }),
});
export type EffectiveVideoLimits = z.infer<typeof EffectiveVideoLimitsSchema>;

export const VideoModelInfoSchema = z.object({
  provider: VideoProviderIdSchema,
  model: z.string().min(1),
  label: z.string().min(1),
  inputMode: z.literal('reference-to-video'),

  // App-supported selector/generation limits. Kept for backwards compatibility with templates.
  durations: VideoDurationsSchema,
  aspectRatios: z.array(AspectRatioSchema).min(1),
  maxRefImages: z.number().int().min(0),
  minRefImages: z.number().int().min(0),

  prompt: VideoPromptCapabilitySchema,
  inputs: z.object({
    images: VideoMediaCapabilitySchema,
    videos: VideoMediaCapabilitySchema,
    audio: VideoMediaCapabilitySchema,
  }),
  output: VideoOutputCapabilitySchema,
  pricing: VideoPricingMetadataSchema,
  /** Every inner array is one complete env alternative; at least one alternative must be met. */
  requiredEnv: z.array(z.array(z.string().min(1)).min(1)).min(1),
  sourceUrl: z.string().url(),
  notes: z.array(z.string()),
  /** T-921: documented rate limits (absent on custom/test adapters = unknown). */
  limits: VideoModelLimitsSchema.optional(),
  /** false means catalog-only: registry must reject before making a paid request. */
  available: z.boolean(),
  unavailableReason: z.string().nullable(),
});
export type VideoModelInfo = z.infer<typeof VideoModelInfoSchema>;

/** Build complete metadata for tests/custom adapters while making unknown fields explicit. */
export function defineVideoModelInfo(
  base: Pick<
    VideoModelInfo,
    'provider' | 'model' | 'label' | 'durations' | 'aspectRatios' | 'maxRefImages' | 'minRefImages'
  > &
    Partial<VideoModelInfo>,
): VideoModelInfo {
  const unknownMedia: VideoMediaCapability = {
    minCount: null,
    maxCount: null,
    formats: null,
    mimeTypes: null,
    maxSizeMb: null,
    minDurationSec: null,
    maxDurationSec: null,
    totalMaxDurationSec: null,
    resolutions: null,
    notes: ['not documented'],
  };
  return VideoModelInfoSchema.parse({
    inputMode: 'reference-to-video',
    prompt: { required: true, minChars: null, maxChars: null },
    inputs: { images: unknownMedia, videos: unknownMedia, audio: unknownMedia },
    output: {
      durations: base.durations,
      aspectRatios: base.aspectRatios,
      resolutions: null,
      fps: null,
      audio: null,
      maxOutputs: null,
      notes: ['not documented'],
    },
    pricing: {
      provider: { formula: null, rates: null, notes: ['not documented'] },
      internal: {
        unit: 'USD',
        formula: 'perSec(resolution) * durationSec',
        perSec: null,
        byResolution: null,
        env: 'VIDEO_PRICING',
      },
    },
    requiredEnv: [['NOT_DOCUMENTED']],
    sourceUrl: 'https://example.invalid/not-documented',
    notes: ['not documented'],
    available: true,
    unavailableReason: null,
    ...base,
  });
}

export type GenerateVideoInput<TData extends Uint8Array = Uint8Array> = {
  model: string;
  prompt: string;
  referenceImages: { id: string; mime: string; data: TData }[];
  durationSec: number;
  aspectRatio: AspectRatio;
  /**
   * Optional output resolution (e.g. '720p'), chosen by the template, never by the agent.
   * Missing = provider default. Adapters that cannot set it ignore it.
   */
  resolution?: string;
  signal?: AbortSignal;
};

/** Real cost reported by the provider for one generation (USD). */
export const ProviderCostSchema = z.object({
  amount: z.number().finite().nonnegative(),
  currency: z.literal('USD'),
});
export type ProviderCost = z.infer<typeof ProviderCostSchema>;

export type GenerateVideoOutput<TData extends Uint8Array = Uint8Array> = {
  data: TData;
  mime: 'video/mp4';
  /** Measured with ffprobe when available. */
  durationSec: number | null;
  providerJobId: string | null;
  /** Real provider cost when the provider reports it; absent/null = unknown (api falls back to the formula). */
  providerCost?: ProviderCost | null;
};

export interface VideoProvider<TData extends Uint8Array = Uint8Array> {
  id: VideoProviderId;
  models(): VideoModelInfo[];
  /** True when the adapter is available and all required env keys are present. */
  isConfigured(): boolean;
  generate(input: GenerateVideoInput<TData>): Promise<GenerateVideoOutput<TData>>;
}

/** Error codes a provider may raise (ProviderError.code in @ugc/providers). */
export const ProviderErrorCode = ['PROVIDER_ERROR', 'TIMEOUT', 'INVALID_PARAMS'] as const;
export type ProviderErrorCode = (typeof ProviderErrorCode)[number];

// Fails fast on a stale env written in credit, which would charge CREDIT_PER_USD times too much.
const VideoUsdPerSecSchema = z
  .number()
  .nonnegative()
  .max(
    MAX_VIDEO_USD_PER_SEC,
    `is USD per second; above ${MAX_VIDEO_USD_PER_SEC} looks like the old credit scale (convert: old / 1000, or VND / ${DEFAULT_CREDIT_PER_USD} for RapidStory)`,
  );

/**
 * Pricing entry in env VIDEO_PRICING, keyed by `<provider>:<model>`. `byResolution[resolution]`
 * wins, otherwise `perSec`; at least one of the two must be present (USD per output second).
 * The api converts to credit (x CREDIT_PER_USD) when it estimates, reserves and deducts.
 */
export const VideoPricingEntrySchema = z
  .object({
    perSec: VideoUsdPerSecSchema.optional(),
    byResolution: z.record(z.string().min(1), VideoUsdPerSecSchema).optional(),
  })
  .refine((entry) => entry.perSec !== undefined || entry.byResolution !== undefined, {
    message: 'needs perSec and/or byResolution',
  });
export type VideoPricingEntry = z.infer<typeof VideoPricingEntrySchema>;
export const VideoPricingSchema = z.record(z.string(), VideoPricingEntrySchema);
export type VideoPricing = z.infer<typeof VideoPricingSchema>;

/**
 * Env `VIDEO_LIMITS` entry keyed by `<provider>:<model>` (T-921). The numbers are the PROVIDER's
 * limits; the app subtracts the safety buffer itself. At least one field is required.
 */
export const VideoLimitsEntrySchema = z
  .object({
    concurrency: z.number().int().min(1).optional(),
    perMin: z.number().int().min(1).optional(),
  })
  .refine((entry) => entry.concurrency !== undefined || entry.perMin !== undefined, {
    message: 'needs concurrency and/or perMin',
  });
export type VideoLimitsEntry = z.infer<typeof VideoLimitsEntrySchema>;
export const VideoLimitsSchema = z.record(z.string(), VideoLimitsEntrySchema);
export type VideoLimits = z.infer<typeof VideoLimitsSchema>;

export function pricingKey(provider: string, model: string): string {
  return `${provider}:${model}`;
}

export function isDurationAllowed(durations: VideoDurations, durationSec: number): boolean {
  if (!Number.isInteger(durationSec)) return false;
  if (Array.isArray(durations)) return durations.includes(durationSec);
  return durationSec >= durations.min && durationSec <= durations.max;
}

/**
 * Master prompt limit (characters) of a model: its documented `prompt.maxChars`, or
 * {@link DEFAULT_MODEL_PROMPT_CHARS} when undocumented, never above the global {@link MAX_PROMPT_CHARS}.
 */
export function effectivePromptMaxChars(model: Pick<VideoModelInfo, 'prompt'>): number {
  return Math.min(MAX_PROMPT_CHARS, model.prompt.maxChars ?? DEFAULT_MODEL_PROMPT_CHARS);
}

/**
 * Most reference images (customer + template fixed) one video of this model may carry:
 * the model's catalog limit `maxRefImages` (or the documented `inputs.images.maxCount` when
 * stricter), bounded by the {@link REF_IMAGES_HARD_CEILING} the schemas accept.
 */
export function effectiveMaxRefImages(
  model: Pick<VideoModelInfo, 'maxRefImages' | 'inputs'>,
): number {
  const documented = model.inputs.images.maxCount;
  return Math.min(REF_IMAGES_HARD_CEILING, model.maxRefImages, documented ?? Number.POSITIVE_INFINITY);
}

/**
 * Check generation params against a model's app-supported limits. Returns a list of problems.
 * `refImageCount` is optional (template-level checks don't know it yet).
 */
export function checkVideoParams(
  model: VideoModelInfo,
  params: {
    durationSec: number;
    aspectRatio: AspectRatio;
    resolution?: string;
    refImageCount?: number;
  },
): string[] {
  const problems: string[] = [];
  if (!model.available) {
    problems.push(
      `${model.provider}/${model.model} is not available${model.unavailableReason ? `: ${model.unavailableReason}` : ''}`,
    );
  }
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
  if (
    params.resolution !== undefined &&
    model.output.resolutions !== null &&
    !model.output.resolutions.includes(params.resolution)
  ) {
    problems.push(
      `resolution ${params.resolution} not allowed for ${model.provider}/${model.model} (allowed: ${model.output.resolutions.join(', ')})`,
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
