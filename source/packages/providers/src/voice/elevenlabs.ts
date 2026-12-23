// ElevenLabs text-to-speech adapter (T-923, contracts/14-voice-and-video-service.md).
//
// Strategy for "many segments + pauses -> ONE mp3" (no ffmpeg in api):
//   * consecutive segments with no pause are merged into one TTS request (natural prosody);
//   * a segment with `pauseAfterSec > 0` closes the request; the pause is inserted afterwards as
//     frame-exact digital silence (see ./mp3.ts) instead of `<break>` SSML tags, which depend on the
//     model (eleven_v3 ignores them), cap at 3 s and can destabilise the voice;
//   * the clips are glued by plain byte concatenation of their MP3 frames (ID3/Xing stripped), and
//     the duration is the exact frame count (no ffprobe needed). A trailing pause is dropped.
// Retries: transient failures (429, 5xx, 408/504, network, timeout, unreadable audio) are retried up
// to `maxRetries` times (so up to maxRetries + 1 attempts) with exponential backoff; other 4xx never.
// The API key is only ever sent in the `xi-api-key` header and is redacted from every message.
//
// T-928 (the voice must sound exactly like the one the admin picked):
//   * `model_id` is whatever the api resolved (template -> the voice's verified Vietnamese model -> default
//     `eleven_v4`); this adapter never silently swaps it;
//   * `language_code` is sent only when the caller passes `languageCode` (the api passes it for a model that
//     supports it);
//   * `voice_settings` is sent ONLY with the fields the template overrides; with none the field is absent and
//     ElevenLabs uses the settings saved on the voice;
//   * `getVoiceDetail` / `listModels` give the api the voice's saved settings, its verified languages/models
//     and each model's `character_cost_multiplier`.
import {
  ELEVENLABS_DEFAULT_MODEL_ID,
  DEFAULT_ELEVENLABS_MAX_RETRIES,
  VOICE_MIME,
  VOICE_LANGUAGE,
  VoiceDtoSchema,
  VOICE_ID_REGEX,
  countVoiceCharacters,
  type SynthesizeVoiceInput,
  type SynthesizeVoiceOutput,
  type VoiceConfig,
  type VoiceDetail,
  type VoiceDto,
  type VoiceModelInfo,
  type VoiceProvider,
  type VoiceSavedSettings,
  type VoiceSegment,
  type VoiceVerifiedLanguage,
} from '@ugc/core';
import { ProviderError } from '../errors.js';
import { parseMp3, silenceFrameCount, silentMp3Frames, type Mp3Audio } from './mp3.js';

export const ELEVENLABS_API_BASE = 'https://api.elevenlabs.io';
/** 44.1 kHz / 128 kbps mono-or-stereo mp3 (the adapter measures what it actually gets). */
export const ELEVENLABS_OUTPUT_FORMAT = 'mp3_44100_128';
export const ELEVENLABS_REQUEST_TIMEOUT_MS = 45_000;
/** How many TTS requests of one clip run at once (ElevenLabs concurrency limits start at 2-3). */
export const ELEVENLABS_MAX_PARALLEL = 2;
export const ELEVENLABS_BACKOFF_BASE_MS = 500;
export const ELEVENLABS_BACKOFF_MAX_MS = 8_000;
const RETRY_AFTER_MAX_MS = 15_000;

export type ElevenLabsVoiceProviderOptions = {
  /** `ELEVENLABS_API_KEY`; empty/undefined = not configured. */
  apiKey?: string | undefined;
  /** `ELEVENLABS_MAX_RETRIES` (retries after the first attempt). Default 3. */
  maxRetries?: number | undefined;
  /** `ELEVENLABS_DEFAULT_MODEL` (`eleven_v4`); used only when the caller passes a voice without `modelId`. */
  defaultModelId?: string | undefined;
  baseUrl?: string;
  fetch?: typeof fetch;
  /** Test hook: replaces the real backoff sleep. */
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  /** Test hook for jitter (0..1). */
  random?: () => number;
  requestTimeoutMs?: number;
  maxParallel?: number;
};

