import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  AGENT_ALLOWED_TOOLS,
  AdminApiPaths,
  DEFAULT_ELEVENLABS_USD_PER_1K_CHARS,
  ELEVENLABS_DEFAULT_MODEL_ID,
  FIT_AUDIO_DEFAULTS,
  QUEUE_VOICE_GENERATE,
  VOICE_GENERATE_JOB_OPTIONS,
  QUEUE_VIDEO_COMPOSE,
  QUEUE_VIDEO_COMPOSE_RESULT,
  TOOL_GENERATE_VOICE,
  VIDEO_COMPOSE_MIX_DEFAULTS,
  VOICE_ID_PLACEHOLDER,
  VOICE_TEMPO_DEFAULT,
} from './constants.js';
import { buildGenerationCosts, GenerationCostsSchema, roundUsd } from './costs.js';
import {
  DebugRunStatusDtoSchema,
  GenerateVoiceReqSchema,
  GenerateVoiceResSchema,
  GenerationLogDtoSchema,
  ListVoicesResSchema,
} from './dto.js';
import { GenerationSchema, GenerationWarningSchema, VoiceClipSchema, Collections } from './models.js';
import {
  ComposeFitSchema,
  ComposeMixSchema,
  FitAppliedSchema,
  VideoComposeJobSchema,
  VideoComposeResultSchema,
  VoiceGenerateJobSchema,
} from './jobs.js';
import { TemplateSchema, toPublicTemplateDto, type TemplateJsonInput } from './template.js';
import {
  GenerateVoiceToolInputSchema,
  GenerateVoiceToolInputShape,
  GenerateVoiceToolOutputSchema,
} from './tools.js';
import {
  VoiceConfigSchema,
  VoiceDtoSchema,
  VoicePreviewReqSchema,
  VoiceSegmentSchema,
  composedVideoKey,
  pickVoiceModel,
  staticVoiceCostMultiplier,
  countVoiceCharacters,
  isVoicePlaceholder, resolveVoiceTempo,
  voiceClipKey,
  voiceCostUsd,
} from './voice.js';

const UUID = '3b241101-e2bb-4255-8caf-4136c566a962';
const UUID2 = '9d2f0c1e-5b6a-4c3d-8e7f-1a2b3c4d5e6f';
const now = new Date();

const baseTemplate = (): TemplateJsonInput => ({
  slug: 'ugc-me-va-be-v2',
  name: 'UGC V2 · Mẹ và bé (giọng đọc)',
  inputSchema: { textFields: [], imageSlots: [{ key: 'product', label: 'Ảnh', min: 1, max: 1 }] },
  video: { provider: 'tein', model: 'magi-2', params: { durationSec: 15 } },
});

describe('voice constants and tool name', () => {
  it('exposes names/defaults of contract 14', () => {
    expect(TOOL_GENERATE_VOICE).toBe('generate_voice');
    expect(QUEUE_VIDEO_COMPOSE).toBe('video.compose');
    expect(QUEUE_VIDEO_COMPOSE_RESULT).toBe('video.compose.result');
    expect(AGENT_ALLOWED_TOOLS).toContain('mcp__app__generate_voice');
    expect(DEFAULT_ELEVENLABS_USD_PER_1K_CHARS).toBe(0.22);
    expect(AdminApiPaths.debugVoice('r1')).toBe('/api/admin/debug/runs/r1/voice');
    expect(AdminApiPaths.debugRawVideo('r1')).toBe('/api/admin/debug/runs/r1/video?raw=1');
    expect(AdminApiPaths.voices).toBe('/api/admin/voices');
    expect(VIDEO_COMPOSE_MIX_DEFAULTS.duckedVideoVolume).toBeLessThan(VIDEO_COMPOSE_MIX_DEFAULTS.videoVolume);
    expect(FIT_AUDIO_DEFAULTS.maxTempo).toBe(1.5);
    expect(Collections.voiceClips).toBe('voice_clips');
  });
});

