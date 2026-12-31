// Voice-over types (T-922, contracts/14-voice-and-video-service.md): template voice config, tool
// segments, voice list DTO, the `VoiceProvider` interface and pure helpers. Types + pure helpers
// only — adapters (ElevenLabs) live in @ugc/providers.
//
// Binary data is typed as `Uint8Array` (Node `Buffer` extends it), like `VideoProvider`.
import { z } from 'zod';
import {
  ELEVENLABS_VI_MODELS,
  VOICE_ID_PLACEHOLDER,
  VOICE_ID_REGEX,
  VOICE_PAUSE_MAX_SEC,
  VOICE_SEGMENTS_MAX,
  VOICE_SEGMENTS_MIN,
  VOICE_SEGMENT_MAX_CHARS,
  VOICE_TEMPO_DEFAULT,
  VOICE_TEMPO_MAX,
  VOICE_TEMPO_MIN,
  VOICE_MIME,
  VOICE_MODEL_PREFERENCE,
  VOICE_PREVIEW_MAX_CHARS,
} from './constants.js';
import { VoiceProviderIdSchema, type VoiceProviderId } from './enums.js';
import { roundUsd } from './costs.js';

/** One spoken sentence/phrase written by the agent. `pauseAfterSec` = silence after it (0–5 s). */
export const VoiceSegmentSchema = z.object({
  text: z.string().min(1).max(VOICE_SEGMENT_MAX_CHARS),
  pauseAfterSec: z.number().min(0).max(VOICE_PAUSE_MAX_SEC).optional(),
});
export type VoiceSegment = z.infer<typeof VoiceSegmentSchema>;

export const VoiceSegmentsSchema = z.array(VoiceSegmentSchema).min(VOICE_SEGMENTS_MIN).max(VOICE_SEGMENTS_MAX);

/**
 * `template.json › voice` (optional). Present ⇒ the template is a voice-over (VO) template: the agent
 * must call `generate_voice` and the api mixes the clip into the video. The agent never chooses the
 * voice; admin picks it in the template editor. `speed` range follows ElevenLabs (0.7–1.2).
 */
export const VoiceConfigSchema = z.object({
  provider: VoiceProviderIdSchema,
  /** Provider voice id. {@link VOICE_ID_PLACEHOLDER} = admin has not chosen yet. */
  voiceId: z.string().regex(VOICE_ID_REGEX),
  /**
   * Model. Absent = the api picks (T-928): the model the voice is verified with for Vietnamese
   * (`eleven_v4` first, then `eleven_v4_turbo`, then any), else `ELEVENLABS_DEFAULT_MODEL` (`eleven_v4`).
   */
  modelId: z.string().min(1).max(100).optional(),
  stability: z.number().min(0).max(1).optional(),
  similarityBoost: z.number().min(0).max(1).optional(),
  style: z.number().min(0).max(1).optional(),
  speed: z.number().min(0.7).max(1.2).optional(),
  /**
   * T-939: playback speed of the finished voice track (1–1.5, pitch kept), applied by video-service when it
   * mixes the video; never sent to the voice provider. Absent = `VOICE_TEMPO_DEFAULT` (1.3), see
   * {@link resolveVoiceTempo}.
   */
  tempo: z.number().min(VOICE_TEMPO_MIN).max(VOICE_TEMPO_MAX).optional(),
});
export type VoiceConfig = z.infer<typeof VoiceConfigSchema>;

/** T-939: the tempo a voice template really uses (`tempo`, else 1.3). */
export function resolveVoiceTempo(voice: Pick<VoiceConfig, 'tempo'>): number {
  return voice.tempo ?? VOICE_TEMPO_DEFAULT;
}

/** True while the template still carries the placeholder `voiceId` (api refuses to synthesize). */
export function isVoicePlaceholder(voice: Pick<VoiceConfig, 'voiceId'>): boolean {
  return voice.voiceId === VOICE_ID_PLACEHOLDER;
}

/** One selectable voice (`GET /api/admin/voices`). */
export const VoiceDtoSchema = z.object({
  voiceId: z.string(),
  name: z.string(),
  /** Provider tags, e.g. `{ gender: 'female', accent: 'vietnamese' }`. */
  labels: z.record(z.string(), z.string()).optional(),
  /** Short sample mp3 the admin can play before choosing. */
  previewUrl: z.string().nullable().optional(),
  /** T-928: models this voice is verified with for Vietnamese (public ones only). Absent/empty = unknown. */
  verifiedModels: z.array(z.string()).optional(),
  /** T-928: the model the api would use for this voice (template `modelId` aside). */
  suggestedModelId: z.string().optional(),
});
export type VoiceDto = z.infer<typeof VoiceDtoSchema>;

