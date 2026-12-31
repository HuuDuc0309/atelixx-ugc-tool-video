// BullMQ job payloads (contracts/07-queue-jobs.md). Queue names/options: constants.ts.
import { z } from 'zod';
import { IdSchema } from './common.js';
import { PROJECT_DEBUG_NOTE, VOICE_TEMPO_MAX, VOICE_TEMPO_MIN } from './constants.js';
import { ComposeFitModeSchema } from './enums.js';
import { VoiceConfigSchema } from './voice.js';

/** Queue `agent.run` — BullMQ jobId = runId. */
export const AgentRunJobSchema = z.object({
  runId: IdSchema,
  projectId: IdSchema,
  trigger: z.literal('create'),
});
export type AgentRunJob = z.infer<typeof AgentRunJobSchema>;

/** Queue `media.video` — BullMQ jobId = generationId. */
export const MediaVideoJobSchema = z.object({
  generationId: IdSchema,
  /**
   * T-911: true = run the fake provider and skip credit entirely. Informational only: the
   * worker decides from the stored `generation.stub`, so a stale/forged job cannot make a
   * paid generation free.
   */
  stub: z.boolean().optional(),
});
export type MediaVideoJob = z.infer<typeof MediaVideoJobSchema>;

/**
 * Queue `voice.generate` (api -> api worker, T-928) — BullMQ jobId = audioId (= `voice_clips._id`).
 * The clip row (`pending`) holds the lines; the job carries the template's voice config as it was when the
 * agent asked, so a template edit in between cannot change a clip that is already queued.
 */
export const VoiceGenerateJobSchema = z.object({
  audioId: IdSchema,
  runId: IdSchema,
  projectId: IdSchema,
  voice: VoiceConfigSchema,
});
export type VoiceGenerateJob = z.infer<typeof VoiceGenerateJobSchema>;

// --- video.compose / video.compose.result (T-922, contracts/07 + 14) ---

/** Gains (linear, 1 = unchanged) the video-service applies when mixing; defaults: `VIDEO_COMPOSE_MIX_DEFAULTS`. */
export const ComposeMixSchema = z.object({
  /** The video's own audio (music) while nobody speaks. */
  videoVolume: z.number().min(0).max(4),
  /** The video's own audio while the voice speaks (ducking). */
  duckedVideoVolume: z.number().min(0).max(4),
  voiceVolume: z.number().min(0).max(4),
});
export type ComposeMix = z.infer<typeof ComposeMixSchema>;

/** `fitAudio` request: when the voice is longer than `maxDurationSec` (the real video length), shorten it. */
export const ComposeFitSchema = z.object({
  mode: ComposeFitModeSchema,
  maxDurationSec: z.number().positive(),
});
export type ComposeFit = z.infer<typeof ComposeFitSchema>;

/** What `fitAudio` did (all zero/absent = the voice already fit). `removedSec`/`gaps` = trimmed silence. */
export const FitAppliedSchema = z.object({
  removedSec: z.number().nonnegative(),
  gaps: z.number().int().nonnegative(),
  /** `atempo` factor applied after trimming (1 = none, ≤ `FIT_AUDIO_DEFAULTS.maxTempo`). */
  tempoApplied: z.number().positive().optional(),
  /** Seconds cut off the end as a last resort. */
  hardTrimmedSec: z.number().nonnegative().optional(),
  /** T-939: the template's voice tempo applied to the whole track BEFORE any fitting (absent = 1). */
  voiceTempo: z.number().positive().optional(),
});
export type FitApplied = z.infer<typeof FitAppliedSchema>;

/**
 * Queue `video.compose` (api → video-service) — BullMQ jobId = generationId. Keys are MinIO keys in
 * the shared bucket; the service reads `videoKey` + `voiceKey` and writes `outputKey` (mp4).
 */
export const VideoComposeJobSchema = z.object({
  generationId: IdSchema,
  runId: IdSchema,
  projectId: IdSchema,
  videoKey: z.string().min(1),
  voiceKey: z.string().min(1),
  outputKey: z.string().min(1),
  mix: ComposeMixSchema,
  fit: ComposeFitSchema,
  /** T-939: `atempo` applied to the voice track before fitting (pitch kept). Absent = 1 (natural speed). */
  voiceTempo: z.number().min(VOICE_TEMPO_MIN).max(VOICE_TEMPO_MAX).optional(),
});
export type VideoComposeJob = z.infer<typeof VideoComposeJobSchema>;

/** Error of a failed compose. Known codes: `COMPOSE_FAILED` (default), `COMPOSE_INPUT_INVALID`, `COMPOSE_TIMEOUT`. */
export const ComposeErrorSchema = z.object({
  code: z.string().min(1).max(64),
  message: z.string().max(2000),
});
export type ComposeError = z.infer<typeof ComposeErrorSchema>;

const composeResultBase = { generationId: IdSchema, runId: IdSchema };

/**
 * Queue `video.compose.result` (video-service → api) — jobId = generationId, one per compose job.
 * `succeeded` carries the mixed file; `failed` carries the error and the api falls back to the raw video.
 */
export const VideoComposeResultSchema = z.discriminatedUnion('status', [
  z.object({
    ...composeResultBase,
    status: z.literal('succeeded'),
    outputKey: z.string().min(1),
    /** Length of the mixed file (= the video length). */
    durationSec: z.number().nonnegative().optional(),
    fitApplied: FitAppliedSchema.optional(),
  }),
  z.object({
    ...composeResultBase,
    status: z.literal('failed'),
    error: ComposeErrorSchema,
  }),
]);
export type VideoComposeResult = z.infer<typeof VideoComposeResultSchema>;