describe('generate_voice tool', () => {
  const ok = { segments: [{ text: 'Xin chào các mẹ', pauseAfterSec: 0.5 }, { text: 'Sữa này rất tốt' }] };

  it('input: 1-20 segments of 1-500 chars, pause 0-5s; shape and schema agree', () => {
    expect(GenerateVoiceToolInputSchema.safeParse(ok).success).toBe(true);
    expect(z.object(GenerateVoiceToolInputShape).safeParse(ok).success).toBe(true);
    expect(GenerateVoiceToolInputSchema.safeParse({ segments: [] }).success).toBe(false);
    expect(
      GenerateVoiceToolInputSchema.safeParse({ segments: Array.from({ length: 21 }, () => ({ text: 'a' })) }).success,
    ).toBe(false);
    expect(
      GenerateVoiceToolInputSchema.safeParse({ segments: Array.from({ length: 20 }, () => ({ text: 'a' })) }).success,
    ).toBe(true);
    expect(VoiceSegmentSchema.safeParse({ text: '' }).success).toBe(false);
    expect(VoiceSegmentSchema.safeParse({ text: 'a'.repeat(500) }).success).toBe(true);
    expect(VoiceSegmentSchema.safeParse({ text: 'a'.repeat(501) }).success).toBe(false);
    expect(VoiceSegmentSchema.safeParse({ text: 'a', pauseAfterSec: 5 }).success).toBe(true);
    expect(VoiceSegmentSchema.safeParse({ text: 'a', pauseAfterSec: 5.1 }).success).toBe(false);
    expect(VoiceSegmentSchema.safeParse({ text: 'a', pauseAfterSec: -1 }).success).toBe(false);
  });

  it('output: ok result or ToolError', () => {
    expect(
      GenerateVoiceToolOutputSchema.safeParse({ ok: true, audioId: UUID, durationSec: 12.3, characters: 240, costUsd: 0.05 })
        .success,
    ).toBe(true);
    expect(
      GenerateVoiceToolOutputSchema.safeParse({ ok: true, audioId: UUID, durationSec: null, characters: 1, costUsd: 0 }).success,
    ).toBe(true);
    expect(
      GenerateVoiceToolOutputSchema.safeParse({ error: { code: 'GENERATION_EXISTS', message: 'Đã có giọng đọc.' } }).success,
    ).toBe(true);
    expect(GenerateVoiceToolOutputSchema.safeParse({ ok: true, audioId: UUID }).success).toBe(false);
    // T-928: the real tool answers with the accepted branch only (no audio facts).
    expect(GenerateVoiceToolOutputSchema.safeParse({ ok: true, accepted: true, audioId: UUID }).success).toBe(true);
    const accepted = GenerateVoiceToolOutputSchema.parse({ ok: true, accepted: true, audioId: UUID });
    expect('durationSec' in accepted).toBe(false);
  });

  it('internal request/response', () => {
    expect(GenerateVoiceReqSchema.safeParse({ runId: UUID, projectId: UUID2, ...ok }).success).toBe(true);
    expect(GenerateVoiceReqSchema.safeParse({ runId: 'x', projectId: UUID2, ...ok }).success).toBe(false);
    expect(GenerateVoiceResSchema.safeParse({ audioId: UUID, accepted: true }).success).toBe(true);
    // The T-927 synchronous body is no longer a valid answer (no `accepted`).
    expect(
      GenerateVoiceResSchema.safeParse({ audioId: UUID, durationSec: 3, characters: 10, costUsd: 0.0022 }).success,
    ).toBe(false);
  });
});

