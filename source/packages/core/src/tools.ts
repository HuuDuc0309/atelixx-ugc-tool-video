// MCP tool inputs/outputs for agent-service (contracts/09-agent-mcp-tools.md).
// Claude Agent SDK `tool(name, desc, shape, handler)` takes a raw zod shape → use the
// `*Shape` exports there; use the `*Schema` exports to validate elsewhere.
import { z } from 'zod';
import { MAX_PROMPT_CHARS, MAX_REF_IMAGES } from './constants.js';
import { AspectRatioSchema } from './enums.js';
import { ErrorCodeSchema } from './errors.js';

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
  referenceImageIds: z.array(z.string()).min(1).max(MAX_REF_IMAGES),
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

/** generate_video result, returned as JSON text; the tool never throws. */
export const GenerateVideoToolOutputSchema = z.union([
  z.object({ ok: z.literal(true), videoUrl: z.string(), durationSec: z.number().nullable() }),
  z.object({ error: ToolErrorSchema }),
]);
export type GenerateVideoToolOutput = z.infer<typeof GenerateVideoToolOutputSchema>;