/** The voice's own saved settings (`GET /v1/voices/{id}?with_settings=true` → `settings`). */
export const VoiceSavedSettingsSchema = z.object({
  stability: z.number().optional(),
  similarityBoost: z.number().optional(),
  style: z.number().optional(),
  speed: z.number().optional(),
  useSpeakerBoost: z.boolean().optional(),
});
export type VoiceSavedSettings = z.infer<typeof VoiceSavedSettingsSchema>;

/** One entry of a voice's `verified_languages` (adapter output). */
export type VoiceVerifiedLanguage = { language: string; modelId: string; previewUrl?: string | null };

/** `GET /v1/voices/{id}` reduced to what the api needs (adapter output). */
export type VoiceDetail = {
  voiceId: string;
  name: string;
  settings: VoiceSavedSettings | null;
  verifiedLanguages: VoiceVerifiedLanguage[];
};

/** A text-to-speech model of the provider (`GET /v1/models`, adapter output). */
export const VoiceModelInfoSchema = z.object({
  modelId: z.string(),
  name: z.string(),
  /** ISO 639-1 codes the model speaks (`languages[].language_id`). */
  languages: z.array(z.string()),
  /** `character_cost_multiplier`: billed characters = characters x this. */
  costMultiplier: z.number().nonnegative(),
  /** `maximum_text_length_per_request`, when known. */
  maxChars: z.number().int().positive().optional(),
});
export type VoiceModelInfo = z.infer<typeof VoiceModelInfoSchema>;

/** Static fallback of the Vietnamese-capable models (used when `/v1/models` cannot be read). */
export const STATIC_VOICE_MODELS: readonly VoiceModelInfo[] = ELEVENLABS_VI_MODELS.map((m) => ({
  modelId: m.modelId,
  name: m.name,
  languages: ['vi'],
  costMultiplier: m.costMultiplier,
  maxChars: m.maxChars,
}));

/** `GET /api/admin/voices/:voiceId` — what the editor auto-fills after picking/typing a voice. */
export const VoiceResolutionDtoSchema = z.object({
  voiceId: z.string(),
  name: z.string().optional(),
  verifiedModels: z.array(z.string()),
  suggestedModelId: z.string(),
  /** Where `suggestedModelId` came from. */
  source: z.enum(['voice_verified', 'default']),
  settings: VoiceSavedSettingsSchema.nullable(),
});
export type VoiceResolutionDto = z.infer<typeof VoiceResolutionDtoSchema>;

/** Why a model was chosen (debug + admin). */
export type VoiceModelSource = 'template' | 'voice_verified' | 'default';

/**
 * T-928 model choice, in this order:
 *  1. `templateModelId` (admin set it on the template);
 *  2. a model the voice is verified with for Vietnamese: `eleven_v4`, then `eleven_v4_turbo`, then the first
 *     other one — only among `supported` (public models that can speak Vietnamese) when that list is known;
 *  3. `defaultModelId` (`ELEVENLABS_DEFAULT_MODEL`, `eleven_v4`).
 * Pure: the caller does the lookups (a lookup failure = `verifiedModels` empty = the default).
 */
export function pickVoiceModel(input: {
  templateModelId?: string | undefined;
  verifiedModels?: readonly string[] | undefined;
  supportedModels?: readonly string[] | undefined;
  defaultModelId: string;
}): { modelId: string; source: VoiceModelSource } {
  const template = input.templateModelId?.trim();
  if (template) return { modelId: template, source: 'template' };
  const supported = input.supportedModels ? new Set(input.supportedModels) : null;
  const verified = (input.verifiedModels ?? []).filter((id) => supported === null || supported.has(id));
  for (const preferred of VOICE_MODEL_PREFERENCE) {
    if (verified.includes(preferred)) return { modelId: preferred, source: 'voice_verified' };
  }
  const first = verified[0];
  if (first) return { modelId: first, source: 'voice_verified' };
  return { modelId: input.defaultModelId, source: 'default' };
}