describe('template.voice', () => {
  const voice = { provider: 'elevenlabs', voiceId: 'EXAVITQu4vr4xnSDxMaL', modelId: 'eleven_multilingual_v2', stability: 0.5, similarityBoost: 0.75, style: 0, speed: 1 };

  it('old templates (no voice) parse unchanged and have no voice', () => {
    const parsed = TemplateSchema.parse(baseTemplate());
    expect(parsed.voice).toBeUndefined();
    expect('voice' in parsed).toBe(false);
  });

  it('accepts a voice config; only provider + voiceId are required', () => {
    expect(TemplateSchema.safeParse({ ...baseTemplate(), voice }).success).toBe(true);
    expect(VoiceConfigSchema.safeParse({ provider: 'elevenlabs', voiceId: 'abc123' }).success).toBe(true);
    expect(VoiceConfigSchema.safeParse({ provider: 'elevenlabs' }).success).toBe(false);
    expect(VoiceConfigSchema.safeParse({ provider: 'google', voiceId: 'abc' }).success).toBe(false);
  });

  it('rejects out-of-range settings and voice ids that are unsafe in a URL path', () => {
    expect(VoiceConfigSchema.safeParse({ ...voice, stability: 1.1 }).success).toBe(false);
    expect(VoiceConfigSchema.safeParse({ ...voice, similarityBoost: -0.1 }).success).toBe(false);
    expect(VoiceConfigSchema.safeParse({ ...voice, speed: 0.5 }).success).toBe(false);
    expect(VoiceConfigSchema.safeParse({ ...voice, speed: 1.3 }).success).toBe(false);
    expect(VoiceConfigSchema.safeParse({ ...voice, voiceId: '../v1/user' }).success).toBe(false);
    expect(VoiceConfigSchema.safeParse({ ...voice, voiceId: '' }).success).toBe(false);
  });

  it('tempo (T-939): optional 1-1.5, 1.3 when missing, and the schema adds no key of its own', () => {
    const bare = VoiceConfigSchema.parse({ provider: 'elevenlabs', voiceId: 'abc123' });
    expect('tempo' in bare).toBe(false);
    expect(resolveVoiceTempo(bare)).toBe(1.3);
    expect(VOICE_TEMPO_DEFAULT).toBe(1.3);
    for (const tempo of [1, 1.15, 1.5]) expect(resolveVoiceTempo(VoiceConfigSchema.parse({ ...voice, tempo }))).toBe(tempo);
    for (const tempo of [0.99, 1.51, '1.3', Number.NaN]) expect(VoiceConfigSchema.safeParse({ ...voice, tempo }).success).toBe(false);
  });

  it('placeholder voiceId is schema-valid and detectable', () => {
    const v = VoiceConfigSchema.parse({ provider: 'elevenlabs', voiceId: VOICE_ID_PLACEHOLDER });
    expect(isVoicePlaceholder(v)).toBe(true);
    expect(isVoicePlaceholder({ voiceId: 'EXAVITQu4vr4xnSDxMaL' })).toBe(false);
  });

  it('never leaks into the public template dto', () => {
    const template = TemplateSchema.parse({ ...baseTemplate(), voice });
    expect(JSON.stringify(toPublicTemplateDto(template))).not.toContain('EXAVITQu4vr4xnSDxMaL');
  });
});

