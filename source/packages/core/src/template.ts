// template.json + config/agent.json schemas (contracts/01-template.md).
import { z } from 'zod';
import {
  AGENT_MAX_TURNS,
  ApiPaths,
  EXAMPLE_IMAGE_PREFIX,
  FIELD_KEY_REGEX,
  FIXED_REFERENCE_ID_PREFIX,
  REF_IMAGES_HARD_CEILING,
  SELECT_MAX_OPTIONS,
  SELECT_MIN_OPTIONS,
  SLUG_REGEX,
  type ImageMime,
} from './constants.js';
import { AspectRatioSchema, VideoProviderIdSchema } from './enums.js';
import { checkVideoParams, effectiveMaxRefImages, type VideoModelInfo } from './provider.js';
import { VoiceConfigSchema } from './voice.js';

/** `text` (default, backward compatible) or `select` (T-917: pick one of `options`). */
export const TextFieldTypeSchema = z.enum(['text', 'select']);
export type TextFieldType = z.infer<typeof TextFieldTypeSchema>;

/** One choice of a `select` field: `value` goes to `inputValues`/agent, `label` is what the customer sees. */
export const SelectOptionSchema = z.object({
  value: z.string().min(1).max(1000),
  /** Vietnamese, shown to the customer. */
  label: z.string().min(1).max(80),
});
export type SelectOption = z.infer<typeof SelectOptionSchema>;

export const TextFieldSchema = z.object({
  key: z.string().regex(FIELD_KEY_REGEX),
  /** Vietnamese, shown to the customer. */
  label: z.string().min(1).max(80),
  /** T-917: `select` renders a drop-down of `options`; missing = `text`. */
  type: TextFieldTypeSchema.default('text'),
  /** T-917: required for `select` (2–12 options, each value ≤ maxLength, values unique). */
  options: z.array(SelectOptionSchema).max(SELECT_MAX_OPTIONS).optional(),
  placeholder: z.string().max(120).optional(),
  required: z.boolean().default(false),
  maxLength: z.number().int().min(1).max(1000).default(200),
  multiline: z.boolean().default(false),
});
export type TextField = z.infer<typeof TextFieldSchema>;

/** Problems of a `select` field (empty = fine). Pure: shared by the template refine and the admin form. */
export function selectFieldProblems(field: Pick<TextField, 'type' | 'options' | 'maxLength'>): string[] {
  if (field.type !== 'select') return [];
  const options = field.options ?? [];
  const problems: string[] = [];
  if (options.length < SELECT_MIN_OPTIONS || options.length > SELECT_MAX_OPTIONS) {
    problems.push(`select needs ${SELECT_MIN_OPTIONS}-${SELECT_MAX_OPTIONS} options (got ${options.length})`);
  }
  const seen = new Set<string>();
  for (const option of options) {
    if (option.value.trim() === '') problems.push('select option value must not be blank');
    if (option.value.length > field.maxLength) {
      problems.push(`select option value "${option.value.slice(0, 20)}" is longer than maxLength ${field.maxLength}`);
    }
    if (seen.has(option.value)) problems.push(`duplicate select option value "${option.value.slice(0, 20)}"`);
    seen.add(option.value);
  }
  return problems;
}

/** File name of a slot's example image: `example-*.jpg|png|webp`, plain name inside the template folder. */
export const SlotExampleFileSchema = z
  .string()
  .regex(new RegExp(`^${EXAMPLE_IMAGE_PREFIX}[A-Za-z0-9_-]{1,80}\\.(jpg|png|webp)$`, 'i'));

const ImageSlotObjectSchema = z.object({
  key: z.string().regex(FIELD_KEY_REGEX),
  label: z.string().min(1).max(80),
  /** e.g. "Chụp rõ mặt trước hộp sữa" */
  hint: z.string().max(200).optional(),
  min: z.number().int().min(0).max(REF_IMAGES_HARD_CEILING),
  max: z.number().int().min(1).max(REF_IMAGES_HARD_CEILING),
  /**
   * T-936: example picture shown to the customer next to this slot ("what to upload"). Display
   * only: it is never an input of the agent or the video model.
   */
  example: SlotExampleFileSchema.optional(),
});

const minNotAboveMax = (s: { min: number; max: number }): boolean => s.min <= s.max;
const MIN_MAX_ISSUE = { message: 'min must be <= max', path: ['min'] };

export const ImageSlotSchema = ImageSlotObjectSchema.refine(minNotAboveMax, MIN_MAX_ISSUE);
export type ImageSlot = z.infer<typeof ImageSlotSchema>;

