// MCP tool inputs/outputs for agent-service (contracts/09-agent-mcp-tools.md).
// Claude Agent SDK `tool(name, desc, shape, handler)` takes a raw zod shape → use the
// `*Shape` exports there; use the `*Schema` exports to validate elsewhere.
import { z } from 'zod';
import {
  MAX_PROMPT_CHARS,
  REF_IMAGES_HARD_CEILING,
  SCRATCH_MAX_FILE_CHARS,
  SCRIPT_ARG_MAX_CHARS,
  SCRIPT_MAX_ARGS,
} from './constants.js';
import { AspectRatioSchema } from './enums.js';
import { ErrorCodeSchema } from './errors.js';
import { VoiceSegmentsSchema } from './voice.js';

// --- get_project_context ---
export const GetProjectContextInputShape = {};
export const GetProjectContextInputSchema = z.object(GetProjectContextInputShape);
export type GetProjectContextInput = z.infer<typeof GetProjectContextInputSchema>;

// --- generate_video ---
export const GenerateVideoToolInputShape = {
  prompt: z.string().min(1).max(MAX_PROMPT_CHARS),
  /**
   * Customer image ids and/or `fixed:<key>` template images. The ORDER is the order the model
   * receives them (Image 1..N). ≥ 1 after merging: a template made only of fixed images passes
   * its `fixed:*` ids here.
   */
  referenceImageIds: z.array(z.string()).min(1).max(REF_IMAGES_HARD_CEILING), // the model's own limit is checked by api
  durationSec: z.number().int().optional(),
  aspectRatio: AspectRatioSchema.optional(),
};
export const GenerateVideoToolInputSchema = z.object(GenerateVideoToolInputShape);
export type GenerateVideoToolInput = z.infer<typeof GenerateVideoToolInputSchema>;

/**
 * Tool error. `message` is Vietnamese (agent relays it to the customer). Always set it —
 * for local timeouts use `DEFAULT_ERROR_MESSAGES.TIMEOUT`.
 */
export const ToolErrorSchema = z.object({
  code: ErrorCodeSchema,
  message: z.string(),
  retryAfterSec: z.number().int().nonnegative().optional(),
});
export type ToolError = z.infer<typeof ToolErrorSchema>;

/**
 * generate_video result, returned as JSON text; the tool never throws.
 * T-920: the tool returns right after the api accepted the job (`accepted`) and does NOT wait for the
 * video — the agent session is stopped by a hook and the media worker closes the run. The
 * `{ ok, videoUrl, durationSec }` branch is the pre-T-920 "waited for the video" result, kept so old
 * fakes/tests still parse; the real tool no longer produces it.
 */
export const GenerateVideoToolOutputSchema = z.union([
  z.object({ ok: z.literal(true), accepted: z.literal(true), jobId: z.string() }),
  z.object({ ok: z.literal(true), videoUrl: z.string(), durationSec: z.number().nullable() }),
  z.object({ error: ToolErrorSchema }),
]);
export type GenerateVideoToolOutput = z.infer<typeof GenerateVideoToolOutputSchema>;

// --- generate_voice (T-922) ---
/**
 * Voice-over of a template that has `voice`. The voice/model/settings come from the template (the agent
 * does not choose them); `projectId`/`runId` come from the tool closure.
 * T-928: ASYNCHRONOUS like `generate_video`. The input is validated at once and the tool returns
 * `{ ok, accepted, audioId }`; the api synthesizes the clip on the `voice.generate` queue and mixes it into
 * the video. The agent never receives (or waits for) audio facts. Once per run; may be called again
 * (≤ `VOICE_MAX_INVALID_PARAMS_ATTEMPTS` calls) only after `INVALID_PARAMS`.
 */
export const GenerateVoiceToolInputShape = {
  segments: VoiceSegmentsSchema,
};
export const GenerateVoiceToolInputSchema = z.object(GenerateVoiceToolInputShape);
export type GenerateVoiceToolInput = z.infer<typeof GenerateVoiceToolInputSchema>;

/**
 * generate_voice result (JSON text; the tool never throws). T-928: the real tool returns only the
 * `accepted` branch. The `{ ok, audioId, durationSec, characters, costUsd }` branch is the T-927
 * synchronous result, kept so old fakes/tests still parse; the real tool no longer produces it.
 */
export const GenerateVoiceToolOutputSchema = z.union([
  z.object({
    ok: z.literal(true),
    accepted: z.literal(true),
    /** `voice_clips._id` (pending until the worker finishes). */
    audioId: z.string(),
  }),
  z.object({
    ok: z.literal(true),
    /** `voice_clips._id`. */
    audioId: z.string(),
    durationSec: z.number().nonnegative().nullable(),
    characters: z.number().int().nonnegative(),
    costUsd: z.number().nonnegative(),
  }),
  z.object({ error: ToolErrorSchema }),
]);
export type GenerateVoiceToolOutput = z.infer<typeof GenerateVoiceToolOutputSchema>;

// --- run_script (T-918) ---
/**
 * Run ONE Python script that ships with a skill: `python3 -I <skill>/scripts/<name>.py <args>`.
 * No shell is involved, so `args` is a plain argv array (free text with quotes/`&`/`;` is safe).
 */
export const RunScriptInputShape = {
  /** `<skill>/scripts/<name>.py`, or the same path under the skills dir (absolute). */
  script: z.string().min(1).max(300),
  /** argv after the script. Path-like values must be inside the scratch dir or the skills dir. */
  args: z.array(z.string().max(SCRIPT_ARG_MAX_CHARS)).max(SCRIPT_MAX_ARGS).optional(),
};
export const RunScriptInputSchema = z.object(RunScriptInputShape);
export type RunScriptInput = z.infer<typeof RunScriptInputSchema>;

/** `ok` is true only for exit code 0; a non-zero exit still returns stdout/stderr (no `error`). */
export const RunScriptOutputSchema = z.union([
  z.object({
    ok: z.boolean(),
    exitCode: z.number().int().nullable(),
    stdout: z.string(),
    stderr: z.string(),
    truncated: z.boolean(),
    durationMs: z.number().int().nonnegative(),
  }),
  z.object({ error: ToolErrorSchema }),
]);
export type RunScriptOutput = z.infer<typeof RunScriptOutputSchema>;

// --- write_scratch (T-918) ---
/** Write one text file into this run's scratch dir (the only place the agent may write). */
export const WriteScratchInputShape = {
  /** Relative path inside the scratch dir, e.g. `script_v1.md` (max 3 segments, [A-Za-z0-9._-]). */
  path: z.string().min(1).max(120),
  content: z.string().max(SCRATCH_MAX_FILE_CHARS),
};
export const WriteScratchInputSchema = z.object(WriteScratchInputShape);
export type WriteScratchInput = z.infer<typeof WriteScratchInputSchema>;

export const WriteScratchOutputSchema = z.union([
  z.object({ ok: z.literal(true), path: z.string(), bytes: z.number().int().nonnegative() }),
  z.object({ error: ToolErrorSchema }),
]);
export type WriteScratchOutput = z.infer<typeof WriteScratchOutputSchema>;
