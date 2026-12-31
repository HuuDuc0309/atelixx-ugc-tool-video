// Enums (contracts/00-glossary.md). Each enum exports:
//   const Xxx (readonly tuple) · type Xxx (union) · XxxSchema (zod enum)
import { z } from 'zod';

export const ProjectStatus = ['draft', 'running', 'completed', 'failed'] as const;
export type ProjectStatus = (typeof ProjectStatus)[number];
export const ProjectStatusSchema = z.enum(ProjectStatus);

export const RunTrigger = ['create'] as const;
export type RunTrigger = (typeof RunTrigger)[number];
export const RunTriggerSchema = z.enum(RunTrigger);

export const RunStatus = ['queued', 'running', 'completed', 'failed'] as const;
export type RunStatus = (typeof RunStatus)[number];
export const RunStatusSchema = z.enum(RunStatus);

export const GenerationStatus = ['queued', 'running', 'succeeded', 'failed'] as const;
export type GenerationStatus = (typeof GenerationStatus)[number];
export const GenerationStatusSchema = z.enum(GenerationStatus);

export const MessageRole = ['user', 'assistant', 'system'] as const;
export type MessageRole = (typeof MessageRole)[number];
export const MessageRoleSchema = z.enum(MessageRole);

export const LedgerType = ['reserve', 'deduct', 'refund'] as const;
export type LedgerType = (typeof LedgerType)[number];
export const LedgerTypeSchema = z.enum(LedgerType);

export const VideoProviderId = ['gemini', 'higgsfield', 'tein', 'rapidstory'] as const;
export type VideoProviderId = (typeof VideoProviderId)[number];
export const VideoProviderIdSchema = z.enum(VideoProviderId);

export const AspectRatio = ['9:16', '16:9'] as const;
export type AspectRatio = (typeof AspectRatio)[number];
export const AspectRatioSchema = z.enum(AspectRatio);

export const StatusStep = ['agent', 'prompt', 'video'] as const;
export type StatusStep = (typeof StatusStep)[number];
export const StatusStepSchema = z.enum(StatusStep);

export const StatusState = ['running', 'done', 'error'] as const;
export type StatusState = (typeof StatusState)[number];
export const StatusStateSchema = z.enum(StatusState);

/**
 * Admin debug timeline event kinds (T-911, contracts/09). Never sent to customers.
 * T-913 adds `thinking` (model reasoning block), `session` (SDK init: model/cwd/tools/…) and
 * `usage` (SDK result: turns, duration, tokens, cost).
 */
export const DebugEventKind = [
  'prompt',
  'assistant',
  'thinking',
  'tool_call',
  'tool_result',
  'file',
  'step',
  'error',
  'session',
  'usage',
] as const;
export type DebugEventKind = (typeof DebugEventKind)[number];
export const DebugEventKindSchema = z.enum(DebugEventKind);

// --- Voice-over (T-922, contracts/14) ---
/** Voice (text-to-speech) providers. Only ElevenLabs today. */
export const VoiceProviderId = ['elevenlabs'] as const;
export type VoiceProviderId = (typeof VoiceProviderId)[number];
export const VoiceProviderIdSchema = z.enum(VoiceProviderId);

/**
 * `voice_clips.status`: a failed clip is kept for audit (one clip per run). T-928: `pending` = accepted and
 * queued on `voice.generate` (an api worker is synthesizing it); the join waits for it.
 */
export const VoiceClipStatus = ['pending', 'succeeded', 'failed'] as const;
export type VoiceClipStatus = (typeof VoiceClipStatus)[number];
export const VoiceClipStatusSchema = z.enum(VoiceClipStatus);

/** `generations.compose.status`: `skipped` = no compose happened (no voice / no video-service). */
export const ComposeStatus = ['pending', 'succeeded', 'failed', 'skipped'] as const;
export type ComposeStatus = (typeof ComposeStatus)[number];
export const ComposeStatusSchema = z.enum(ComposeStatus);

/** `video.compose.result.status` (terminal only). */
export const ComposeResultStatus = ['succeeded', 'failed'] as const;
export type ComposeResultStatus = (typeof ComposeResultStatus)[number];
export const ComposeResultStatusSchema = z.enum(ComposeResultStatus);

/** How `fitAudio` shortens a voice track that is longer than the video (T-924). */
export const ComposeFitMode = ['trim-silence'] as const;
export type ComposeFitMode = (typeof ComposeFitMode)[number];
export const ComposeFitModeSchema = z.enum(ComposeFitMode);

/**
 * Codes of `generations.warnings[]` (admin/debug only, never shown to the customer):
 * `VOICE_FAILED` = the template has a voice but no usable voice clip → the raw video was delivered;
 * `COMPOSE_FAILED` = the video-service could not mix the voice in → the raw video was delivered.
 */
export const GenerationWarningCode = ['VOICE_FAILED', 'COMPOSE_FAILED'] as const;
export type GenerationWarningCode = (typeof GenerationWarningCode)[number];
export const GenerationWarningCodeSchema = z.enum(GenerationWarningCode);