type ElevenLabsErrorBody = {
  detail?: unknown;
  message?: unknown;
};

/** ProviderError that also remembers the server's `Retry-After` (internal to the retry loop). */
class ElevenLabsRequestError extends ProviderError {
  constructor(
    message: string,
    code: ProviderError['code'],
    retryable: boolean,
    public readonly retryAfterMs: number | null = null,
    cause?: unknown,
  ) {
    super(message, code, retryable, cause !== undefined ? { cause } : undefined);
  }
}

type TtsGroup = { text: string; pauseAfterSec: number };

export class ElevenLabsVoiceProvider implements VoiceProvider<Buffer> {
  readonly id = 'elevenlabs' as const;
  private readonly apiKey: string;
  private readonly maxRetries: number;
  private readonly defaultModelId: string;
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;
  private readonly sleepImpl: (ms: number, signal?: AbortSignal) => Promise<void>;
  private readonly random: () => number;
  private readonly requestTimeoutMs: number;
  private readonly maxParallel: number;

  constructor(opts: ElevenLabsVoiceProviderOptions = {}) {
    this.apiKey = opts.apiKey?.trim() ?? '';
    this.maxRetries = Math.max(0, Math.floor(opts.maxRetries ?? DEFAULT_ELEVENLABS_MAX_RETRIES));
    this.defaultModelId = opts.defaultModelId?.trim() || ELEVENLABS_DEFAULT_MODEL_ID;
    this.baseUrl = (opts.baseUrl ?? ELEVENLABS_API_BASE).replace(/\/+$/, '');
    this.fetchImpl = opts.fetch ?? ((input, init) => fetch(input, init));
    this.sleepImpl = opts.sleep ?? sleepMs;
    this.random = opts.random ?? Math.random;
    this.requestTimeoutMs = opts.requestTimeoutMs ?? ELEVENLABS_REQUEST_TIMEOUT_MS;
    this.maxParallel = Math.max(1, opts.maxParallel ?? ELEVENLABS_MAX_PARALLEL);
  }

  isConfigured(): boolean {
    return this.apiKey !== '';
  }

  async listVoices(): Promise<VoiceDto[]> {
    this.assertConfigured();
    const body = await this.withRetry(undefined, async () => {
      const response = await this.send('GET', '/v1/voices', undefined, undefined);
      try {
        return (await response.json()) as { voices?: unknown };
      } catch (cause) {
        throw new ElevenLabsRequestError('ElevenLabs returned invalid JSON for the voice list', 'PROVIDER_ERROR', true, null, cause);
      }
    });
    const rows = Array.isArray(body.voices) ? body.voices : [];
    const voices: VoiceDto[] = [];
    for (const row of rows) {
      const dto = toVoiceDto(row);
      if (dto) voices.push(dto);
    }
    return voices;
  }

  /** `GET /v1/voices/{id}?with_settings=true`: saved settings + verified languages/models. */
  async getVoiceDetail(voiceId: string): Promise<VoiceDetail> {
    this.assertConfigured();
    if (!VOICE_ID_REGEX.test(voiceId)) throw new ProviderError('invalid voice id', 'INVALID_PARAMS', false);
    const body = await this.withRetry(undefined, async () => {
      const response = await this.send(
        'GET',
        `/v1/voices/${encodeURIComponent(voiceId)}?with_settings=true`,
        undefined,
        undefined,
      );
      try {
        return (await response.json()) as unknown;
      } catch (cause) {
        throw new ElevenLabsRequestError('ElevenLabs returned invalid JSON for the voice detail', 'PROVIDER_ERROR', true, null, cause);
      }
    });
    return toVoiceDetail(voiceId, body);
  }

