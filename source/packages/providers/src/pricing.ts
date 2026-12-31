// Video pricing from env VIDEO_PRICING (contracts/10-video-provider.md).
// Prices are USD per output second: rate = byResolution[resolution] ?? perSec.
// estimateCost = rate x durationSec x CREDIT_PER_USD (internal credit). No price -> 400 INVALID_PARAMS.
import {
  AppError,
  usdToCredit,
  ProviderCostSchema,
  VideoPricingSchema,
  formatZodIssues,
  pricingKey,
  type ProviderCost,
  type VideoPricing,
  type VideoPricingEntry,
} from '@ugc/core';

/**
 * Parse VIDEO_PRICING JSON. Empty/unset -> {} (every model unpriced).
 * Malformed JSON / wrong shape is a config error -> throws Error (not a client error).
 */
export function loadVideoPricing(
  raw: string | undefined = process.env.VIDEO_PRICING,
): VideoPricing {
  if (raw === undefined || raw.trim() === '') return {};
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch (err) {
    throw new Error(`VIDEO_PRICING is not valid JSON: ${(err as Error).message}`, { cause: err });
  }
  const parsed = VideoPricingSchema.safeParse(json);
  if (!parsed.success) {
    throw new Error(`VIDEO_PRICING invalid: ${formatZodIssues(parsed.error).join('; ')}`);
  }
  return parsed.data;
}

/** Raw VIDEO_PRICING entry for `<provider>:<model>`, or null. */
export function getPricingEntry(
  provider: string,
  model: string,
  pricing: VideoPricing = loadVideoPricing(),
): VideoPricingEntry | null {
  const key = pricingKey(provider, model);
  return Object.hasOwn(pricing, key) ? (pricing[key] ?? null) : null;
}

/**
 * USD per second for `<provider>:<model>`, or null when the model has no price.
 * `byResolution[resolution]` wins; an unknown/missing resolution falls back to `perSec`.
 */
export function getPricePerSec(
  provider: string,
  model: string,
  pricing: VideoPricing = loadVideoPricing(),
  resolution?: string | null,
): number | null {
  const entry = getPricingEntry(provider, model, pricing);
  if (!entry) return null;
  const byResolution = entry.byResolution;
  if (resolution && byResolution && Object.hasOwn(byResolution, resolution)) {
    return byResolution[resolution] ?? null;
  }
  return entry.perSec ?? null;
}

export function hasPricing(
  provider: string,
  model: string,
  pricing: VideoPricing = loadVideoPricing(),
  resolution?: string | null,
): boolean {
  return getPricePerSec(provider, model, pricing, resolution) !== null;
}

/**
 * Credit of one video: rate(resolution) x durationSec (USD) x creditPerUsd. Throws AppError('INVALID_PARAMS') when the model has no
 * price for that resolution (nor a `perSec` fallback) or durationSec is not a positive integer.
 */
export function estimateCost(
  provider: string,
  model: string,
  durationSec: number,
  pricing: VideoPricing = loadVideoPricing(),
  resolution?: string | null,
  creditPerUsd?: number,
): number {
  if (!Number.isInteger(durationSec) || durationSec <= 0) {
    throw new AppError('INVALID_PARAMS', undefined, {
      errors: [`durationSec must be a positive integer (got ${durationSec})`],
    });
  }
  const perSec = getPricePerSec(provider, model, pricing, resolution);
  if (perSec === null) {
    throw new AppError('INVALID_PARAMS', 'Mẫu video này chưa sẵn sàng, vui lòng thử lại sau.', {
      errors: [
        `no VIDEO_PRICING entry for ${pricingKey(provider, model)}${resolution ? ` (resolution ${resolution})` : ''}`,
      ],
    });
  }
  return usdToCredit(perSec * durationSec, creditPerUsd);
}

/**
 * Validate a provider-reported cost. Anything malformed (negative, NaN, non-USD) -> null so the
 * caller falls back to the formula; a bad report must never fail a video that was already paid for.
 */
export function parseProviderCost(raw: unknown): ProviderCost | null {
  const parsed = ProviderCostSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

/**
 * Convert a provider USD cost to internal credit: `amount x creditPerUsd`, rounded to 6 decimals
 * (credit is a Mongo double and `deduct` accepts fractions; rounding only removes float noise such
 * as 0.07 x 1000 = 70.00000000000001, so an exact estimate never looks like an overrun).
 */
export function providerCostToCredit(
  cost: ProviderCost,
  creditPerUsd?: number,
): number {
  return usdToCredit(cost.amount, creditPerUsd);
}