/** `POST /api/admin/voices/preview` body (T-928): the template's voice block as typed in the editor + a short text. */
export const VoicePreviewReqSchema = z.object({
  voice: VoiceConfigSchema,
  text: z.string().trim().min(1).max(VOICE_PREVIEW_MAX_CHARS).optional(),
});
export type VoicePreviewReq = z.infer<typeof VoicePreviewReqSchema>;

/** Characters the provider bills = code points of every segment text actually sent. */
export function countVoiceCharacters(segments: readonly Pick<VoiceSegment, 'text'>[]): number {
  let total = 0;
  for (const segment of segments) total += Array.from(segment.text).length;
  return total;
}

/**
 * `costUsd = characters × multiplier × usdPer1kChars / 1000` (env `ELEVENLABS_USD_PER_1K_CHARS`, default
 * {@link DEFAULT_ELEVENLABS_USD_PER_1K_CHARS}; `multiplier` = the model's `character_cost_multiplier`, 1 for
 * v4/v3, 0.5 for the turbo/flash models), rounded to 6 decimals. Stub runs record 0 themselves.
 */
export function voiceCostUsd(characters: number, usdPer1kChars: number, multiplier = 1): number {
  return roundUsd((characters * multiplier * usdPer1kChars) / 1000);
}

/** Static `character_cost_multiplier` of a known model; 1 for an unknown one (the safe, higher price). */
export function staticVoiceCostMultiplier(modelId: string): number {
  return STATIC_VOICE_MODELS.find((m) => m.modelId === modelId)?.costMultiplier ?? 1;
}

export type SynthesizeVoiceInput = {
  /** The agent's lines (validated: 1–20 segments, each 1–500 characters). */
  segments: VoiceSegment[];
  /**
   * From the template; the agent does not choose it. T-928: the api resolves `modelId` BEFORE calling (so
   * the clip records the model really used); only the overridden settings are sent to the provider.
   */
  voice: VoiceConfig;
  /** T-928: ISO 639-1 code sent as `language_code`; absent = not sent (the model does not take it / unknown). */
  languageCode?: string | undefined;
  signal?: AbortSignal;
};

export type SynthesizeVoiceOutput<TData extends Uint8Array = Uint8Array> = {
  /** ONE mp3 for all segments (pauses included). */
  data: TData;
  mime: typeof VOICE_MIME;
  /** Measured length (s) when the adapter can; null = unknown (video-service measures it anyway). */
  durationSec: number | null;
  /** Characters actually sent to the provider ({@link countVoiceCharacters}); the api prices from this. */
  characters: number;
};

export interface VoiceProvider<TData extends Uint8Array = Uint8Array> {
  id: VoiceProviderId;
  /** True when the adapter has its key. Missing key ⇒ the voice feature reports "not configured". */
  isConfigured(): boolean;
  /** Voices the admin may pick from. */
  listVoices(): Promise<VoiceDto[]>;
  /** T-928: one voice with its saved settings and verified languages/models (optional: fakes may omit it). */
  getVoiceDetail?(voiceId: string): Promise<VoiceDetail>;
  /** T-928: the provider's TTS models with language support and cost multiplier (optional like above). */
  listModels?(): Promise<VoiceModelInfo[]>;
  /**
   * Text → mp3. Retries transient failures (≤ `ELEVENLABS_MAX_RETRIES`) itself; throws
   * `ProviderError` (`@ugc/providers`, codes in `ProviderErrorCode`) otherwise. Never logs the key.
   */
  synthesize(input: SynthesizeVoiceInput): Promise<SynthesizeVoiceOutput<TData>>;
}

// --- Storage keys (contracts/03). Same segment rule as `@ugc/shared` `keys`. ---
function segment(value: string): string {
  if (!/^[a-zA-Z0-9_-]+$/.test(value)) throw new Error('Invalid storage key segment');
  return value;
}

/** MinIO key of a voice clip: `projects/<projectId>/voice/<audioId>.mp3`. */
export function voiceClipKey(projectId: string, audioId: string): string {
  return `projects/${segment(projectId)}/voice/${segment(audioId)}.mp3`;
}

/** MinIO key of the video-service output: `projects/<projectId>/generations/<generationId>/composed.mp4`. */
export function composedVideoKey(projectId: string, generationId: string): string {
  return `projects/${segment(projectId)}/generations/${segment(generationId)}/composed.mp4`;
}