export const TemplateInputSchemaSchema = z.object({
  textFields: z.array(TextFieldSchema).max(10).default([]),
  /** T-917: may be empty (a template made only of `fixedReferences`). */
  imageSlots: z.array(ImageSlotSchema).max(REF_IMAGES_HARD_CEILING),
});
export type TemplateInputSchema = z.infer<typeof TemplateInputSchemaSchema>;

/** File name of a fixed image: plain name (no folder) inside the template folder, jpg/png/webp. */
const FIXED_REFERENCE_FILE_REGEX = /^[A-Za-z0-9][A-Za-z0-9._-]{0,98}\.(jpg|png|webp)$/i;

/**
 * Reference image shipped with the template (T-917), sent to the model on every run in addition
 * to the customer's images. Never shown to the customer. The agent sees it as id `fixed:<key>`.
 */
export const FixedReferenceSchema = z.object({
  key: z.string().regex(FIELD_KEY_REGEX),
  /** Image file in the template folder (jpg/png/webp). */
  file: z.string().regex(FIXED_REFERENCE_FILE_REGEX),
  /** Vietnamese, admin only. */
  label: z.string().min(1).max(80),
  /** English, for the agent: what this image is for (e.g. "size reference: the 4-pack held in a real adult hand"). */
  role: z.string().min(1).max(300),
});
export type FixedReference = z.infer<typeof FixedReferenceSchema>;

/** `referenceImageIds` entry for a fixed reference: `fixed:<key>`. */
export function fixedReferenceId(key: string): string {
  return `${FIXED_REFERENCE_ID_PREFIX}${key}`;
}

/** Key of a `fixed:<key>` id, or null when `id` is a customer image id. */
export function parseFixedReferenceId(id: string): string | null {
  if (!id.startsWith(FIXED_REFERENCE_ID_PREFIX)) return null;
  const key = id.slice(FIXED_REFERENCE_ID_PREFIX.length);
  return FIELD_KEY_REGEX.test(key) ? key : null;
}

const FIXED_REFERENCE_MIME: Readonly<Record<string, ImageMime>> = {
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

/** Mime of a fixed reference file by extension (null when unsupported). */
export function fixedReferenceMime(file: string): ImageMime | null {
  return FIXED_REFERENCE_MIME[file.slice(file.lastIndexOf('.') + 1).toLowerCase()] ?? null;
}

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
 * T-951: shot budget of a template's script (read by the script tools via `shot_config.json`).
 * Absent on a template = the skill's own defaults.
 */
const shotCount = z.number().int().min(4).max(15);
const claimShotCount = z.number().int().min(1).max(5);
export const ShotConfigSchema = z
  .object({
    minShots: shotCount,
    maxShots: shotCount,
    minClaimShots: claimShotCount,
    maxClaimShots: claimShotCount,
  })
  .refine((c) => c.minShots <= c.maxShots, { message: 'minShots must be <= maxShots', path: ['minShots'] })
  .refine((c) => c.minClaimShots <= c.maxClaimShots, {
    message: 'minClaimShots must be <= maxClaimShots',
    path: ['minClaimShots'],
  })
  .refine((c) => c.maxClaimShots <= c.maxShots, {
    message: 'maxClaimShots must be <= maxShots',
    path: ['maxClaimShots'],
  });
export type ShotConfig = z.infer<typeof ShotConfigSchema>;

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
  /** T-917: images shipped with the template, offered to the agent as `fixed:<key>` (position in the prompt = the agent's order). */
  fixedReferences: z.array(FixedReferenceSchema).max(REF_IMAGES_HARD_CEILING).default([]),
  video: TemplateVideoSchema,
  agent: TemplateAgentSchema.default({ model: null }),
  instructionsFile: z.string().default('instructions.md'),
  /** Folder names in work_space/.claude/skills. */
  skills: z.array(z.string()).default([]),
  /** File names in work_space/rules/. */
  rules: z.array(z.string()).default([]),
  /**
   * T-922: voice-over (VO) template. Present ⇒ the agent must call `generate_voice` and the api mixes
   * the clip into the video (contracts/14). Absent ⇒ the pre-T-922 flow, unchanged. Admin-only: never
   * part of `PublicTemplateDto`.
   */
  voice: VoiceConfigSchema.optional(),
  /** T-951: script shot budget, admin-only (never part of `PublicTemplateDto`). */
  shotConfig: ShotConfigSchema.optional(),
});