describe('video.compose queues', () => {
  const job = {
    generationId: UUID,
    runId: UUID2,
    projectId: UUID,
    videoKey: `projects/${UUID}/generations/${UUID}/video.mp4`,
    voiceKey: `projects/${UUID}/voice/${UUID2}.mp3`,
    outputKey: `projects/${UUID}/generations/${UUID}/composed.mp4`,
    mix: { ...VIDEO_COMPOSE_MIX_DEFAULTS },
    fit: { mode: 'trim-silence', maxDurationSec: 15.04 },
  };

  it('job payload', () => {
    expect(VideoComposeJobSchema.safeParse(job).success).toBe(true);
    expect(VideoComposeJobSchema.safeParse({ ...job, fit: { mode: 'speedup', maxDurationSec: 15 } }).success).toBe(false);
    expect(VideoComposeJobSchema.safeParse({ ...job, fit: { mode: 'trim-silence', maxDurationSec: 0 } }).success).toBe(false);
    expect(VideoComposeJobSchema.safeParse({ ...job, voiceKey: '' }).success).toBe(false);
    expect(VideoComposeJobSchema.safeParse({ ...job, generationId: 'g1' }).success).toBe(false);
    expect(ComposeMixSchema.safeParse({ videoVolume: 1, duckedVideoVolume: 0.3 }).success).toBe(false);
    expect(ComposeFitSchema.safeParse(job.fit).success).toBe(true);
  });

  it('job payload voiceTempo and fitApplied.voiceTempo (T-939)', () => {
    expect(VideoComposeJobSchema.parse(job)).not.toHaveProperty('voiceTempo');
    expect(VideoComposeJobSchema.parse({ ...job, voiceTempo: 1.3 }).voiceTempo).toBe(1.3);
    expect(VideoComposeJobSchema.safeParse({ ...job, voiceTempo: 0.9 }).success).toBe(false);
    expect(VideoComposeJobSchema.safeParse({ ...job, voiceTempo: 2 }).success).toBe(false);
    expect(FitAppliedSchema.parse({ removedSec: 0, gaps: 0, voiceTempo: 1.3 }).voiceTempo).toBe(1.3);
  });

  it('result payload: succeeded needs outputKey, failed needs error', () => {
    const base = { generationId: UUID, runId: UUID2 };
    expect(
      VideoComposeResultSchema.safeParse({
        ...base,
        status: 'succeeded',
        outputKey: job.outputKey,
        durationSec: 15,
        fitApplied: { removedSec: 1.2, gaps: 4 },
      }).success,
    ).toBe(true);
    expect(
      VideoComposeResultSchema.safeParse({
        ...base,
        status: 'succeeded',
        outputKey: job.outputKey,
        fitApplied: { removedSec: 1.2, gaps: 4, tempoApplied: 1.05, hardTrimmedSec: 0.3 },
      }).success,
    ).toBe(true);
    expect(VideoComposeResultSchema.safeParse({ ...base, status: 'succeeded' }).success).toBe(false);
    expect(
      VideoComposeResultSchema.safeParse({ ...base, status: 'failed', error: { code: 'COMPOSE_FAILED', message: 'ffmpeg exited 1' } })
        .success,
    ).toBe(true);
    expect(VideoComposeResultSchema.safeParse({ ...base, status: 'failed' }).success).toBe(false);
    expect(VideoComposeResultSchema.safeParse({ ...base, status: 'pending' }).success).toBe(false);
  });
});

describe('models: voice_clips and generation fields', () => {
  const clip = {
    _id: UUID,
    projectId: UUID2,
    runId: UUID,
    key: `projects/${UUID2}/voice/${UUID}.mp3`,
    mime: 'audio/mpeg',
    durationSec: 12.5,
    characters: 240,
    costUsd: 0.0528,
    voiceId: 'EXAVITQu4vr4xnSDxMaL',
    modelId: 'eleven_multilingual_v2',
    segments: [{ text: 'Xin chào', pauseAfterSec: 0.4 }],
    status: 'succeeded',
    createdAt: now,
  };

  it('VoiceClipSchema: succeeded and failed clips', () => {
    const parsed = VoiceClipSchema.parse(clip);
    expect(parsed.error).toBeNull();
    expect(parsed.stub).toBe(false);
    expect(
      VoiceClipSchema.safeParse({
        ...clip,
        status: 'failed',
        key: null,
        durationSec: null,
        costUsd: 0,
        error: { code: 'PROVIDER_ERROR', message: 'ElevenLabs 503' },
      }).success,
    ).toBe(true);
    expect(VoiceClipSchema.safeParse({ ...clip, status: 'queued' }).success).toBe(false);
    expect(VoiceClipSchema.safeParse({ ...clip, createdAt: now.toISOString() }).success).toBe(false);
  });

  const gen = {
    _id: UUID,
    projectId: UUID,
    runId: UUID,
    templateSlug: 's',
    templateVersion: null,
    provider: 'tein',
    model: 'magi-2',
    agentModel: null,
    masterPrompt: 'p',
    referenceImageIds: ['a'],
    params: { durationSec: 15, aspectRatio: '9:16' },
    status: 'succeeded',
    error: null,
    estimatedCost: 1000,
    actualCost: 900,
    output: { key: 'k', mime: 'video/mp4', durationSec: 15, sizeBytes: 10 },
    providerJobId: null,
    createdAt: now,
    startedAt: now,
    finishedAt: now,
  };

  it('pre-T-922 generations parse with no new fields', () => {
    const parsed = GenerationSchema.parse(gen);
    expect(parsed.costs).toBeUndefined();
    expect(parsed.warnings).toBeUndefined();
    expect(parsed.compose).toBeUndefined();
    expect(parsed.rawOutput).toBeUndefined();
  });

  it('accepts costs / warnings / compose / rawOutput', () => {
    const parsed = GenerationSchema.parse({
      ...gen,
      costs: { videoUsd: 1.2, voiceUsd: 0.05, totalUsd: 1.25 },
      warnings: [{ code: 'COMPOSE_FAILED', message: 'ffmpeg exited 1' }],
      compose: { status: 'succeeded', outputKey: 'composed', fitApplied: { removedSec: 1, gaps: 3 }, startedAt: now, finishedAt: now },
      rawOutput: { key: 'raw', mime: 'video/mp4', durationSec: 15, sizeBytes: 9 },
    });
    expect(parsed.compose?.status).toBe('succeeded');
    expect(parsed.rawOutput?.key).toBe('raw');
    expect(GenerationSchema.safeParse({ ...gen, compose: { status: 'running' } }).success).toBe(false);
    expect(GenerationSchema.safeParse({ ...gen, warnings: [{ code: 'OTHER', message: 'x' }] }).success).toBe(false);
    expect(GenerationSchema.safeParse({ ...gen, costs: { videoUsd: -1, voiceUsd: 0, totalUsd: 0 } }).success).toBe(false);
    expect(GenerationWarningSchema.safeParse({ code: 'VOICE_FAILED', message: 'm' }).success).toBe(true);
  });
});

