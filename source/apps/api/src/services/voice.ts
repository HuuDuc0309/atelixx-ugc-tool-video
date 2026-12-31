// Voice-over service (T-923, async since T-928, contracts/14-voice-and-video-service.md): the only place
// that talks to ElevenLabs. Jobs, all behind api routes / the `voice.generate` worker:
//   - `generateVoice`  POST /internal/voice   (agent tool `generate_voice`): validates, stores a `pending`
//                      clip, enqueues `voice.generate` and answers `{ audioId, accepted }` AT ONCE
//   - `processJob`     the `voice.generate` worker: resolves the model, calls ElevenLabs, stores the mp3,
//                      settles the clip (`succeeded|failed`) and wakes the voice + video join
//   - `listVoices`     GET  /api/admin/voices   (template editor; cached a few minutes)
//   - `resolveVoice`   GET  /api/admin/voices/:voiceId (the model the editor should auto-fill)
//   - `previewVoice`   POST /api/admin/voices/preview ("Nghe thử đúng cấu hình": the REAL synthesis path)
//   - `getDebugVoice`  GET  /api/admin/debug/runs/:runId/voice (mp3 of a debug run)
// Check order of `generateVoice` (nothing is spent in any of them):
//   schema + blank text (400) → run running & matching project (409) → template has `voice` (400) →
//   voiceId is not the placeholder (422) → no clip for this run yet (409) → provider configured (502) →
//   pending clip row (unique runId) → enqueue (a queue failure fails the clip, 500).
// A clip that failed is stored as `failed` for audit and keeps the run's single slot (unique `runId`).
// Nothing here touches generations/credit: the compose service joins the clip with the video.
import { randomUUID } from 'node:crypto';
import {
  AppError,
  GenerateVoiceReqSchema,
  GenerateVoiceResSchema,
  ListVoicesResSchema,
  VOICE_GENERATE_TIMEOUT_MS,
  VOICE_MIME,
  VOICE_PREVIEW_DEFAULT_TEXT,
  VOICE_PREVIEW_PER_MIN,
  VoiceGenerateJobSchema,
  VoicePreviewReqSchema,
  VoiceResolutionDtoSchema,
  countVoiceCharacters,
  isVoicePlaceholder,
  pickVoiceModel,
  resolveVoiceTempo,
  staticVoiceCostMultiplier,
  voiceCostUsd,
  type ErrorCode,
  type GenerateVoiceRes,
  type ListVoicesRes,
  type VoiceClip,
  type VoiceConfig,
  type VoiceGenerateJob,
  type VoiceProvider,
  type VoiceResolutionDto,
  type VoiceSegment,
} from '@ugc/core';
import type { Repositories } from '@ugc/db';
import { ElevenLabsVoiceProvider, isProviderError, synthesizeStubVoice } from '@ugc/providers';
import { keys, type Storage } from '@ugc/shared';
import type { ApiConfig } from '../config.js';
import type { DebugStepWriter } from '../workers/media-video.js';
import type { Workspace } from '../workspace/index.js';
import { createVoiceResolver, type ResolvedVoice } from './voice-resolver.js';

/** Admin voice list cache. Voices change rarely; the dropdown must not hit ElevenLabs on every open. */
export const VOICE_LIST_CACHE_MS = 5 * 60_000;

const NOT_CONFIGURED =
  'Chưa cấu hình giọng đọc (thiếu ELEVENLABS_API_KEY trên api). Có thể nhập voiceId thủ công.';
const SYNTH_FAILED = 'Tạo giọng đọc không thành công, vui lòng thử lại sau.';
const QUEUE_FAILED = 'Không đưa được việc tạo giọng đọc vào hàng đợi, vui lòng thử lại sau.';