  /** `GET /v1/models`: only models that can do text-to-speech. */
  async listModels(): Promise<VoiceModelInfo[]> {
    this.assertConfigured();
    const body = await this.withRetry(undefined, async () => {
      const response = await this.send('GET', '/v1/models', undefined, undefined);
      try {
        return (await response.json()) as unknown;
      } catch (cause) {
        throw new ElevenLabsRequestError('ElevenLabs returned invalid JSON for the model list', 'PROVIDER_ERROR', true, null, cause);
      }
    });
    const rows = Array.isArray(body) ? body : [];
    const models: VoiceModelInfo[] = [];
    for (const row of rows) {
      const model = toVoiceModelInfo(row);
      if (model) models.push(model);
    }
    return models;
  }

  async synthesize(input: SynthesizeVoiceInput): Promise<SynthesizeVoiceOutput<Buffer>> {
    throwIfAborted(input.signal);
    this.assertConfigured();
    const segments = input.segments.map((segment) => ({ ...segment, text: segment.text.trim() }));
    if (segments.length === 0 || segments.some((segment) => segment.text === '')) {
      throw new ProviderError('voice segments must be non-empty', 'INVALID_PARAMS', false);
    }
    const groups = groupSegments(segments);
    const modelId = input.voice.modelId?.trim() || this.defaultModelId;
    const languageCode = input.languageCode?.trim() || undefined;

    const clips = await this.runLimited(groups, input.signal, (group, signal) =>
      this.withRetry(signal, () => this.requestClip(group.text, input.voice, modelId, languageCode, signal)),
    );

    const format = clips[0]!.format;
    for (const clip of clips) {
      if (
        clip.format.sampleRate !== format.sampleRate ||
        clip.format.channels !== format.channels ||
        clip.format.version !== format.version
      ) {
        throw new ProviderError('ElevenLabs returned clips in different audio formats', 'PROVIDER_ERROR', false);
      }
    }

    const parts: Buffer[] = [];
    let totalFrames = 0;
    clips.forEach((clip, index) => {
      parts.push(clip.data);
      totalFrames += clip.frameCount;
      const pause = groups[index]!.pauseAfterSec;
      if (pause > 0 && index < clips.length - 1) {
        const frames = silenceFrameCount(format, pause);
        if (frames > 0) {
          parts.push(silentMp3Frames(format.headerBytes, frames));
          totalFrames += frames;
        }
      }
    });

    return {
      data: Buffer.concat(parts),
      mime: VOICE_MIME,
      durationSec: roundMs((totalFrames * format.samplesPerFrame) / format.sampleRate),
      characters: countVoiceCharacters(segments),
    };
  }

  // --- internals ----------------------------------------------------------------------

  private assertConfigured(): void {
    if (!this.isConfigured()) {
      throw new ProviderError('ElevenLabs is not configured: set ELEVENLABS_API_KEY', 'PROVIDER_ERROR', false);
    }
  }

  /** One TTS request -> parsed mp3 (an unreadable body counts as a transient failure). */
  private async requestClip(
    text: string,
    voice: VoiceConfig,
    modelId: string,
    languageCode: string | undefined,
    signal: AbortSignal | undefined,
  ): Promise<Mp3Audio> {
    const response = await this.send(
      'POST',
      `/v1/text-to-speech/${encodeURIComponent(voice.voiceId)}?output_format=${ELEVENLABS_OUTPUT_FORMAT}`,
      buildTtsBody(text, voice, modelId, languageCode),
      signal,
    );
    let bytes: Buffer;
    try {
      bytes = Buffer.from(await response.arrayBuffer());
    } catch (cause) {
      throw new ElevenLabsRequestError('Could not read the ElevenLabs audio body', 'PROVIDER_ERROR', true, null, cause);
    }
    const audio = parseMp3(bytes);
    if (!audio) {
      throw new ElevenLabsRequestError('ElevenLabs returned data that is not a readable mp3', 'PROVIDER_ERROR', true);
    }
    return audio;
  }

