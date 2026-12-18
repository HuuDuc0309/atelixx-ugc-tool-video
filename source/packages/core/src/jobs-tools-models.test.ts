import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { AgentRunJobSchema, MediaVideoJobSchema } from './jobs.js';
import {
  GenerateVideoToolInputSchema,
  GenerateVideoToolInputShape,
  GenerateVideoToolOutputSchema,
} from './tools.js';
import { GenerationSchema, ProjectSchema, eventCounterId } from './models.js';
import {
  checkVideoParams,
  defineVideoModelInfo,
  isDurationAllowed,
  pricingKey,
  ProviderCostSchema,
  VideoPricingSchema,
} from './provider.js';

const UUID = '3b241101-e2bb-4255-8caf-4136c566a962';

describe('jobs', () => {
  it('AgentRunJobSchema', () => {
    expect(
      AgentRunJobSchema.safeParse({ runId: UUID, projectId: UUID, trigger: 'create' }).success,
    ).toBe(true);
    expect(
      AgentRunJobSchema.safeParse({ runId: UUID, projectId: UUID, trigger: 'edit' }).success,
    ).toBe(false);
    expect(
      AgentRunJobSchema.safeParse({ runId: 'x', projectId: UUID, trigger: 'create' }).success,
    ).toBe(false);
  });

  it('MediaVideoJobSchema', () => {
    expect(MediaVideoJobSchema.safeParse({ generationId: UUID }).success).toBe(true);
    expect(MediaVideoJobSchema.safeParse({ generationId: 'gen-1' }).success).toBe(false);
    expect(MediaVideoJobSchema.safeParse({}).success).toBe(false);
  });
});

describe('MCP tools', () => {
  it('generate_video input: shape and schema agree', () => {
    const fromShape = z.object(GenerateVideoToolInputShape);
    const input = { prompt: 'p', referenceImageIds: ['a'], aspectRatio: '9:16' };
    expect(fromShape.safeParse(input).success).toBe(true);
    expect(GenerateVideoToolInputSchema.safeParse(input).success).toBe(true);
    expect(
      GenerateVideoToolInputSchema.safeParse({ prompt: 'p', referenceImageIds: [] }).success,
    ).toBe(false);
    expect(
      GenerateVideoToolInputSchema.safeParse({
        prompt: 'p',
        referenceImageIds: ['a'],
        durationSec: 1.5,
      }).success,
    ).toBe(false);
  });

  it('generate_video output: ok or error', () => {
    expect(
      GenerateVideoToolOutputSchema.safeParse({ ok: true, videoUrl: 'u', durationSec: 8 }).success,
    ).toBe(true);
    expect(
      GenerateVideoToolOutputSchema.safeParse({ error: { code: 'TIMEOUT', message: 'Quá lâu' } })
        .success,
    ).toBe(true);
    expect(GenerateVideoToolOutputSchema.safeParse({ ok: false }).success).toBe(false);
  });
});

describe('models', () => {
  const now = new Date();
  it('ProjectSchema accepts a draft project document', () => {
    expect(
      ProjectSchema.safeParse({
        _id: UUID,
        title: 'Khuyến mãi – 17/12/2026',
        templateSlug: 'counter-promo',
        templateVersion: null,
        status: 'draft',
        inputValues: {},
        note: '',
        referenceImages: [],
        creditAccountId: 'default',
        activeRunId: null,
        createdAt: now,
        updatedAt: now,
        completedAt: null,
      }).success,
    ).toBe(true);
  });

  it('GenerationSchema rejects ISO strings for Date fields', () => {
    const gen = {
      _id: UUID,
      projectId: UUID,
      runId: UUID,
      templateSlug: 's',
      templateVersion: null,
      provider: 'gemini',
      model: 'm',
      agentModel: null,
      masterPrompt: 'p',
      referenceImageIds: ['a'],
      params: { durationSec: 8, aspectRatio: '9:16' },
      status: 'queued',
      error: null,
      estimatedCost: 800,
      actualCost: null,
      output: null,
      providerJobId: null,
      createdAt: now,
      startedAt: null,
      finishedAt: null,
    };
    expect(GenerationSchema.safeParse(gen).success).toBe(true);
    expect(GenerationSchema.safeParse({ ...gen, createdAt: now.toISOString() }).success).toBe(
      false,
    );
  });

  it('eventCounterId', () => {
    expect(eventCounterId('p')).toBe('events:p');
  });
});