describe('costs and voice helpers', () => {
  it('buildGenerationCosts sums in USD without float noise', () => {
    expect(buildGenerationCosts({ videoUsd: 0.1, voiceUsd: 0.2 })).toEqual({ videoUsd: 0.1, voiceUsd: 0.2, totalUsd: 0.3 });
    expect(buildGenerationCosts({ videoUsd: 1.335 })).toEqual({ videoUsd: 1.335, voiceUsd: 0, totalUsd: 1.335 });
    expect(GenerationCostsSchema.safeParse(buildGenerationCosts({ videoUsd: 2, voiceUsd: 0.5 })).success).toBe(true);
    expect(roundUsd(0.1 + 0.2)).toBe(0.3);
  });

  it('voiceCostUsd = characters × usdPer1kChars / 1000', () => {
    expect(voiceCostUsd(1000, 0.22)).toBe(0.22);
    expect(voiceCostUsd(240, 0.22)).toBe(0.0528);
    expect(voiceCostUsd(0, 0.22)).toBe(0);
    expect(voiceCostUsd(1, DEFAULT_ELEVENLABS_USD_PER_1K_CHARS)).toBe(0.00022);
  });

  it('voiceCostUsd multiplies by the model character_cost_multiplier (T-928)', () => {
    expect(voiceCostUsd(1000, 0.22, 0.5)).toBe(0.11);
    expect(voiceCostUsd(240, 0.22, 1)).toBe(0.0528);
    expect(voiceCostUsd(240, 0.22)).toBe(0.0528);
    expect(staticVoiceCostMultiplier('eleven_v4')).toBe(1);
    expect(staticVoiceCostMultiplier('eleven_v4_turbo')).toBe(0.5);
    expect(staticVoiceCostMultiplier('eleven_flash_v2_5')).toBe(0.5);
    expect(staticVoiceCostMultiplier('some_future_model')).toBe(1);
  });

  it('countVoiceCharacters counts code points of every segment', () => {
    expect(countVoiceCharacters([{ text: 'abc' }, { text: 'Xin chào' }])).toBe(3 + 8);
    expect(countVoiceCharacters([{ text: '😀a' }])).toBe(2);
    expect(countVoiceCharacters([])).toBe(0);
  });

  it('storage keys follow contract 03 and refuse unsafe segments', () => {
    expect(voiceClipKey('p1', 'a1')).toBe('projects/p1/voice/a1.mp3');
    expect(composedVideoKey('p1', 'g1')).toBe('projects/p1/generations/g1/composed.mp4');
    expect(() => voiceClipKey('../x', 'a1')).toThrow();
    expect(() => composedVideoKey('p1', 'g/1')).toThrow();
  });
});

