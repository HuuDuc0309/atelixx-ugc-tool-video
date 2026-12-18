// template.json + config/agent.json schemas (contracts/01-template.md).
import { z } from 'zod';
import {
  AGENT_MAX_TURNS,
  ApiPaths,
  FIELD_KEY_REGEX,
  MAX_REF_IMAGES,
  SLUG_REGEX,
} from './constants.js';
import { AspectRatioSchema, VideoProviderIdSchema } from './enums.js';
import { checkVideoParams, type VideoModelInfo } from './provider.js';

export const TextFieldSchema = z.object({
  key: z.string().regex(FIELD_KEY_REGEX),
  /** Vietnamese, shown to the customer. */
  label: z.string().min(1).max(80),
  placeholder: z.string().max(120).optional(),
  required: z.boolean().default(false),
  maxLength: z.number().int().min(1).max(1000).default(200),
  multiline: z.boolean().default(false),
});
export type TextField = z.infer<typeof TextFieldSchema>;

export const ImageSlotSchema = z
  .object({
    key: z.string().regex(FIELD_KEY_REGEX),
    label: z.string().min(1).max(80),
    /** e.g. "Chụp rõ mặt trước hộp sữa" */
    hint: z.string().max(200).optional(),
    min: z.number().int().min(0).max(6),
    max: z.number().int().min(1).max(6),
  })
  .refine((s) => s.min <= s.max, { message: 'min must be <= max', path: ['min'] });
export type ImageSlot = z.infer<typeof ImageSlotSchema>;

export const TemplateInputSchemaSchema = z.object({
  textFields: z.array(TextFieldSchema).max(10).default([]),
  imageSlots: z.array(ImageSlotSchema).min(1).max(6),
});
export type TemplateInputSchema = z.infer<typeof TemplateInputSchemaSchema>;

export const TemplateVideoParamsSchema = z.object({
  durationSec: z.number().int().min(1).max(30),
  aspectRatio: AspectRatioSchema.default('9:16'),
});
export type TemplateVideoParams = z.infer<typeof TemplateVideoParamsSchema>;

export const TemplateVideoSchema = z.object({
  provider: VideoProviderIdSchema,
  model: z.string().min(1),
  params: TemplateVideoParamsSchema,
  /**
   * Optional output resolution, one of the model's `output.resolutions`. Missing = provider
   * default. Set by admin on the template; the agent never chooses it.
   */
  resolution: z.string().min(1).optional(),
});
export type TemplateVideo = z.infer<typeof TemplateVideoSchema>;

export const TemplateAgentSchema = z.object({
  /** Model/combo name on 9router; null → config/agent.json defaultModel. */
  model: z.string().nullable().default(null),
});
export type TemplateAgent = z.infer<typeof TemplateAgentSchema>;

/**
 * template.json object shape WITHOUT the cross-field refines. Use only when you need
 * `.extend()/.pick()/.partial()` (zod v4 forbids those on refined objects); validate with
 * `TemplateSchema`.
 */
export const TemplateBaseSchema = z.object({
  slug: z.string().regex(SLUG_REGEX),
  name: z.string().min(1).max(80),
  description: z.string().max(300).default(''),
  /** File name inside the template folder. */
  cover: z.string().optional(),
  /** Preview video file name inside the template folder (.mp4/.webm), played on hover (T-910). */
  preview: z.string().optional(),
  /** false → hidden from the customer screen. */
  enabled: z.boolean().default(true),
  order: z.number().int().default(0),
  inputSchema: TemplateInputSchemaSchema,
  video: TemplateVideoSchema,
  agent: TemplateAgentSchema.default({ model: null }),
  instructionsFile: z.string().default('instructions.md'),
  /** Folder names in work_space/.claude/skills. */
  skills: z.array(z.string()).default([]),
  /** File names in work_space/rules/. */
  rules: z.array(z.string()).default([]),
});

/**
 * template.json. Includes the I/O-free refines from contract 01:
 * - keys unique within the template (across textFields + imageSlots)
 * - sum(imageSlots[].max) <= MAX_REF_IMAGES
 * Model-limit checks need the adapter list → use `validateTemplateAgainstModels`.
 * File-existence checks (instructionsFile, skills, rules) are done by api.
 */