export type VoiceServiceDeps = {
  repos: Pick<Repositories, 'projects' | 'runs' | 'voiceClips'>;
  workspace: Pick<Workspace, 'getTemplate'>;
  storage: Pick<Storage, 'putObject' | 'statObject'>;
  provider: Pick<VoiceProvider<Buffer>, 'isConfigured' | 'listVoices' | 'synthesize' | 'getVoiceDetail' | 'listModels'>;
  /** `ELEVENLABS_USD_PER_1K_CHARS`. */
  usdPer1kChars: number;
  /** `ELEVENLABS_DEFAULT_MODEL` (`eleven_v4`): the last resort of the model choice. */
  defaultModelId: string;
  /** `ELEVENLABS_LANGUAGE_CODE` (default `vi`; `off` = never send `language_code`). */
  languageCode?: string | undefined;
  /** Producer of `voice.generate`. Absent = `generateVoice` cannot accept (admin-only service instances). */
  enqueueVoice?: (job: VoiceGenerateJob) => Promise<void>;
  /** `VOICE_GENERATE_TIMEOUT_MS`: a pending clip is failed after this; also aborts the worker's provider call. */
  generateTimeoutMs?: number;
  /** Admin previews allowed per minute (default VOICE_PREVIEW_PER_MIN). */
  previewPerMin?: number;
  /** Admin debug timeline (`voice_*` steps), only written for a debug project. */
  debugStep?: DebugStepWriter;
  /**
   * Called after a clip is SETTLED (succeeded or failed) so the voice + video join can run when the video
   * was already waiting. Must not throw (the compose service never does).
   */
  onClipSettled?: (runId: string) => Promise<void>;
  logger: {
    warn(fields: Record<string, unknown>, message: string): void;
    error(fields: Record<string, unknown>, message: string): void;
  };
  /** Test hooks. */
  newId?: () => string;
  now?: () => number;
  cacheMs?: number;
};

/** Outcome of one `voice.generate` job (tests / logs). */
export type VoiceJobOutcome =
  | { status: 'succeeded' | 'failed'; audioId: string }
  /** Nothing done: unknown clip, already settled (duplicate delivery / timed out meanwhile). */
  | { status: 'skipped'; audioId: string; reason: string };

export type VoicePreviewResult = { data: Buffer; mime: string; modelId: string; characters: number };

export type VoiceService = {
  /** contract 06 `POST /internal/voice`: accept + enqueue, answer at once. */
  generateVoice(body: unknown): Promise<GenerateVoiceRes>;
  /** The `voice.generate` worker body. Never throws for a provider/storage problem (the clip fails instead). */
  processJob(data: unknown): Promise<VoiceJobOutcome>;
  /** `GET /api/admin/voices`. */
  listVoices(): Promise<ListVoicesRes>;
  /** `GET /api/admin/voices/:voiceId`. */
  resolveVoice(voiceId: string): Promise<VoiceResolutionDto>;
  /** `POST /api/admin/voices/preview`. */
  previewVoice(body: unknown): Promise<VoicePreviewResult>;
  /** `GET /api/admin/debug/runs/:runId/voice` → the stored object (404 unless a succeeded debug clip). */
  getDebugVoice(runId: string): Promise<{ key: string; mime: string; size: number }>;
};

/** The adapter for the parsed api config (key optional: without it the feature reports "not configured"). */
export function createVoiceProvider(
  config: Pick<ApiConfig, 'ELEVENLABS_API_KEY' | 'ELEVENLABS_MAX_RETRIES' | 'ELEVENLABS_DEFAULT_MODEL'>,
): ElevenLabsVoiceProvider {
  return new ElevenLabsVoiceProvider({
    apiKey: config.ELEVENLABS_API_KEY,
    maxRetries: config.ELEVENLABS_MAX_RETRIES,
    defaultModelId: config.ELEVENLABS_DEFAULT_MODEL,
  });
}

/** Provider failure → the standard code the agent/admin sees (TIMEOUT or PROVIDER_ERROR). */
function failureCode(err: unknown): ErrorCode {
  if (err instanceof AppError) return err.code;
  if (isProviderError(err) && err.code === 'TIMEOUT') return 'TIMEOUT';
  return 'PROVIDER_ERROR';
}

