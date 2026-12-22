// Voice-over types (T-922, contracts/14-voice-and-video-service.md): template voice config, tool
// segments, voice list DTO, the `VoiceProvider` interface and pure helpers. Types + pure helpers
// only — adapters (ElevenLabs) live in @ugc/providers.
//
// Binary data is typed as `Uint8Array` (Node `Buffer` extends it), like `VideoProvider`.
import { z } from 'zod';
import {
  VOICE_ID_PLACEHOLDER,
  VOICE_ID_REGEX,
  VOICE_PAUSE_MAX_SEC,
  VOICE_SEGMENTS_MAX,
  VOICE_SEGMENTS_MIN,
  VOICE_SEGMENT_MAX_CHARS,
  VOICE_MIME,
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
  /** Default `ELEVENLABS_DEFAULT_MODEL` (env) → `eleven_multilingual_v2`. */
  modelId: z.string().min(1).max(100).optional(),
  stability: z.number().min(0).max(1).optional(),
  similarityBoost: z.number().min(0).max(1).optional(),
  style: z.number().min(0).max(1).optional(),
  speed: z.number().min(0.7).max(1.2).optional(),
});
export type VoiceConfig = z.infer<typeof VoiceConfigSchema>;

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
});
export type VoiceDto = z.infer<typeof VoiceDtoSchema>;

/** Characters the provider bills = code points of every segment text actually sent. */
export function countVoiceCharacters(segments: readonly Pick<VoiceSegment, 'text'>[]): number {
  let total = 0;
  for (const segment of segments) total += Array.from(segment.text).length;
  return total;
}

/**
 * `costUsd = characters × usdPer1kChars / 1000` (env `ELEVENLABS_USD_PER_1K_CHARS`, default
 * {@link DEFAULT_ELEVENLABS_USD_PER_1K_CHARS}), rounded to 6 decimals. Stub runs record 0 themselves.
 */
export function voiceCostUsd(characters: number, usdPer1kChars: number): number {
  return roundUsd((characters * usdPer1kChars) / 1000);
}

export type SynthesizeVoiceInput = {
  /** The agent's lines (validated: 1–20 segments, each 1–500 characters). */
  segments: VoiceSegment[];
  /** From the template; the agent does not choose it. */
  voice: VoiceConfig;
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
