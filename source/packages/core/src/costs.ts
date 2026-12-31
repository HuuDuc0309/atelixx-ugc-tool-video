// Cost accounting in USD (T-922, contracts/10 + 14). Every AI/voice cost is converted to USD;
// credit = USD × CREDIT_PER_USD only at settlement time (api).
import { DEFAULT_CREDIT_PER_USD } from './constants.js';
import { z } from 'zod';

const UsdSchema = z.number().finite().nonnegative();

/**
 * `generations.costs`: what one generation really cost, in USD. `videoUsd` = the provider's
 * reported cost (or the api's estimate when the provider reports none), `voiceUsd` = ElevenLabs
 * (0 when the template has no voice), `totalUsd` = their sum (rounded to 6 decimals).
 */
export const GenerationCostsSchema = z.object({
  videoUsd: UsdSchema,
  voiceUsd: UsdSchema,
  totalUsd: UsdSchema,
});
export type GenerationCosts = z.infer<typeof GenerationCostsSchema>;

/** Round a USD amount to 6 decimals (drops float noise, same precision the credit math uses). */
export function roundUsd(amount: number): number {
  return Math.round(amount * 1_000_000) / 1_000_000;
}

/** Convert internal wallet units (1 credit = 1 VND) to USD for an admin cost breakdown. */
export function creditToUsd(credit: number, vndPerUsd: number = DEFAULT_CREDIT_PER_USD): number {
  return roundUsd(credit / vndPerUsd);
}

/** Convert a USD provider/voice cost to internal wallet units (1 credit = 1 VND). */
export function usdToCredit(usd: number, vndPerUsd: number = DEFAULT_CREDIT_PER_USD): number {
  return Math.round(usd * vndPerUsd * 1_000_000) / 1_000_000;
}

/** `{ videoUsd, voiceUsd, totalUsd }` with `totalUsd = round(videoUsd + voiceUsd)`. */
export function buildGenerationCosts(parts: { videoUsd: number; voiceUsd?: number }): GenerationCosts {
  const videoUsd = roundUsd(parts.videoUsd);
  const voiceUsd = roundUsd(parts.voiceUsd ?? 0);
  return { videoUsd, voiceUsd, totalUsd: roundUsd(videoUsd + voiceUsd) };
}

/**
 * Before T-955 RapidStory was priced in VND while every other model was priced at 1000 credit = 1 USD.
 */
const LEGACY_CREDIT_PER_USD = 1000;
const VND_PRICED_PROVIDER = 'rapidstory';

/** The stored fields of a generation that carry money (credit, except `costs` and `providerCost`). */
type GenerationMoney = {
  provider: string;
  costs?: GenerationCosts | undefined;
  providerCost?: { amount: number } | null | undefined;
  estimatedCost: number;
  actualCost: number | null;
};

/** `costs.videoUsd` was saved as `credit / 1000` (an estimate converted before T-955). */
function hasLegacyVideoUsd({ costs, providerCost, actualCost, estimatedCost }: GenerationMoney): boolean {
  if (!costs || providerCost || costs.videoUsd <= 0) return false;
  return costs.videoUsd === roundUsd((actualCost ?? estimatedCost) / LEGACY_CREDIT_PER_USD);
}

/**
 * Stored `generations.costs` as they must be shown. Before T-955 an estimated video cost was saved as
 * `credit / 1000`. For RapidStory that credit was VND, so the record is re-derived from the credit; for
 * the other models it really was USD and is kept, as are provider-reported and voice costs.
 */
export function displayGenerationCosts(
  generation: GenerationMoney,
  vndPerUsd: number = DEFAULT_CREDIT_PER_USD,
): GenerationCosts | undefined {
  const { costs } = generation;
  if (!costs || generation.provider !== VND_PRICED_PROVIDER || !hasLegacyVideoUsd(generation)) return costs;
  const credit = generation.actualCost ?? generation.estimatedCost;
  return buildGenerationCosts({ videoUsd: creditToUsd(credit, vndPerUsd), voiceUsd: costs.voiceUsd });
}

/**
 * USD view of a generation's credit amounts for the admin app. A record that shows it was priced on the
 * old 1000 credit = 1 USD scale is converted with that scale; one without such evidence (no provider cost
 * and no `costs`) cannot be told apart and uses the current rate.
 */
export function generationCostsUsd(
  generation: GenerationMoney,
  vndPerUsd: number = DEFAULT_CREDIT_PER_USD,
): { estimatedCostUsd: number; actualCostUsd: number | null } {
  const { provider, providerCost, actualCost, estimatedCost } = generation;
  const legacyReported =
    !!providerCost &&
    actualCost !== null &&
    roundUsd(actualCost / LEGACY_CREDIT_PER_USD) === roundUsd(providerCost.amount);
  const legacy = provider !== VND_PRICED_PROVIDER && (legacyReported || hasLegacyVideoUsd(generation));
  const rate = legacy ? LEGACY_CREDIT_PER_USD : vndPerUsd;
  let actualCostUsd: number | null = null;
  if (actualCost !== null) {
    // The recorded USD (provider report, else `costs`) wins over converting the credit again.
    const recorded = providerCost?.amount ?? displayGenerationCosts(generation, vndPerUsd)?.videoUsd;
    actualCostUsd = actualCost > 0 && recorded ? roundUsd(recorded) : creditToUsd(actualCost, rate);
  }
  return { estimatedCostUsd: creditToUsd(estimatedCost, rate), actualCostUsd };
}