export function createVoiceService(deps: VoiceServiceDeps): VoiceService {
  const { repos, workspace, storage, provider, logger } = deps;
  const newId = deps.newId ?? randomUUID;
  const now = deps.now ?? Date.now;
  const cacheMs = deps.cacheMs ?? VOICE_LIST_CACHE_MS;
  const generateTimeoutMs = deps.generateTimeoutMs ?? VOICE_GENERATE_TIMEOUT_MS;
  const previewPerMin = deps.previewPerMin ?? VOICE_PREVIEW_PER_MIN;
  const resolver = createVoiceResolver({
    provider,
    defaultModelId: deps.defaultModelId,
    languageCode: deps.languageCode,
    logger,
    now,
  });
  let cache: { at: number; value: ListVoicesRes } | null = null;
  let pendingList: Promise<ListVoicesRes> | null = null;
  const previewAt: number[] = [];

  async function step(
    debug: boolean,
    projectId: string,
    runId: string,
    name: string,
    output: unknown,
  ): Promise<void> {
    if (debug && deps.debugStep) await deps.debugStep({ projectId, runId, name, output });
  }

  /** What the debug timeline shows about the request that was (or will be) sent. */
  function requestFacts(resolved: ResolvedVoice): Record<string, unknown> {
    return {
      voiceId: resolved.voice.voiceId,
      modelId: resolved.modelId,
      modelSource: resolved.modelSource,
      verifiedModels: resolved.verifiedModels,
      languageCode: resolved.languageCode ?? null,
      // [] = no `voice_settings` sent: the voice's saved settings apply.
      voiceSettingsSent: resolved.overriddenSettings,
      costMultiplier: resolved.costMultiplier,
    };
  }

  // --- POST /internal/voice (accept + enqueue) ---------------------------------------------------

  async function generateVoice(body: unknown): Promise<GenerateVoiceRes> {
    const req = GenerateVoiceReqSchema.parse(body ?? {});
    const segments: VoiceSegment[] = req.segments.map((segment) => ({ ...segment, text: segment.text.trim() }));
    const blank = segments.flatMap((segment, index) => (segment.text === '' ? [index] : []));
    if (blank.length > 0) {
      throw new AppError('INVALID_PARAMS', 'Mỗi đoạn lời thoại phải có chữ, hãy bỏ đoạn trống rồi gọi lại generate_voice.', {
        errors: blank.map((index) => `segments[${index}].text is blank`),
      });
    }

    // --- run must be running and belong to this project -------------------------------
    const run = await repos.runs.get(req.runId);
    if (!run || run.status !== 'running' || run.projectId !== req.projectId) {
      throw new AppError('RUN_NOT_ACTIVE');
    }
    const project = await repos.projects.getOrThrow(req.projectId);
    const debug = project.debug === true;
    // Stub = debug-only shortcut (project.stub is only ever set on a debug project): no ElevenLabs call.
    const stub = debug && project.stub === true;

    // --- the template decides the voice; the agent never picks it ---------------------
    const template = await workspace.getTemplate(project.templateSlug);
    const voice = template.voice;
    if (!voice) {
      throw new AppError('INVALID_PARAMS', 'Mẫu này không dùng giọng đọc, đừng gọi generate_voice.', {
        errors: [`template ${template.slug} has no voice config`],
      });
    }
    if (isVoicePlaceholder(voice)) {
      throw new AppError('TEMPLATE_INVALID', 'Mẫu chưa chọn giọng đọc, nhờ admin chọn giọng trong mẫu.', {
        errors: [`template ${template.slug}: voice.voiceId is still the placeholder`],
      });
    }
    const characters = countVoiceCharacters(segments);

    // --- one clip per run (persisted guard; the unique `runId` index is the final word) --
    if (await repos.voiceClips.getByRunId(run._id)) throw new AppError('GENERATION_EXISTS');

    const audioId = newId();
    // The model really used is only known when the worker resolves it (voice lookup): until then the clip
    // records the template's choice or the default, and `settle` overwrites it.
    const base = {
      projectId: project._id,
      runId: run._id,
      mime: VOICE_MIME,
      voiceId: voice.voiceId,
      modelId: voice.modelId ?? deps.defaultModelId,
      // T-939: the speed the script was written for travels with the clip to the compose job.
      tempo: resolveVoiceTempo(voice),
      segments,
      characters,
      stub,
    };
    const failNow = async (code: ErrorCode, message: string, cause: unknown): Promise<never> => {
      try {
        await repos.voiceClips.insert({
          ...base,
          _id: audioId,
          key: null,
          durationSec: null,
          costUsd: 0,
          status: 'failed',
          error: { code, message },
        });
      } catch (insertErr) {
        // A lost audit row must not hide the real failure.
        logger.warn({ runId: run._id, err: insertErr }, 'could not store the failed voice clip');
      }
      await step(debug, project._id, run._id, 'voice_failed', { code, message, characters });
      await deps.onClipSettled?.(run._id);
      throw new AppError(code, message, { cause });
    };

    if (!stub && !provider.isConfigured()) {
      return failNow('PROVIDER_ERROR', NOT_CONFIGURED, new Error('ELEVENLABS_API_KEY is not set'));
    }
    if (!deps.enqueueVoice) {
      return failNow('INTERNAL', QUEUE_FAILED, new Error('voice.generate producer is not wired'));
    }

    // The row first (it also takes the run's slot), then the job: a job can never exist without its clip.
    await repos.voiceClips.insert({
      ...base,
      _id: audioId,
      key: null,
      durationSec: null,
      costUsd: 0,
      status: 'pending',
    });
    const job = VoiceGenerateJobSchema.parse({ audioId, runId: run._id, projectId: project._id, voice });
    try {
      await deps.enqueueVoice(job);
    } catch (err) {
      logger.error({ runId: run._id, projectId: project._id, audioId, err }, 'could not enqueue voice.generate');
      const settled = await repos.voiceClips.settle(audioId, {
        status: 'failed',
        key: null,
        durationSec: null,
        costUsd: 0,
        error: { code: 'INTERNAL', message: QUEUE_FAILED },
      });
      if (settled) {
        await step(debug, project._id, run._id, 'voice_failed', { code: 'INTERNAL', message: QUEUE_FAILED, characters });
        await deps.onClipSettled?.(run._id);
      }
      throw new AppError('INTERNAL', QUEUE_FAILED, { cause: err });
    }
    await step(debug, project._id, run._id, 'voice_queued', {
      audioId,
      segments: segments.length,
      characters,
      voiceId: voice.voiceId,
      templateModelId: voice.modelId ?? null,
      stub,
    });
    return GenerateVoiceResSchema.parse({ audioId, accepted: true });
  }

  // --- the voice.generate worker ----------------------------------------------------------------

  async function processJob(data: unknown): Promise<VoiceJobOutcome> {
    const job = VoiceGenerateJobSchema.parse(data);
    const clip = await repos.voiceClips.get(job.audioId);
    if (!clip) {
      logger.warn({ audioId: job.audioId, runId: job.runId }, 'voice.generate job without a clip row, dropped');
      return { status: 'skipped', audioId: job.audioId, reason: 'unknown clip' };
    }
    if (clip.status !== 'pending') {
      // A duplicate delivery, or the join/watchdog timed the clip out while it waited in the queue.
      return { status: 'skipped', audioId: job.audioId, reason: `clip is ${clip.status}` };
    }
    const project = await repos.projects.get(clip.projectId);
    const debug = project?.debug === true;
    // The stub flag comes from the stored clip (written from the debug project), never from the job.
    const stub = clip.stub;

    const settleFailed = async (code: ErrorCode, message: string): Promise<VoiceJobOutcome> => {
      const settled = await repos.voiceClips.settle(clip._id, {
        status: 'failed',
        key: null,
        durationSec: null,
        costUsd: 0,
        error: { code, message },
      });
      if (!settled) return { status: 'skipped', audioId: clip._id, reason: 'clip was settled meanwhile' };
      await step(debug, clip.projectId, clip.runId, 'voice_failed', { code, message, characters: clip.characters });
      await deps.onClipSettled?.(clip.runId);
      return { status: 'failed', audioId: clip._id };
    };

    // The run ended (failed / timed out) while the job waited: do not pay for a voice nobody will use.
    const run = await repos.runs.get(clip.runId);
    if (!run || run.status !== 'running') {
      return settleFailed('RUN_NOT_ACTIVE', 'Lượt chạy đã kết thúc, bỏ qua tạo giọng đọc.');
    }
    if (!stub && !provider.isConfigured()) return settleFailed('PROVIDER_ERROR', NOT_CONFIGURED);

    let resolved: ResolvedVoice | null = null;
    let modelId = job.voice.modelId ?? clip.modelId;
    try {
      if (!stub) {
        resolved = await resolver.resolve(job.voice);
        modelId = resolved.modelId;
      }
      await step(debug, clip.projectId, clip.runId, 'voice_started', {
        audioId: clip._id,
        segments: clip.segments.length,
        characters: clip.characters,
        stub,
        ...(resolved ? requestFacts(resolved) : { voiceId: job.voice.voiceId, modelId }),
      });

      // Never outlive the deadline the join/watchdog use for this clip (it counts from the enqueue).
      const remainingMs = Math.max(1_000, generateTimeoutMs - (now() - clip.createdAt.getTime()));
      const signal = AbortSignal.timeout(remainingMs);
      const synthesized = stub
        ? synthesizeStubVoice({ segments: clip.segments })
        : await provider.synthesize({
            segments: clip.segments,
            voice: resolved!.voice,
            ...(resolved!.languageCode ? { languageCode: resolved!.languageCode } : {}),
            signal,
          });

      const key = keys.voice(clip.projectId, clip._id);
      try {
        await storage.putObject(key, synthesized.data, synthesized.mime);
      } catch (err) {
        logger.error({ runId: clip.runId, projectId: clip.projectId, key, err }, 'could not store the voice clip');
        return settleFailed('INTERNAL', 'Không lưu được giọng đọc, vui lòng thử lại sau.');
      }

      const multiplier = resolved?.costMultiplier ?? staticVoiceCostMultiplier(modelId);
      const costUsd = stub ? 0 : voiceCostUsd(synthesized.characters, deps.usdPer1kChars, multiplier);
      const settled = await repos.voiceClips.settle(clip._id, {
        status: 'succeeded',
        key,
        mime: synthesized.mime,
        durationSec: synthesized.durationSec,
        characters: synthesized.characters,
        costUsd,
        modelId,
      });
      if (!settled) {
        // Timed out (join/watchdog failed the clip) while ElevenLabs was answering: the money is spent but
        // the video is already delivered without voice-over. Keep a trace for the admin.
        logger.warn({ runId: clip.runId, audioId: clip._id, costUsd }, 'voice clip finished after it was timed out');
        await step(debug, clip.projectId, clip.runId, 'voice_late', { audioId: clip._id, costUsd, modelId });
        return { status: 'skipped', audioId: clip._id, reason: 'clip was settled meanwhile' };
      }
      await step(debug, clip.projectId, clip.runId, 'voice_generated', {
        audioId: clip._id,
        voiceId: clip.voiceId,
        modelId,
        durationSec: synthesized.durationSec,
        characters: synthesized.characters,
        costMultiplier: multiplier,
        costUsd,
        stub,
      });
      await deps.onClipSettled?.(clip.runId);
      return { status: 'succeeded', audioId: clip._id };
    } catch (err) {
      logger.warn({ runId: clip.runId, projectId: clip.projectId, err }, 'voice synthesis failed');
      return settleFailed(failureCode(err), SYNTH_FAILED);
    }
  }

  // --- admin: list, resolve, preview ---------------------------------------------------------------

  async function fetchVoices(): Promise<ListVoicesRes> {
    if (!provider.isConfigured()) throw new AppError('PROVIDER_ERROR', NOT_CONFIGURED);
    let voices;
    try {
      voices = await provider.listVoices();
    } catch (err) {
      logger.warn({ err }, 'listing voices failed');
      throw new AppError(failureCode(err), 'Không lấy được danh sách giọng đọc, có thể nhập voiceId thủ công.', {
        cause: err,
      });
    }
    // Models that speak Vietnamese (best first) and the model each voice would use.
    const { models } = await resolver.supportedModels();
    const supported = models.map((m) => m.modelId);
    const enriched = voices.map((voice) => {
      const { verifiedModels: raw, ...rest } = voice;
      const verified = (raw ?? []).filter((id) => supported.includes(id));
      const picked = pickVoiceModel({ verifiedModels: verified, supportedModels: supported, defaultModelId: deps.defaultModelId });
      return { ...rest, ...(verified.length > 0 ? { verifiedModels: verified } : {}), suggestedModelId: picked.modelId };
    });
    return ListVoicesResSchema.parse({ voices: enriched, models, defaultModelId: deps.defaultModelId });
  }

  async function listVoices(): Promise<ListVoicesRes> {
    if (cache && now() - cache.at < cacheMs) return cache.value;
    // Concurrent openers share one upstream call; failures are never cached.
    pendingList ??= fetchVoices()
      .then((value) => {
        cache = { at: now(), value };
        return value;
      })
      .finally(() => {
        pendingList = null;
      });
    return pendingList;
  }

  async function resolveVoice(voiceId: string): Promise<VoiceResolutionDto> {
    if (!provider.isConfigured()) throw new AppError('PROVIDER_ERROR', NOT_CONFIGURED);
    const resolved = await resolver.resolve({ provider: 'elevenlabs', voiceId });
    const detail = await resolver.detail(voiceId);
    return VoiceResolutionDtoSchema.parse({
      voiceId,
      ...(detail ? { name: detail.name } : {}),
      verifiedModels: resolved.verifiedModels,
      suggestedModelId: resolved.modelId,
      source: resolved.modelSource === 'voice_verified' ? 'voice_verified' : 'default',
      settings: detail?.settings ?? null,
    });
  }

  /** At most `previewPerMin` previews in any 60 s (every one is a billed ElevenLabs request). */
  function takePreviewSlot(): void {
    const t = now();
    while (previewAt.length > 0 && t - previewAt[0]! >= 60_000) previewAt.shift();
    if (previewAt.length >= previewPerMin) {
      const retryAfterSec = Math.max(1, Math.ceil((60_000 - (t - previewAt[0]!)) / 1000));
      throw new AppError('RATE_LIMITED', 'Nghe thử quá nhanh, chờ một chút rồi thử lại.', { retryAfterSec });
    }
    previewAt.push(t);
  }

  async function previewVoice(body: unknown): Promise<VoicePreviewResult> {
    const req = VoicePreviewReqSchema.parse(body ?? {});
    if (isVoicePlaceholder(req.voice)) {
      throw new AppError('TEMPLATE_INVALID', 'Chưa chọn giọng đọc để nghe thử.');
    }
    if (!provider.isConfigured()) throw new AppError('PROVIDER_ERROR', NOT_CONFIGURED);
    takePreviewSlot();
    const text = req.text ?? VOICE_PREVIEW_DEFAULT_TEXT;
    // The same resolution + request as a real clip (model order, language_code, overridden settings only).
    const resolved = await resolver.resolve(req.voice);
    try {
      const out = await provider.synthesize({
        segments: [{ text }],
        voice: resolved.voice,
        ...(resolved.languageCode ? { languageCode: resolved.languageCode } : {}),
        signal: AbortSignal.timeout(generateTimeoutMs),
      });
      logger.warn(
        { voiceId: req.voice.voiceId, modelId: resolved.modelId, characters: out.characters },
        'admin voice preview synthesized (billed)',
      );
      return { data: Buffer.from(out.data), mime: out.mime, modelId: resolved.modelId, characters: out.characters };
    } catch (err) {
      logger.warn({ err }, 'voice preview failed');
      throw new AppError(failureCode(err), 'Không tạo được bản nghe thử, vui lòng thử lại.', { cause: err });
    }
  }

  async function getDebugVoice(runId: string): Promise<{ key: string; mime: string; size: number }> {
    const run = await repos.runs.get(runId);
    if (!run) throw new AppError('NOT_FOUND');
    const project = await repos.projects.get(run.projectId);
    // A non-debug run has no admin screen and must not be readable here.
    if (!project?.debug) throw new AppError('NOT_FOUND');
    const clip = await repos.voiceClips.getByRunId(run._id);
    if (!clip || clip.status !== 'succeeded' || !clip.key) throw new AppError('NOT_FOUND', 'Giọng đọc chưa sẵn sàng.');
    let size: number;
    try {
      size = (await storage.statObject(clip.key)).size;
    } catch (err) {
      logger.warn({ runId, key: clip.key, err }, 'voice clip object is missing');
      throw new AppError('NOT_FOUND', 'Giọng đọc chưa sẵn sàng.', { cause: err });
    }
    return { key: clip.key, mime: clip.mime, size };
  }

  return { generateVoice, processJob, listVoices, resolveVoice, previewVoice, getDebugVoice };
}