describe('voice DTOs', () => {
  it('VoiceDto / ListVoicesRes', () => {
    expect(
      VoiceDtoSchema.safeParse({ voiceId: 'v1', name: 'Linh', labels: { gender: 'female' }, previewUrl: 'https://x/p.mp3' }).success,
    ).toBe(true);
    expect(VoiceDtoSchema.safeParse({ voiceId: 'v1', name: 'Linh', previewUrl: null }).success).toBe(true);
    expect(VoiceDtoSchema.safeParse({ voiceId: 'v1' }).success).toBe(false);
    expect(ListVoicesResSchema.safeParse({ voices: [{ voiceId: 'v1', name: 'Linh' }] }).success).toBe(true);
  });

  const status = {
    projectId: UUID,
    runId: UUID,
    videoUrl: null,
    projectStatus: 'completed',
    runStatus: 'completed',
    error: null,
    generation: null,
  };

  it('DebugRunStatusDto: pre-T-922 body still parses; new fields are optional', () => {
    expect(DebugRunStatusDtoSchema.safeParse(status).success).toBe(true);
    expect(
      DebugRunStatusDtoSchema.safeParse({
        ...status,
        voiceUrl: '/api/admin/debug/runs/r/voice',
        voice: {
          id: UUID,
          status: 'succeeded',
          durationSec: 12,
          characters: 100,
          costUsd: 0.022,
          voiceId: 'v1',
          modelId: 'eleven_multilingual_v2',
          segments: [{ text: 'a' }],
          error: null,
          stub: false,
        },
        generation: {
          id: UUID,
          status: 'succeeded',
          stub: false,
          provider: 'tein',
          model: 'magi-2',
          estimatedCost: 1,
          actualCost: 1,
          providerCost: null,
          videoUrl: '/v',
          error: null,
          rawVideoUrl: '/v?raw=1',
          costs: { videoUsd: 1, voiceUsd: 0.1, totalUsd: 1.1 },
          warnings: [{ code: 'VOICE_FAILED', message: 'x' }],
          compose: { status: 'failed', error: { code: 'COMPOSE_FAILED', message: 'x' } },
        },
      }).success,
    ).toBe(true);
  });

  it('GenerationLogDto accepts the new optional fields', () => {
    const log = {
      id: UUID,
      projectId: UUID,
      templateSlug: 's',
      templateVersion: null,
      provider: 'tein',
      model: 'magi-2',
      agentModel: null,
      masterPrompt: 'p',
      referenceImages: [],
      params: { durationSec: 15, aspectRatio: '9:16' },
      status: 'succeeded',
      error: null,
      estimatedCost: 1,
      actualCost: 1,
      videoUrl: null,
      createdAt: now.toISOString(),
      durationMs: 1,
    };
    expect(GenerationLogDtoSchema.safeParse(log).success).toBe(true);
    expect(
      GenerationLogDtoSchema.safeParse({
        ...log,
        costs: { videoUsd: 1, voiceUsd: 0, totalUsd: 1 },
        warnings: [],
        compose: { status: 'skipped' },
      }).success,
    ).toBe(true);
  });
});