describe('provider helpers', () => {
  const model = defineVideoModelInfo({
    provider: 'higgsfield',
    model: 'wan3',
    label: 'Wan 3',
    durations: [5, 10],
    aspectRatios: ['9:16'],
    maxRefImages: 6,
    minRefImages: 1,
  });
  it('isDurationAllowed handles list and range', () => {
    expect(isDurationAllowed([5, 10], 5)).toBe(true);
    expect(isDurationAllowed([5, 10], 6)).toBe(false);
    expect(isDurationAllowed({ min: 2, max: 30 }, 30)).toBe(true);
    expect(isDurationAllowed({ min: 2, max: 30 }, 1)).toBe(false);
  });
  it('checkVideoParams lists every problem', () => {
    expect(
      checkVideoParams(model, { durationSec: 5, aspectRatio: '9:16', refImageCount: 2 }),
    ).toEqual([]);
    expect(
      checkVideoParams(model, { durationSec: 7, aspectRatio: '16:9', refImageCount: 0 }),
    ).toHaveLength(3);
  });
  it('pricing', () => {
    expect(pricingKey('gemini', 'm')).toBe('gemini:m');
    expect(VideoPricingSchema.safeParse({ 'gemini:m': { perSec: 100 } }).success).toBe(true);
    expect(VideoPricingSchema.safeParse({ 'gemini:m': { perSec: -1 } }).success).toBe(false);
  });
  it('pricing accepts byResolution, with or without perSec, and needs at least one', () => {
    const ok = (entry: unknown) => VideoPricingSchema.safeParse({ 'tein:m': entry }).success;
    expect(ok({ byResolution: { '720p': 48, '1080p': 89 } })).toBe(true);
    expect(ok({ perSec: 89, byResolution: { '720p': 48 } })).toBe(true);
    expect(ok({})).toBe(false);
    expect(ok({ byResolution: { '720p': -1 } })).toBe(false);
  });
  it('checkVideoParams validates resolution only when the model lists resolutions', () => {
    const params = { durationSec: 5, aspectRatio: '9:16' as const, refImageCount: 1 };
    // defineVideoModelInfo leaves output.resolutions null -> any resolution passes
    expect(checkVideoParams(model, { ...params, resolution: '4k' })).toEqual([]);
    const listed = defineVideoModelInfo({
      provider: 'higgsfield',
      model: 'wan3',
      label: 'Wan 3',
      durations: [5, 10],
      aspectRatios: ['9:16'],
      maxRefImages: 6,
      minRefImages: 1,
      output: {
        durations: [5, 10],
        aspectRatios: ['9:16'],
        resolutions: ['720p', '1080p'],
        fps: null,
        audio: null,
        maxOutputs: null,
        notes: [],
      },
    });
    expect(checkVideoParams(listed, { ...params, resolution: '1080p' })).toEqual([]);
    expect(checkVideoParams(listed, params)).toEqual([]);
    expect(checkVideoParams(listed, { ...params, resolution: '4k' })[0]).toMatch(/resolution 4k/);
  });
  it('ProviderCostSchema accepts USD amounts only', () => {
    expect(ProviderCostSchema.safeParse({ amount: 0.5, currency: 'USD' }).success).toBe(true);
    expect(ProviderCostSchema.safeParse({ amount: -1, currency: 'USD' }).success).toBe(false);
    expect(ProviderCostSchema.safeParse({ amount: 1, currency: 'VND' }).success).toBe(false);
  });
});
