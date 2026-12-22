// Cost accounting in USD (T-922, contracts/10 + 14). Every AI/voice cost is converted to USD;
// credit = USD × CREDIT_PER_USD only at settlement time (api).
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

/** `{ videoUsd, voiceUsd, totalUsd }` with `totalUsd = round(videoUsd + voiceUsd)`. */
export function buildGenerationCosts(parts: { videoUsd: number; voiceUsd?: number }): GenerationCosts {
  const videoUsd = roundUsd(parts.videoUsd);
  const voiceUsd = roundUsd(parts.voiceUsd ?? 0);
  return { videoUsd, voiceUsd, totalUsd: roundUsd(videoUsd + voiceUsd) };
}
