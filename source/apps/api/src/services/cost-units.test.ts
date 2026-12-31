// T-955 regression: generation costs and the voice charge with the default rate (1 credit = 1 VND).
import { describe, expect, it } from 'vitest';
import { createWorld } from './compose-harness.test-util.js';

describe('cost units of a voice-over run', () => {
  it('records USD = VND / FX and charges the voice in VND', async () => {
    const w = createWorld();
    w.deps.creditPerUsd = undefined; // the default rate
    w.voiceClip({ costUsd: 0.07018, characters: 319 });
    const video = w.videoSucceeded(null);
    w.generation.actualCost = 26_432.055;
    const service = w.service();
    await service.onVideoSucceeded({ ...video, actualCost: 26_432.055 });
    w.objects.set(w.composedKey, 10);
    await service.handleResult({
      generationId: w.generation._id,
      runId: w.run._id,
      status: 'succeeded',
      outputKey: w.composedKey,
    });

    expect(w.generation.costs).toEqual({ videoUsd: 1.016618, voiceUsd: 0.07018, totalUsd: 1.086798 });
    expect(w.charges).toEqual([{ amount: 1824.68, note: 'voice-over' }]);
  });
});