export const TemplateSchema = TemplateBaseSchema.superRefine((t, ctx) => {
  const seen = new Set<string>();
  const keys = [
    ...t.inputSchema.textFields.map((f, i) => ({
      key: f.key,
      path: ['inputSchema', 'textFields', i, 'key'],
    })),
    ...t.inputSchema.imageSlots.map((s, i) => ({
      key: s.key,
      path: ['inputSchema', 'imageSlots', i, 'key'],
    })),
  ];
  for (const { key, path } of keys) {
    if (seen.has(key)) ctx.addIssue({ code: 'custom', message: `duplicate key "${key}"`, path });
    seen.add(key);
  }
  const totalMax = t.inputSchema.imageSlots.reduce((sum, s) => sum + s.max, 0);
  if (totalMax > MAX_REF_IMAGES) {
    ctx.addIssue({
      code: 'custom',
      message: `total imageSlots max (${totalMax}) exceeds MAX_REF_IMAGES (${MAX_REF_IMAGES})`,
      path: ['inputSchema', 'imageSlots'],
    });
  }
});
/** Parsed template (defaults applied). */
export type Template = z.infer<typeof TemplateSchema>;
/** Raw template.json shape before defaults (optional fields may be omitted). */
export type TemplateJsonInput = z.input<typeof TemplateSchema>;

/**
 * Model-limit refine (contract 01): provider/model exists in adapter list and
 * durationSec/aspectRatio/resolution are within the model's limits. Returns problems (empty = OK).
 */
export function validateTemplateAgainstModels(
  template: Template,
  models: readonly VideoModelInfo[],
): string[] {
  const { provider, model, params, resolution } = template.video;
  const info = models.find((m) => m.provider === provider && m.model === model);
  if (!info) return [`video model ${provider}/${model} is not available`];
  return checkVideoParams(info, {
    durationSec: params.durationSec,
    aspectRatio: params.aspectRatio,
    ...(resolution !== undefined ? { resolution } : {}),
  });
}

/** Customer-visible template (contract 01 "PublicTemplateDto"). */
export const PublicTemplateDtoSchema = z.object({
  slug: z.string(),
  name: z.string(),
  description: z.string(),
  /** `/api/templates/:slug/cover` or null. */
  coverUrl: z.string().nullable(),
  /** `/api/templates/:slug/preview` (HTTP Range) or null when the template has no preview video. */
  previewUrl: z.string().nullable().default(null),
  /** Length of the sample video (= `video.params.durationSec`); only set together with `previewUrl`. */
  previewDurationSec: z.number().int().positive().nullable().default(null),
  inputSchema: TemplateInputSchemaSchema,
});
export type PublicTemplateDto = z.infer<typeof PublicTemplateDtoSchema>;

export function toPublicTemplateDto(template: Template): PublicTemplateDto {
  return {
    slug: template.slug,
    name: template.name,
    description: template.description,
    coverUrl: template.cover ? ApiPaths.templateCover(template.slug) : null,
    previewUrl: template.preview ? ApiPaths.templatePreview(template.slug) : null,
    previewDurationSec: template.preview ? template.video.params.durationSec : null,
    inputSchema: template.inputSchema,
  };
}

/** work_space/config/agent.json */
export const AgentConfigSchema = z.object({
  /** Model/combo name on 9router. */
  defaultModel: z.string().min(1),
  maxTurns: z.number().int().min(1).max(50).default(AGENT_MAX_TURNS),
  /** Extra shared rules appended to the system prompt. */
  extraSystemPrompt: z.string().max(4000).default(''),
});
export type AgentConfig = z.infer<typeof AgentConfigSchema>;

/**
 * Agent model resolution order: template.agent.model → agentConfig.defaultModel → env AGENT_MODEL.
 * Returns null if none is set.
 */
export function resolveAgentModel(
  template: Pick<Template, 'agent'>,
  agentConfig: Pick<AgentConfig, 'defaultModel'> | null | undefined,
  envAgentModel?: string | null,
): string | null {
  return template.agent.model || agentConfig?.defaultModel || envAgentModel || null;
}
