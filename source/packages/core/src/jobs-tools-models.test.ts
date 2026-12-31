import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { AgentRunJobSchema, MediaVideoJobSchema } from './jobs.js';
import {
  GenerateVideoToolInputSchema,
  GenerateVideoToolInputShape,
  GenerateVideoToolOutputSchema,
  RunScriptInputSchema,
  RunScriptOutputSchema,
  WriteScratchInputSchema,
  WriteScratchOutputSchema,
} from './tools.js';
import {
  AGENT_ALLOWED_TOOLS,
  AGENT_DISALLOWED_TOOLS,
  SCRATCH_ALLOWED_EXTENSIONS,
  SCRIPT_MAX_ARGS,
} from './constants.js';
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

  it('generate_video output: accepted (T-920) parses as the accepted branch, not the legacy one', () => {
    const parsed = GenerateVideoToolOutputSchema.parse({ ok: true, accepted: true, jobId: 'job-1' });
    expect(parsed).toEqual({ ok: true, accepted: true, jobId: 'job-1' });
    expect(GenerateVideoToolOutputSchema.safeParse({ ok: true, accepted: true }).success).toBe(false);
    expect(GenerateVideoToolOutputSchema.safeParse({ ok: true, accepted: false, jobId: 'j' }).success).toBe(false);
  });
});

describe('script sandbox tools (T-918)', () => {
  it('run_script input: argv array with bounded size', () => {
    expect(RunScriptInputSchema.safeParse({ script: 'a/scripts/b.py' }).success).toBe(true);
    expect(RunScriptInputSchema.safeParse({ script: 'a/scripts/b.py', args: ['--n', '5'] }).success).toBe(true);
    expect(RunScriptInputSchema.safeParse({ script: '' }).success).toBe(false);
    expect(RunScriptInputSchema.safeParse({ script: 'x', args: 'a b' }).success).toBe(false);
    expect(RunScriptInputSchema.safeParse({ script: 'x', args: Array(SCRIPT_MAX_ARGS + 1).fill('a') }).success).toBe(false);
    expect(RunScriptInputSchema.safeParse({ script: 'x', args: ['a'.repeat(2001)] }).success).toBe(false);
  });

  it('run_script output: result (even non-zero exit) or error', () => {
    const base = { ok: false, exitCode: 2, stdout: '', stderr: 'e', truncated: false, durationMs: 5 };
    expect(RunScriptOutputSchema.safeParse(base).success).toBe(true);
    expect(RunScriptOutputSchema.safeParse({ ...base, exitCode: null }).success).toBe(true);
    expect(RunScriptOutputSchema.safeParse({ error: { code: 'TIMEOUT', message: 'slow' } }).success).toBe(true);
    expect(RunScriptOutputSchema.safeParse({ ok: true }).success).toBe(false);
  });

  it('write_scratch input/output', () => {
    expect(WriteScratchInputSchema.safeParse({ path: 'a.md', content: 'x' }).success).toBe(true);
    expect(WriteScratchInputSchema.safeParse({ path: 'a.md', content: 'x'.repeat(100_001) }).success).toBe(false);
    expect(WriteScratchInputSchema.safeParse({ path: '', content: 'x' }).success).toBe(false);
    expect(WriteScratchOutputSchema.safeParse({ ok: true, path: '/tmp/x/a.md', bytes: 1 }).success).toBe(true);
    expect(WriteScratchOutputSchema.safeParse({ error: { code: 'INVALID_PARAMS', message: 'no' } }).success).toBe(true);
  });

  it('keeps Bash/Write/Edit disallowed and only code-free file types writable', () => {
    for (const name of ['Bash', 'Write', 'Edit', 'WebFetch', 'WebSearch']) {
      expect(AGENT_DISALLOWED_TOOLS).toContain(name);
      expect(AGENT_ALLOWED_TOOLS).not.toContain(name);
    }
    expect(AGENT_ALLOWED_TOOLS).toEqual(expect.arrayContaining(['mcp__app__run_script', 'mcp__app__write_scratch']));
    for (const ext of ['.py', '.sh', '.js', '.exe']) expect(SCRATCH_ALLOWED_EXTENSIONS).not.toContain(ext);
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
    expect(VideoPricingSchema.safeParse({ 'gemini:m': { perSec: 0.1 } }).success).toBe(true);
    // T-955: prices are USD/s; a value on the old credit scale is refused.
    expect(VideoPricingSchema.safeParse({ 'gemini:m': { perSec: 100 } }).success).toBe(false);
    expect(VideoPricingSchema.safeParse({ 'gemini:m': { byResolution: { '480p': 1755 } } }).success).toBe(false);
    expect(VideoPricingSchema.safeParse({ 'gemini:m': { perSec: -1 } }).success).toBe(false);
  });
  it('pricing accepts byResolution, with or without perSec, and needs at least one', () => {
    const ok = (entry: unknown) => VideoPricingSchema.safeParse({ 'tein:m': entry }).success;
    expect(ok({ byResolution: { '720p': 0.048, '1080p': 0.089 } })).toBe(true);
    expect(ok({ perSec: 0.089, byResolution: { '720p': 0.048 } })).toBe(true);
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