describe('T-928: model choice, async job, preview request', () => {
  const defaultModelId = ELEVENLABS_DEFAULT_MODEL_ID;
  const viVerified = ['eleven_v4_eval', 'eleven_v4', 'eleven_v4_exp', 'eleven_v4_hq', 'eleven_v4_turbo', 'eleven_v4_turbo_exp'];
  const publicVi = ['eleven_v4', 'eleven_v4_turbo', 'eleven_v3', 'eleven_flash_v2_5'];

  it('the default model is eleven_v4 (eleven_multilingual_v2 has no Vietnamese)', () => {
    expect(ELEVENLABS_DEFAULT_MODEL_ID).toBe('eleven_v4');
  });

  it('template modelId wins, whatever the voice is verified with', () => {
    expect(pickVoiceModel({ templateModelId: 'eleven_v3', verifiedModels: viVerified, supportedModels: publicVi, defaultModelId })).toEqual({
      modelId: 'eleven_v3',
      source: 'template',
    });
  });

  it('then the voice verified model: eleven_v4, then eleven_v4_turbo, then any public one; _eval/_exp/_hq are ignored', () => {
    expect(pickVoiceModel({ verifiedModels: viVerified, supportedModels: publicVi, defaultModelId })).toEqual({
      modelId: 'eleven_v4',
      source: 'voice_verified',
    });
    expect(
      pickVoiceModel({ verifiedModels: ['eleven_v4_eval', 'eleven_v4_turbo'], supportedModels: publicVi, defaultModelId }),
    ).toEqual({ modelId: 'eleven_v4_turbo', source: 'voice_verified' });
    expect(
      pickVoiceModel({ verifiedModels: ['eleven_v4_eval', 'eleven_flash_v2_5', 'eleven_v3'], supportedModels: publicVi, defaultModelId }),
    ).toEqual({ modelId: 'eleven_flash_v2_5', source: 'voice_verified' });
  });

  it('falls back to the default model when nothing verified is usable', () => {
    expect(pickVoiceModel({ verifiedModels: [], supportedModels: publicVi, defaultModelId })).toEqual({
      modelId: 'eleven_v4',
      source: 'default',
    });
    expect(pickVoiceModel({ verifiedModels: ['eleven_v4_eval', 'eleven_v4_hq'], supportedModels: publicVi, defaultModelId: 'eleven_v4' })).toEqual({
      modelId: 'eleven_v4',
      source: 'default',
    });
    expect(pickVoiceModel({ defaultModelId: 'eleven_v3' })).toEqual({ modelId: 'eleven_v3', source: 'default' });
    // Without a public model list the verified list is trusted as is.
    expect(pickVoiceModel({ verifiedModels: ['eleven_v4_turbo'], defaultModelId })).toEqual({
      modelId: 'eleven_v4_turbo',
      source: 'voice_verified',
    });
  });

  it('voice.generate job + options (one attempt)', () => {
    expect(QUEUE_VOICE_GENERATE).toBe('voice.generate');
    expect(VOICE_GENERATE_JOB_OPTIONS.attempts).toBe(1);
    const job = { audioId: UUID, runId: UUID, projectId: UUID2, voice: { provider: 'elevenlabs', voiceId: 'abc123' } };
    expect(VoiceGenerateJobSchema.safeParse(job).success).toBe(true);
    expect(VoiceGenerateJobSchema.safeParse({ ...job, voice: undefined }).success).toBe(false);
  });

  it('voice clips may be pending', () => {
    const clip = {
      _id: UUID,
      projectId: UUID2,
      runId: UUID,
      key: null,
      mime: 'audio/mpeg',
      durationSec: null,
      characters: 12,
      costUsd: 0,
      voiceId: 'abc123',
      modelId: 'eleven_v4',
      segments: [{ text: 'Xin chào' }],
      status: 'pending',
      createdAt: now,
    };
    expect(VoiceClipSchema.safeParse(clip).success).toBe(true);
  });

  it('preview request: text is at most 120 characters', () => {
    const voice = { provider: 'elevenlabs', voiceId: 'abc123' };
    expect(VoicePreviewReqSchema.safeParse({ voice }).success).toBe(true);
    expect(VoicePreviewReqSchema.safeParse({ voice, text: 'x'.repeat(120) }).success).toBe(true);
    expect(VoicePreviewReqSchema.safeParse({ voice, text: 'x'.repeat(121) }).success).toBe(false);
    expect(VoicePreviewReqSchema.safeParse({ voice, text: '   ' }).success).toBe(false);
  });

  it('voice list carries verified models and the Vietnamese-capable model list', () => {
    expect(
      ListVoicesResSchema.safeParse({
        voices: [{ voiceId: 'abc', name: 'Cuong', verifiedModels: ['eleven_v4'], suggestedModelId: 'eleven_v4' }],
        models: [{ modelId: 'eleven_v4', name: 'Eleven v4', languages: ['vi'], costMultiplier: 1 }],
        defaultModelId: 'eleven_v4',
      }).success,
    ).toBe(true);
    expect(ListVoicesResSchema.safeParse({ voices: [] }).success).toBe(true);
  });
});