  /** One HTTP call; throws ElevenLabsRequestError with the right retryable flag. */
  private async send(
    method: 'GET' | 'POST',
    path: string,
    jsonBody: unknown,
    signal: AbortSignal | undefined,
  ): Promise<Response> {
    throwIfAborted(signal);
    const timeout = AbortSignal.timeout(this.requestTimeoutMs);
    let response: Response;
    try {
      response = await this.fetchImpl(`${this.baseUrl}${path}`, {
        method,
        headers: {
          'xi-api-key': this.apiKey,
          accept: method === 'POST' ? VOICE_MIME : 'application/json',
          ...(jsonBody !== undefined ? { 'content-type': 'application/json' } : {}),
        },
        ...(jsonBody !== undefined ? { body: JSON.stringify(jsonBody) } : {}),
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
    } catch (cause) {
      if (signal?.aborted) throw abortError(signal);
      const name = (cause as { name?: unknown } | null)?.name;
      if (name === 'TimeoutError' || name === 'AbortError') {
        throw new ElevenLabsRequestError('ElevenLabs request timed out', 'TIMEOUT', true);
      }
      throw new ElevenLabsRequestError('Could not reach the ElevenLabs API', 'PROVIDER_ERROR', true, null, cause);
    }
    if (!response.ok) throw await this.httpError(response);
    return response;
  }

  private async httpError(response: Response): Promise<ElevenLabsRequestError> {
    const body = (await response.json().catch(() => ({}))) as ElevenLabsErrorBody;
    const detail = describeDetail(body);
    const message = this.redact(`ElevenLabs ${response.status}${detail ? `: ${detail}` : ''}`);
    const status = response.status;
    if (status === 408 || status === 504) return new ElevenLabsRequestError(message, 'TIMEOUT', true);
    if (status === 429 || status >= 500) {
      return new ElevenLabsRequestError(message, 'PROVIDER_ERROR', true, parseRetryAfter(response.headers.get('retry-after')));
    }
    // Other 4xx (401 key / quota, 404 voice, 422 settings...): the request itself is wrong.
    return new ElevenLabsRequestError(message, 'PROVIDER_ERROR', false);
  }

  private redact(text: string): string {
    return this.apiKey === '' ? text : text.split(this.apiKey).join('***');
  }

  /** Retry transient failures; `maxRetries` retries after the first attempt. */
  private async withRetry<T>(signal: AbortSignal | undefined, fn: () => Promise<T>): Promise<T> {
    for (let attempt = 0; ; attempt += 1) {
      try {
        return await fn();
      } catch (err) {
        const retryable = err instanceof ProviderError && err.retryable;
        if (!retryable || attempt >= this.maxRetries || signal?.aborted) throw err;
        const backoff = Math.min(ELEVENLABS_BACKOFF_MAX_MS, ELEVENLABS_BACKOFF_BASE_MS * 2 ** attempt);
        const jittered = backoff * (1 + 0.2 * this.random());
        const serverHint = err instanceof ElevenLabsRequestError ? err.retryAfterMs : null;
        await this.sleepImpl(Math.round(Math.max(jittered, serverHint ?? 0)), signal);
      }
    }
  }

  /** Map `items` with at most `maxParallel` in flight, keeping order; the first failure stops the rest. */
  private async runLimited<T, R>(
    items: readonly T[],
    signal: AbortSignal | undefined,
    fn: (item: T, signal: AbortSignal) => Promise<R>,
  ): Promise<R[]> {
    const results = new Array<R>(items.length);
    const stop = new AbortController();
    const inner = signal ? AbortSignal.any([signal, stop.signal]) : stop.signal;
    let next = 0;
    let failure: unknown;
    let failed = false;
    const worker = async (): Promise<void> => {
      while (!failed) {
        const index = next++;
        if (index >= items.length) return;
        try {
          results[index] = await fn(items[index]!, inner);
        } catch (err) {
          if (!failed) {
            failed = true;
            failure = err;
            stop.abort();
          }
          return;
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(this.maxParallel, items.length) }, worker));
    if (failed) throw failure;
    return results;
  }
}

/**
 * Body of one TTS request. `voice_settings` carries ONLY the fields the template overrides (none = the field
 * is omitted and ElevenLabs applies the settings saved on the voice); `language_code` only when given.
 */
export function buildTtsBody(
  text: string,
  voice: Pick<VoiceConfig, 'stability' | 'similarityBoost' | 'style' | 'speed'>,
  modelId: string,
  languageCode?: string,
): Record<string, unknown> {
  const voiceSettings = {
    ...(voice.stability !== undefined ? { stability: voice.stability } : {}),
    ...(voice.similarityBoost !== undefined ? { similarity_boost: voice.similarityBoost } : {}),
    ...(voice.style !== undefined ? { style: voice.style } : {}),
    ...(voice.speed !== undefined ? { speed: voice.speed } : {}),
  };
  return {
    text,
    model_id: modelId,
    ...(languageCode ? { language_code: languageCode } : {}),
    ...(Object.keys(voiceSettings).length > 0 ? { voice_settings: voiceSettings } : {}),
  };
}

/** Merge consecutive no-pause segments; a pause closes the group. Trailing pause of the last group is kept
 * in the data (the caller ignores it). */
export function groupSegments(segments: readonly VoiceSegment[]): TtsGroup[] {
  const groups: TtsGroup[] = [];
  let parts: string[] = [];
  segments.forEach((segment, index) => {
    parts.push(segment.text);
    const pause = segment.pauseAfterSec ?? 0;
    if (pause > 0 || index === segments.length - 1) {
      groups.push({ text: parts.join(' '), pauseAfterSec: pause });
      parts = [];
    }
  });
  return groups;
}

/** `verified_languages` entries for `language` (default Vietnamese): `[{ language, model_id, preview_url }]`. */
export function verifiedLanguagesOf(row: unknown): VoiceVerifiedLanguage[] {
  const raw = (row as { verified_languages?: unknown } | null)?.verified_languages;
  if (!Array.isArray(raw)) return [];
  const out: VoiceVerifiedLanguage[] = [];
  for (const item of raw) {
    if (typeof item !== 'object' || item === null) continue;
    const v = item as { language?: unknown; model_id?: unknown; preview_url?: unknown };
    if (typeof v.language !== 'string' || typeof v.model_id !== 'string' || v.model_id === '') continue;
    out.push({
      language: v.language.toLowerCase(),
      modelId: v.model_id,
      previewUrl: typeof v.preview_url === 'string' && v.preview_url !== '' ? v.preview_url : null,
    });
  }
  return out;
}

/** Model ids a voice is verified with for Vietnamese (de-duplicated, order kept). */
export function verifiedModelsFor(languages: readonly VoiceVerifiedLanguage[], language = VOICE_LANGUAGE): string[] {
  const ids: string[] = [];
  for (const entry of languages) {
    if (entry.language === language && !ids.includes(entry.modelId)) ids.push(entry.modelId);
  }
  return ids;
}

function toVoiceDetail(voiceId: string, body: unknown): VoiceDetail {
  const row = (typeof body === 'object' && body !== null ? body : {}) as {
    name?: unknown;
    settings?: unknown;
  };
  const s = (typeof row.settings === 'object' && row.settings !== null ? row.settings : null) as Record<string, unknown> | null;
  const num = (value: unknown): number | undefined => (typeof value === 'number' && Number.isFinite(value) ? value : undefined);
  let settings: VoiceSavedSettings | null = null;
  if (s) {
    settings = {
      ...(num(s.stability) !== undefined ? { stability: num(s.stability)! } : {}),
      ...(num(s.similarity_boost) !== undefined ? { similarityBoost: num(s.similarity_boost)! } : {}),
      ...(num(s.style) !== undefined ? { style: num(s.style)! } : {}),
      ...(num(s.speed) !== undefined ? { speed: num(s.speed)! } : {}),
      ...(typeof s.use_speaker_boost === 'boolean' ? { useSpeakerBoost: s.use_speaker_boost } : {}),
    };
  }
  return {
    voiceId,
    name: typeof row.name === 'string' && row.name !== '' ? row.name : voiceId,
    settings,
    verifiedLanguages: verifiedLanguagesOf(body),
  };
}

function toVoiceModelInfo(row: unknown): VoiceModelInfo | null {
  if (typeof row !== 'object' || row === null) return null;
  const r = row as {
    model_id?: unknown;
    name?: unknown;
    can_do_text_to_speech?: unknown;
    languages?: unknown;
    character_cost_multiplier?: unknown;
    maximum_text_length_per_request?: unknown;
  };
  if (typeof r.model_id !== 'string' || r.model_id === '' || r.can_do_text_to_speech !== true) return null;
  const languages: string[] = [];
  if (Array.isArray(r.languages)) {
    for (const language of r.languages) {
      const id = (language as { language_id?: unknown } | null)?.language_id;
      if (typeof id === 'string' && id !== '') languages.push(id.toLowerCase());
    }
  }
  const multiplier = r.character_cost_multiplier;
  const max = r.maximum_text_length_per_request;
  return {
    modelId: r.model_id,
    name: typeof r.name === 'string' && r.name !== '' ? r.name : r.model_id,
    languages,
    // A missing multiplier is billed as 1 (the higher, safe price).
    costMultiplier: typeof multiplier === 'number' && Number.isFinite(multiplier) && multiplier >= 0 ? multiplier : 1,
    ...(typeof max === 'number' && Number.isInteger(max) && max > 0 ? { maxChars: max } : {}),
  };
}

function toVoiceDto(row: unknown): VoiceDto | null {
  if (typeof row !== 'object' || row === null) return null;
  const r = row as { voice_id?: unknown; name?: unknown; labels?: unknown; preview_url?: unknown };
  if (typeof r.voice_id !== 'string' || !VOICE_ID_REGEX.test(r.voice_id)) return null; // unusable in a template
  const labels: Record<string, string> = {};
  if (typeof r.labels === 'object' && r.labels !== null) {
    for (const [key, value] of Object.entries(r.labels)) {
      if (typeof value === 'string' && value !== '') labels[key] = value;
    }
  }
  const verifiedModels = verifiedModelsFor(verifiedLanguagesOf(row));
  const parsed = VoiceDtoSchema.safeParse({
    voiceId: r.voice_id,
    name: typeof r.name === 'string' && r.name !== '' ? r.name : r.voice_id,
    ...(Object.keys(labels).length > 0 ? { labels } : {}),
    previewUrl: typeof r.preview_url === 'string' && r.preview_url !== '' ? r.preview_url : null,
    ...(verifiedModels.length > 0 ? { verifiedModels } : {}),
  });
  return parsed.success ? parsed.data : null;
}

/** ElevenLabs errors: `{detail:{status,message}}`, `{detail:"text"}` or `{detail:[{msg,loc}]}`. */
function describeDetail(body: ElevenLabsErrorBody): string {
  const detail = body.detail ?? body.message;
  if (typeof detail === 'string') return detail.slice(0, 300);
  if (Array.isArray(detail)) {
    const first = detail[0] as { msg?: unknown } | undefined;
    return typeof first?.msg === 'string' ? first.msg.slice(0, 300) : '';
  }
  if (typeof detail === 'object' && detail !== null) {
    const d = detail as { status?: unknown; message?: unknown };
    const status = typeof d.status === 'string' ? `${d.status} ` : '';
    const message = typeof d.message === 'string' ? d.message : '';
    return `${status}${message}`.trim().slice(0, 300);
  }
  return '';
}

function parseRetryAfter(value: string | null): number | null {
  const text = value?.trim();
  if (!text || !/^\d+(\.\d+)?$/.test(text)) return null;
  return Math.min(RETRY_AFTER_MAX_MS, Math.round(Number(text) * 1000));
}

function roundMs(sec: number): number {
  return Math.round(sec * 1000) / 1000;
}

function abortError(signal: AbortSignal): ProviderError {
  return new ProviderError('voice generation aborted', 'TIMEOUT', true, { cause: signal.reason });
}

function throwIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted) throw abortError(signal);
}

function sleepMs(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(abortError(signal));
      return;
    }
    const onAbort = (): void => {
      clearTimeout(timer);
      reject(abortError(signal!));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}
