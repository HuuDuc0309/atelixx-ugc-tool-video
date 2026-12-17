// Video pricing from env VIDEO_PRICING (contracts/10-video-provider.md).
// estimateCost = perSec x durationSec (internal credit). No price -> 400 INVALID_PARAMS.
import {
  AppError,
  VideoPricingSchema,
  formatZodIssues,
  pricingKey,
  type VideoPricing,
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

/** Credit per second for `<provider>:<model>`, or null when the model has no price. */
export function getPricePerSec(
  provider: string,
  model: string,
  pricing: VideoPricing = loadVideoPricing(),
): number | null {
  return pricing[pricingKey(provider, model)]?.perSec ?? null;
}

export function hasPricing(
  provider: string,
  model: string,
  pricing: VideoPricing = loadVideoPricing(),
): boolean {
  return getPricePerSec(provider, model, pricing) !== null;
}

/**
 * perSec x durationSec. Throws AppError('INVALID_PARAMS') when the model has no price
 * or durationSec is not a positive integer.
 */
export function estimateCost(
  provider: string,
  model: string,
  durationSec: number,
  pricing: VideoPricing = loadVideoPricing(),
): number {
  if (!Number.isInteger(durationSec) || durationSec <= 0) {
    throw new AppError('INVALID_PARAMS', undefined, {
      errors: [`durationSec must be a positive integer (got ${durationSec})`],
    });
  }
  const perSec = getPricePerSec(provider, model, pricing);
  if (perSec === null) {
    throw new AppError('INVALID_PARAMS', 'Mẫu video này chưa sẵn sàng, vui lòng thử lại sau.', {
      errors: [`no VIDEO_PRICING entry for ${pricingKey(provider, model)}`],
    });
  }
  return perSec * durationSec;
}
