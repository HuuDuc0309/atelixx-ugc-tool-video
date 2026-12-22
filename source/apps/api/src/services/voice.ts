// Voice-over service (T-923, contracts/14-voice-and-video-service.md): the only place that talks to
// ElevenLabs. Three jobs, all behind api routes:
//   - `generateVoice`  POST /internal/voice   (agent tool `generate_voice`, synchronous)
//   - `listVoices`     GET  /api/admin/voices (template editor; cached a few minutes)
//   - `getDebugVoice`  GET  /api/admin/debug/runs/:runId/voice (mp3 of a debug run)
// Check order of `generateVoice` (nothing is spent before the last two steps):
//   schema + blank text (400) → run running & matching project (409) → template has `voice` (400) →
//   voiceId is not the placeholder (422) → no clip for this run yet / none in flight (409) →
//   provider configured (502) → synthesize (retry inside the adapter) → MinIO → `voice_clips` row.
// A clip that failed after the provider was tried is stored as `failed` for audit and keeps the
// run's single slot (unique `runId`). Nothing here touches generations/credit: T-927's compose service
// joins the clip with the video (`onClipSettled`).
import { randomUUID } from 'node:crypto';
import {
  AppError,
  GenerateVoiceReqSchema,
  GenerateVoiceResSchema,
  ListVoicesResSchema,
  VOICE_MIME,
  countVoiceCharacters,
  isVoicePlaceholder,
  voiceCostUsd,
  type ErrorCode,
  type GenerateVoiceRes,
  type ListVoicesRes,
  type VoiceProvider,
  type VoiceSegment,
} from '@ugc/core';
import type { Repositories } from '@ugc/db';
import { ElevenLabsVoiceProvider, isProviderError, synthesizeStubVoice } from '@ugc/providers';
import { keys, type Storage } from '@ugc/shared';
import type { ApiConfig } from '../config.js';
import type { DebugStepWriter } from '../workers/media-video.js';
import type { Workspace } from '../workspace/index.js';

/** Admin voice list cache. Voices change rarely; the dropdown must not hit ElevenLabs on every open. */
export const VOICE_LIST_CACHE_MS = 5 * 60_000;

const NOT_CONFIGURED =
  'Chưa cấu hình giọng đọc (thiếu ELEVENLABS_API_KEY trên api). Có thể nhập voiceId thủ công.';
const SYNTH_FAILED = 'Tạo giọng đọc không thành công, vui lòng thử lại sau.';

export type VoiceServiceDeps = {
  repos: Pick<Repositories, 'projects' | 'runs' | 'voiceClips'>;
  workspace: Pick<Workspace, 'getTemplate'>;
  storage: Pick<Storage, 'putObject' | 'statObject'>;
  provider: Pick<VoiceProvider<Buffer>, 'isConfigured' | 'listVoices' | 'synthesize'>;
  /** `ELEVENLABS_USD_PER_1K_CHARS`. */
  usdPer1kChars: number;
  /** `ELEVENLABS_DEFAULT_MODEL` (recorded on the clip when the template has no `modelId`). */
  defaultModelId: string;
  /** Admin debug timeline (`voice_*` steps), only written for a debug project. */
  debugStep?: DebugStepWriter;
  /**
   * T-927: called after the run's clip row is written (succeeded OR failed) so the voice + video join can
   * run when the video was already waiting. Must not throw (the compose service never does).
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

export type VoiceService = {
  /** contract 06 `POST /internal/voice`. */
  generateVoice(body: unknown): Promise<GenerateVoiceRes>;
  /** `GET /api/admin/voices`. */
  listVoices(): Promise<ListVoicesRes>;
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
  /** Runs with a synthesis in progress: a parallel second call must not pay for a second clip. */
  const inFlight = new Set<string>();
  let cache: { at: number; value: ListVoicesRes } | null = null;
  let pendingList: Promise<ListVoicesRes> | null = null;

  async function step(
    debug: boolean,
    projectId: string,
    runId: string,
    name: string,
    output: unknown,
  ): Promise<void> {
    if (debug && deps.debugStep) await deps.debugStep({ projectId, runId, name, output });
  }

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
    const modelId = voice.modelId ?? deps.defaultModelId;
    const characters = countVoiceCharacters(segments);

    // --- one clip per run (cheap parallel guard + persisted guard) --------------------
    if (inFlight.has(run._id)) throw new AppError('GENERATION_EXISTS', 'Giọng đọc đang được tạo cho lượt này.');
    inFlight.add(run._id);
    try {
      if (await repos.voiceClips.getByRunId(run._id)) throw new AppError('GENERATION_EXISTS');

      const audioId = newId();
      const record = { projectId: project._id, runId: run._id };
      const base = {
        _id: audioId,
        ...record,
        mime: VOICE_MIME,
        voiceId: voice.voiceId,
        modelId,
        segments,
        characters,
        stub,
      };
      const fail = async (code: ErrorCode, message: string, cause: unknown): Promise<never> => {
        try {
          await repos.voiceClips.insert({
            ...base,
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

      await step(debug, project._id, run._id, 'voice_started', {
        segments: segments.length,
        characters,
        voiceId: voice.voiceId,
        modelId,
        stub,
      });

      if (!stub && !provider.isConfigured()) {
        return await fail('PROVIDER_ERROR', NOT_CONFIGURED, new Error('ELEVENLABS_API_KEY is not set'));
      }
      let synthesized: Awaited<ReturnType<typeof provider.synthesize>>;
      try {
        synthesized = stub
          ? synthesizeStubVoice({ segments })
          : await provider.synthesize({ segments, voice: { ...voice, modelId } });
      } catch (err) {
        logger.warn({ runId: run._id, projectId: project._id, err }, 'voice synthesis failed');
        return await fail(failureCode(err), SYNTH_FAILED, err);
      }

      const key = keys.voice(project._id, audioId);
      try {
        await storage.putObject(key, synthesized.data, synthesized.mime);
      } catch (err) {
        logger.error({ runId: run._id, projectId: project._id, key, err }, 'could not store the voice clip');
        return await fail('INTERNAL', 'Không lưu được giọng đọc, vui lòng thử lại sau.', err);
      }

      const costUsd = stub ? 0 : voiceCostUsd(synthesized.characters, deps.usdPer1kChars);
      await repos.voiceClips.insert({
        ...base,
        mime: synthesized.mime,
        characters: synthesized.characters,
        key,
        durationSec: synthesized.durationSec,
        costUsd,
        status: 'succeeded',
      });
      await step(debug, project._id, run._id, 'voice_generated', {
        audioId,
        durationSec: synthesized.durationSec,
        characters: synthesized.characters,
        costUsd,
        stub,
      });
      await deps.onClipSettled?.(run._id);
      return GenerateVoiceResSchema.parse({
        audioId,
        durationSec: synthesized.durationSec,
        characters: synthesized.characters,
        costUsd,
      });
    } finally {
      inFlight.delete(run._id);
    }
  }

  async function fetchVoices(): Promise<ListVoicesRes> {
    if (!provider.isConfigured()) throw new AppError('PROVIDER_ERROR', NOT_CONFIGURED);
    try {
      return ListVoicesResSchema.parse({ voices: await provider.listVoices() });
    } catch (err) {
      logger.warn({ err }, 'listing voices failed');
      throw new AppError(failureCode(err), 'Không lấy được danh sách giọng đọc, có thể nhập voiceId thủ công.', {
        cause: err,
      });
    }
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

  return { generateVoice, listVoices, getDebugVoice };
}
