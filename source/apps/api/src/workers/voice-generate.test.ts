import { UnrecoverableError } from 'bullmq';
import { describe, expect, it, vi } from 'vitest';
import { enqueueVoiceGenerate, runVoiceGenerateJob } from './voice-generate.js';

const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
const job = {
  audioId: '11111111-1111-4111-8111-111111111111',
  runId: '22222222-2222-4222-8222-222222222222',
  projectId: '33333333-3333-4333-8333-333333333333',
  voice: { provider: 'elevenlabs' as const, voiceId: 'oDwTDN34TJi6YiaJ8uzb' },
};

describe('runVoiceGenerateJob (T-928)', () => {
  it('validates the payload and hands it to the voice service', async () => {
    const processJob = vi.fn(async () => ({ status: 'succeeded' as const, audioId: job.audioId }));
    await expect(runVoiceGenerateJob(job, { voice: { processJob }, logger })).resolves.toEqual({ status: 'succeeded', audioId: job.audioId });
    expect(processJob).toHaveBeenCalledWith(job);
  });

  it('drops a malformed payload without retrying (UnrecoverableError, service untouched)', async () => {
    const processJob = vi.fn();
    for (const bad of [null, {}, { ...job, voice: undefined }, { ...job, audioId: '' }, { ...job, voice: { provider: 'x' } }]) {
      await expect(runVoiceGenerateJob(bad, { voice: { processJob }, logger })).rejects.toBeInstanceOf(UnrecoverableError);
    }
    expect(processJob).not.toHaveBeenCalled();
  });

  it('an unexpected error of the service is rethrown (the job fails; attempts is 1, so no second paid call)', async () => {
    const processJob = vi.fn(async () => {
      throw new Error('mongo down');
    });
    await expect(runVoiceGenerateJob(job, { voice: { processJob }, logger })).rejects.toThrow('mongo down');
  });
});

describe('voice.generate producer', () => {
  it('enqueues with jobId = audioId and ONE attempt (the adapter does the retrying)', async () => {
    const add = vi.fn(async () => undefined);
    await enqueueVoiceGenerate({ add } as never, job);
    expect(add).toHaveBeenCalledWith('voice.generate', job, expect.objectContaining({ jobId: job.audioId, attempts: 1 }));
  });
});