/**
 * template.json. Includes the I/O-free refines from contract 01:
 * - keys unique within the template (across textFields + imageSlots + fixedReferences)
 * - select fields have 2–12 unique options whose values fit maxLength
 * - sum(imageSlots[].max) + fixedReferences.length <= REF_IMAGES_HARD_CEILING
 * Model-limit checks (the real image limit) need the adapter list → use `validateTemplateAgainstModels`.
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
    ...t.fixedReferences.map((r, i) => ({
      key: r.key,
      path: ['fixedReferences', i, 'key'],
    })),
  ];
  for (const { key, path } of keys) {
    if (seen.has(key)) ctx.addIssue({ code: 'custom', message: `duplicate key "${key}"`, path });
    seen.add(key);
  }
  // T-936: an example image must never double as a fixed reference (those go to the video model).
  const examples = new Set(t.inputSchema.imageSlots.flatMap((s) => (s.example ? [s.example.toLowerCase()] : [])));
  t.fixedReferences.forEach((ref, i) => {
    if (examples.has(ref.file.toLowerCase())) {
      ctx.addIssue({
        code: 'custom',
        message: `"${ref.file}" is the example image of an image slot and cannot be a fixed reference`,
        path: ['fixedReferences', i, 'file'],
      });
    }
  });
  t.inputSchema.textFields.forEach((field, i) => {
    for (const message of selectFieldProblems(field)) {
      ctx.addIssue({ code: 'custom', message, path: ['inputSchema', 'textFields', i, 'options'] });
    }
  });
  const totalMax = t.inputSchema.imageSlots.reduce((sum, s) => sum + s.max, 0) + t.fixedReferences.length;
  if (totalMax > REF_IMAGES_HARD_CEILING) {
    ctx.addIssue({
      code: 'custom',
      message: `total reference images (imageSlots max + fixedReferences = ${totalMax}) exceeds REF_IMAGES_HARD_CEILING (${REF_IMAGES_HARD_CEILING})`,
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
  const problems = checkVideoParams(info, {
    durationSec: params.durationSec,
    aspectRatio: params.aspectRatio,
    ...(resolution !== undefined ? { resolution } : {}),
  });
  // T-917: fixed + customer images must fit the chosen model (the most a submit can send, and
  // the least a template can ever reach).
  const fixed = template.fixedReferences.length;
  const slotsMax = template.inputSchema.imageSlots.reduce((sum, s) => sum + s.max, 0);
  const limit = effectiveMaxRefImages(info);
  if (fixed + slotsMax > limit) {
    problems.push(
      `reference images exceed the limit of ${limit} for ${provider}/${model} (fixedReferences ${fixed} + imageSlots max ${slotsMax})`,
    );
  }
  if (fixed + slotsMax < info.minRefImages) {
    problems.push(
      `reference images below the minimum of ${info.minRefImages} for ${provider}/${model} (fixedReferences ${fixed} + imageSlots max ${slotsMax})`,
    );
  }
  return problems;
}

/** Image slot as the customer sees it: the stored `example` file name is replaced by a URL. */
export const PublicImageSlotSchema = ImageSlotObjectSchema.omit({ example: true })
  .extend({
    /** T-936: `/api/templates/:slug/slots/:slotKey/example?v=…`; null when the slot has no example. */
    exampleUrl: z.string().nullable().optional(),
  })
  .refine(minNotAboveMax, MIN_MAX_ISSUE);
export type PublicImageSlot = z.infer<typeof PublicImageSlotSchema>;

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
  inputSchema: TemplateInputSchemaSchema.extend({
    imageSlots: z.array(PublicImageSlotSchema).max(REF_IMAGES_HARD_CEILING),
  }),
});
export type PublicTemplateDto = z.infer<typeof PublicTemplateDtoSchema>;

function slotExampleUrl(
  slug: string,
  slot: Pick<ImageSlot, 'key' | 'example'>,
  versions: Readonly<Record<string, string>> | undefined,
): string | null {
  if (!slot.example) return null;
  if (!versions) return ApiPaths.templateSlotExample(slug, slot.key);
  // `hasOwn`: a slot may legally be called "constructor".
  return Object.hasOwn(versions, slot.key)
    ? ApiPaths.templateSlotExample(slug, slot.key, versions[slot.key])
    : null;
}

/**
 * `exampleVersions` (T-936): slotKey → cache-busting token of every example image that really
 * exists on disk. When given, a slot missing from it gets `exampleUrl: null`.
 */
export function toPublicTemplateDto(
  template: Template,
  exampleVersions?: Readonly<Record<string, string>>,
): PublicTemplateDto {
  return {
    slug: template.slug,
    name: template.name,
    description: template.description,
    coverUrl: template.cover ? ApiPaths.templateCover(template.slug) : null,
    previewUrl: template.preview ? ApiPaths.templatePreview(template.slug) : null,
    previewDurationSec: template.preview ? template.video.params.durationSec : null,
    inputSchema: {
      textFields: template.inputSchema.textFields,
      imageSlots: template.inputSchema.imageSlots.map(({ example, ...slot }) => ({
        ...slot,
        exampleUrl: slotExampleUrl(template.slug, { key: slot.key, example }, exampleVersions),
      })),
    },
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
