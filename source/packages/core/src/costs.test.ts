// T-955 regression: one credit is one VND, so a credit amount must never be shown as USD.
import { describe, expect, it } from 'vitest';
import { creditToUsd, displayGenerationCosts, generationCostsUsd, usdToCredit } from './costs.js';

const record = {
  provider: 'rapidstory',
  estimatedCost: 26_325,
  actualCost: 26_432.055,
  providerCost: null,
  // As written before T-955: the VND amount divided by 1000.
  costs: { videoUsd: 26.432055, voiceUsd: 0.07018, totalUsd: 26.502235 },
};

describe('credit (VND) <-> USD', () => {
  it('converts with the VND per USD rate', () => {
    expect(creditToUsd(26_432.055)).toBe(1.016618);
    expect(usdToCredit(0.07018)).toBe(1824.68);
  });

  it('re-derives a record written with the old rate and keeps the voice cost', () => {
    expect(displayGenerationCosts(record)).toEqual({ videoUsd: 1.016618, voiceUsd: 0.07018, totalUsd: 1.086798 });
  });

  it('keeps records that already hold real USD', () => {
    const current = { ...record, costs: { videoUsd: 1.016618, voiceUsd: 0.07018, totalUsd: 1.086798 } };
    expect(displayGenerationCosts(current)).toBe(current.costs);
    const reported = { ...record, providerCost: { amount: 26.432055 } };
    expect(displayGenerationCosts(reported)).toBe(record.costs);
    const voiceOnly = { ...record, costs: { videoUsd: 0, voiceUsd: 0.07018, totalUsd: 0.07018 } };
    expect(displayGenerationCosts(voiceOnly)).toBe(voiceOnly.costs);
  });

  it('keeps the USD of an old record of a model that was priced at 1000 credit = 1 USD', () => {
    const old = {
      provider: 'gemini',
      estimatedCost: 800,
      actualCost: 800,
      providerCost: null,
      costs: { videoUsd: 0.8, voiceUsd: 0, totalUsd: 0.8 },
    };
    expect(displayGenerationCosts(old)).toBe(old.costs);
    expect(generationCostsUsd(old)).toEqual({ estimatedCostUsd: 0.8, actualCostUsd: 0.8 });
    const reported = { ...old, costs: undefined, actualCost: 720, providerCost: { amount: 0.72 } };
    expect(generationCostsUsd(reported)).toEqual({ estimatedCostUsd: 0.8, actualCostUsd: 0.72 });
  });

  it('converts credit amounts to USD for the admin app', () => {
    expect(generationCostsUsd(record)).toEqual({ estimatedCostUsd: 1.0125, actualCostUsd: 1.016618 });
    const running = { provider: 'gemini', estimatedCost: 20_800, actualCost: null };
    expect(generationCostsUsd(running)).toEqual({ estimatedCostUsd: 0.8, actualCostUsd: null });
    expect(generationCostsUsd({ ...running, actualCost: 0 })).toEqual({ estimatedCostUsd: 0.8, actualCostUsd: 0 });
  });
});
