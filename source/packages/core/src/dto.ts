// REST DTOs: public (contracts/04), admin (contracts/05), internal (contracts/06).
// Convention: request body/query → `XxxReqSchema` / `XxxQuerySchema`; response → `XxxRes`.
// All times are ISO strings. Response schemas are provided too so web can parse if it wants.
import { z } from 'zod';
import { InputValuesSchema, IdSchema } from './common.js';
import {
  ALLOWED_IMAGE_MIME,
  DEBUG_FIELD_MAX_CHARS,
  MAX_IMAGE_BYTES,
  MAX_NOTE_CHARS,
  MAX_PROMPT_CHARS,
  REF_IMAGES_HARD_CEILING,
  SLUG_REGEX,
  VOICE_TEMPO_MAX,
  VOICE_TEMPO_MIN,
  WORKSPACE_ALLOWED_EXTENSIONS,
} from './constants.js';
import { GenerationCostsSchema } from './costs.js';
import {
  AspectRatioSchema,
  ComposeStatusSchema,
  DebugEventKindSchema,
  GenerationStatusSchema,
  MessageRoleSchema,
  ProjectStatusSchema,
  RunStatusSchema,
  VideoProviderIdSchema,
  VoiceClipStatusSchema,
} from './enums.js';
import { ErrorCodeSchema, ErrorInfoSchema } from './errors.js';
import {
  AssistantMessagePayloadSchema,
  DebugEventPayloadSchema,
  StatusPayloadSchema,
} from './events.js';
import { ComposeErrorSchema, FitAppliedSchema } from './jobs.js';
import { GenerationWarningSchema, ScriptMetaSchema } from './models.js';
import { EffectiveVideoLimitsSchema, ProviderCostSchema, VideoModelInfoSchema } from './provider.js';
import {
  AgentConfigSchema,
  PublicTemplateDtoSchema,
  ShotConfigSchema,
  TemplateBaseSchema,
  TemplateSchema,
  type TemplateInputSchema,
} from './template.js';
import { VoiceDtoSchema, VoiceModelInfoSchema, VoiceSegmentSchema, VoiceSegmentsSchema } from './voice.js';

// =====================================================================================
// Public (contracts/04-rest-api-public.md)
// =====================================================================================

/** `{ id, slot, url }` — url = /api/projects/:id/images/:imageId */
export const ReferenceImageDtoSchema = z.object({
  id: z.string(),
  slot: z.string(),
  url: z.string(),
});
export type ReferenceImageDto = z.infer<typeof ReferenceImageDtoSchema>;

export const ProjectDtoSchema = z.object({
  id: z.string(),
  title: z.string(),
  templateSlug: z.string(),
  status: ProjectStatusSchema,
  inputValues: InputValuesSchema,
  note: z.string(),
  referenceImages: z.array(ReferenceImageDtoSchema),
  createdAt: z.string(),
  updatedAt: z.string(),
  completedAt: z.string().nullable(),
});
export type ProjectDto = z.infer<typeof ProjectDtoSchema>;

export const MessageDtoSchema = z.object({
  id: z.string(),
  role: MessageRoleSchema,
  text: z.string(),
  createdAt: z.string(),
});
export type MessageDto = z.infer<typeof MessageDtoSchema>;

export const RunDtoSchema = z.object({
  id: z.string(),
  status: RunStatusSchema,
  error: ErrorInfoSchema.nullable(),
  createdAt: z.string(),
  finishedAt: z.string().nullable(),
});
export type RunDto = z.infer<typeof RunDtoSchema>;

export const VideoResultDtoSchema = z.object({
  generationId: z.string(),
  status: GenerationStatusSchema,
  /** /api/projects/:id/video when succeeded. */
  videoUrl: z.string().nullable(),
  durationSec: z.number().nullable(),
  error: ErrorInfoSchema.nullable(),
});
export type VideoResultDto = z.infer<typeof VideoResultDtoSchema>;

export const ProjectSummaryDtoSchema = ProjectDtoSchema.pick({
  id: true,
  title: true,
  templateSlug: true,
  status: true,
  createdAt: true,
}).extend({ thumbnailUrl: z.string().nullable() });
export type ProjectSummaryDto = z.infer<typeof ProjectSummaryDtoSchema>;

// GET /api/templates
export const ListTemplatesResSchema = z.object({ templates: z.array(PublicTemplateDtoSchema) });
export type ListTemplatesRes = z.infer<typeof ListTemplatesResSchema>;

// POST /api/projects
export const CreateProjectReqSchema = z.object({ templateSlug: z.string().min(1) });
export type CreateProjectReq = z.infer<typeof CreateProjectReqSchema>;
export const CreateProjectResSchema = z.object({ project: ProjectDtoSchema });
export type CreateProjectRes = z.infer<typeof CreateProjectResSchema>;

// GET /api/projects?limit=20&cursor=<createdAt ISO>
export const ListProjectsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  /** createdAt ISO of the last item of the previous page. */
  cursor: z.string().min(1).optional(),
});
export type ListProjectsQuery = z.infer<typeof ListProjectsQuerySchema>;
export const ListProjectsResSchema = z.object({
  projects: z.array(ProjectSummaryDtoSchema),
  nextCursor: z.string().nullable(),
});
export type ListProjectsRes = z.infer<typeof ListProjectsResSchema>;

// GET /api/projects/:id
export const GetProjectResSchema = z.object({
  project: ProjectDtoSchema,
  template: PublicTemplateDtoSchema,
  messages: z.array(MessageDtoSchema),
  run: RunDtoSchema.nullable(),
  result: VideoResultDtoSchema.nullable(),
  /** For opening SSE with Last-Event-ID. 0 if no event yet. */
  lastEventSeq: z.number().int().nonnegative(),
});
export type GetProjectRes = z.infer<typeof GetProjectResSchema>;

// POST /api/projects/:id/submit (multipart/form-data)
/** Multipart part name for images of a slot: `images[<slotKey>]`. */
export function submitImageFieldName(slotKey: string): string {
  return `images[${slotKey}]`;
}
/** Extract slotKey from a multipart part name `images[<slotKey>]`, or null. */
export function parseSubmitImageFieldName(fieldName: string): string | null {
  const m = /^images\[([a-zA-Z][a-zA-Z0-9_]{0,39})\]$/.exec(fieldName);
  return m?.[1] ?? null;
}

function parseJsonString(v: unknown): unknown {
  if (typeof v !== 'string') return v;
  try {
    return JSON.parse(v);
  } catch {
    return v;
  }
}

/**
 * Non-file multipart parts. `inputValues` accepts the JSON string sent in multipart
 * (or an already-parsed object). Images are validated with `validateSubmission`.
 */
export const SubmitProjectReqSchema = z.object({
  inputValues: z.preprocess(parseJsonString, InputValuesSchema).default({}),
  note: z.string().max(MAX_NOTE_CHARS).default(''),
});
export type SubmitProjectReq = z.infer<typeof SubmitProjectReqSchema>;

export const SubmitProjectResSchema = z.object({ runId: z.string() });
export type SubmitProjectRes = z.infer<typeof SubmitProjectResSchema>;

/** Uploaded image metadata for submission validation. */
export type SubmissionImage = { slot: string; mime: string; size: number };

export type SubmissionIssue = {
  /** `inputValues.<key>`, `images.<slot>`, `note` */
  field: string;
  /** Vietnamese, safe to show to the customer. */
  message: string;
};

/** Extra limits for {@link validateSubmission} that the template's `inputSchema` alone does not carry. */
export type SubmissionLimits = {
  /** Template fixed reference images (T-917): they take room from the same per-model image budget. */
  fixedCount?: number;
  /** Most reference images of the template's video model (unknown model: `REF_IMAGES_HARD_CEILING`). */
  maxImages?: number;
};

/**
 * Validate a submission against `template.inputSchema` (contract 04): required, maxLength,
 * `select` value ∈ options, images per slot in [min,max], mime, size, note length, unknown
 * keys/slots, customer images + fixed images ≤ model limit.
 * Pure — usable by web (client-side) and api. Empty array = valid.
 */
export function validateSubmission(
  inputSchema: TemplateInputSchema,
  submission: {
    inputValues: Record<string, string>;
    note?: string;
    images: readonly SubmissionImage[];
  },
  limits: SubmissionLimits = {},
): SubmissionIssue[] {
  const issues: SubmissionIssue[] = [];
  const fieldKeys = new Set(inputSchema.textFields.map((f) => f.key));
  for (const f of inputSchema.textFields) {
    const value = submission.inputValues[f.key] ?? '';
    if (f.required && value.trim() === '') {
      issues.push({
        field: `inputValues.${f.key}`,
        message: f.type === 'select' ? `Vui lòng chọn "${f.label}".` : `Vui lòng nhập "${f.label}".`,
      });
    } else if (f.type === 'select') {
      if (value !== '' && !(f.options ?? []).some((option) => option.value === value)) {
        issues.push({ field: `inputValues.${f.key}`, message: `"${f.label}": lựa chọn không hợp lệ.` });
      }
    } else if (value.length > f.maxLength) {
      issues.push({
        field: `inputValues.${f.key}`,
        message: `"${f.label}" tối đa ${f.maxLength} ký tự.`,
      });
    }
  }
  for (const key of Object.keys(submission.inputValues)) {
    if (!fieldKeys.has(key))
      issues.push({ field: `inputValues.${key}`, message: `Trường "${key}" không hợp lệ.` });
  }
  if ((submission.note ?? '').length > MAX_NOTE_CHARS) {
    issues.push({ field: 'note', message: `Ghi chú tối đa ${MAX_NOTE_CHARS} ký tự.` });
  }
  const slotKeys = new Set(inputSchema.imageSlots.map((s) => s.key));
  for (const s of inputSchema.imageSlots) {
    const imgs = submission.images.filter((i) => i.slot === s.key);
    if (imgs.length < s.min) {
      issues.push({ field: `images.${s.key}`, message: `"${s.label}" cần ít nhất ${s.min} ảnh.` });
    } else if (imgs.length > s.max) {
      issues.push({ field: `images.${s.key}`, message: `"${s.label}" tối đa ${s.max} ảnh.` });
    }
    for (const img of imgs) {
      if (!(ALLOWED_IMAGE_MIME as readonly string[]).includes(img.mime)) {
        issues.push({
          field: `images.${s.key}`,
          message: `"${s.label}": chỉ nhận ảnh JPG, PNG hoặc WEBP.`,
        });
      }
      if (img.size > MAX_IMAGE_BYTES) {
        issues.push({
          field: `images.${s.key}`,
          message: `"${s.label}": mỗi ảnh tối đa ${Math.round(MAX_IMAGE_BYTES / (1024 * 1024))} MB.`,
        });
      }
    }
  }
  for (const img of submission.images) {
    if (!slotKeys.has(img.slot))
      issues.push({ field: `images.${img.slot}`, message: 'Ảnh không đúng mục yêu cầu.' });
  }
  const room = (limits.maxImages ?? REF_IMAGES_HARD_CEILING) - (limits.fixedCount ?? 0);
  if (submission.images.length > room) {
    issues.push({
      field: 'images',
      message: room > 0 ? `Tối đa ${room} ảnh.` : 'Mẫu này không nhận thêm ảnh.',
    });
  }
  return issues;
}

// GET /api/credit
export const GetCreditResSchema = z.object({
  /** T-933: the signed-in person's own wallet (`user:<id>`); `default` only when AUTH_REQUIRED=false. */
  accountId: z.string().min(1),
  balance: z.number(),
});
export type GetCreditRes = z.infer<typeof GetCreditResSchema>;

// =====================================================================================
// Admin (contracts/05-rest-api-admin.md)
// =====================================================================================

/** Lexical safety check for a work_space-relative file path (no I/O; api must still check symlinks). */
export function isSafeWorkspacePath(path: string): boolean {
  if (!path || path.includes('\0') || path.includes('\\')) return false;
  if (path.startsWith('/') || /^[a-zA-Z]:/.test(path)) return false;
  const segments = path.split('/');
  if (segments.some((s) => s === '' || s === '.' || s === '..')) return false;
  const lower = path.toLowerCase();
  return WORKSPACE_ALLOWED_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

export const WorkspacePathSchema = z
  .string()
  .min(1)
  .refine(isSafeWorkspacePath, { message: 'unsafe or unsupported work_space path' });

/** Query `?path=<relative>` for GET/PUT/DELETE /api/admin/files and /files/history. */
export const WorkspacePathQuerySchema = z.object({ path: WorkspacePathSchema });
export type WorkspacePathQuery = z.infer<typeof WorkspacePathQuerySchema>;

// GET /api/admin/templates
/**
 * Admin list item (`Template & { version, valid, errors }`). Valid templates are a full
 * `Template` (errors = []); invalid ones (valid=false) carry `slug` = folder name, `name` if
 * readable, plus whatever raw template.json fields could be read (loose, unvalidated).
 */
export const AdminTemplateDtoSchema = z.discriminatedUnion('valid', [
  TemplateBaseSchema.extend({
    version: z.string(),
    valid: z.literal(true),
    errors: z.array(z.string()),
  }),
  z.looseObject({
    slug: z.string(),
    name: z.string().optional(),
    version: z.string(),
    valid: z.literal(false),
    errors: z.array(z.string()),
  }),
]);
export type AdminTemplateDto = z.infer<typeof AdminTemplateDtoSchema>;
export const ListAdminTemplatesResSchema = z.object({ templates: z.array(AdminTemplateDtoSchema) });
export type ListAdminTemplatesRes = z.infer<typeof ListAdminTemplatesResSchema>;

// POST /api/admin/templates
export const CreateTemplateReqSchema = z.object({
  slug: z.string().regex(SLUG_REGEX),
  name: z.string().min(1).max(80),
  copyFrom: z.string().regex(SLUG_REGEX).optional(),
});
export type CreateTemplateReq = z.infer<typeof CreateTemplateReqSchema>;
export const CreateTemplateResSchema = z.object({ template: TemplateSchema });
export type CreateTemplateRes = z.infer<typeof CreateTemplateResSchema>;

// DELETE /api/admin/templates/:slug (T-916)
/** `confirmSlug` must equal the `:slug` path param (guards against deleting the wrong template). */
export const DeleteTemplateReqSchema = z.object({ confirmSlug: z.string().min(1) });
export type DeleteTemplateReq = z.infer<typeof DeleteTemplateReqSchema>;
export const DeleteTemplateResSchema = z.object({
  slug: z.string(),
  /** Files removed from `templates/<slug>/`. */
  removedFiles: z.number().int().nonnegative(),
  /** Backup files removed from `.versions/**` (path `templates/<slug>/...`). */
  removedBackups: z.number().int().nonnegative(),
  /** Shared resources the template referenced; they are NOT deleted. */
  sharedRefs: z.object({
    skills: z.array(z.string()),
    rules: z.array(z.string()),
  }),
});
export type DeleteTemplateRes = z.infer<typeof DeleteTemplateResSchema>;

// PUT|DELETE /api/admin/templates/:slug/slots/:slotKey/example (T-936)
export const SlotExampleResSchema = z.object({
  slug: z.string(),
  slotKey: z.string(),
  /** File name now stored in `inputSchema.imageSlots[].example`; null after removal. */
  example: z.string().nullable(),
});
export type SlotExampleRes = z.infer<typeof SlotExampleResSchema>;

// GET /api/admin/templates/:slug/files
export const WorkspaceFileInfoSchema = z.object({
  /** Relative to the template folder. */
  path: z.string(),
  size: z.number().int().nonnegative(),
  updatedAt: z.string(),
});
export type WorkspaceFileInfo = z.infer<typeof WorkspaceFileInfoSchema>;
export const ListTemplateFilesResSchema = z.object({ files: z.array(WorkspaceFileInfoSchema) });
export type ListTemplateFilesRes = z.infer<typeof ListTemplateFilesResSchema>;

// GET /api/admin/files?path= (text files; images are returned as binary)
export const ReadFileResSchema = z.object({
  path: z.string(),
  content: z.string(),
  updatedAt: z.string(),
});
export type ReadFileRes = z.infer<typeof ReadFileResSchema>;

// PUT /api/admin/files?path= (JSON body for text; multipart `file` for cover images)
export const WriteFileReqSchema = z.object({ content: z.string() });
export type WriteFileReq = z.infer<typeof WriteFileReqSchema>;
export const WriteFileResSchema = z.object({
  path: z.string(),
  updatedAt: z.string(),
  backupPath: z.string(),
});
export type WriteFileRes = z.infer<typeof WriteFileResSchema>;

// DELETE /api/admin/files?path=
export const DeleteFileResSchema = z.object({ path: z.string(), backupPath: z.string() });
export type DeleteFileRes = z.infer<typeof DeleteFileResSchema>;

// GET /api/admin/files/tree
export const FileTreeEntrySchema = z.object({ path: z.string(), type: z.enum(['file', 'dir']) });
export type FileTreeEntry = z.infer<typeof FileTreeEntrySchema>;
export const FileTreeResSchema = z.object({ tree: z.array(FileTreeEntrySchema) });
export type FileTreeRes = z.infer<typeof FileTreeResSchema>;

// GET /api/admin/files/history?path=
export const FileVersionDtoSchema = z.object({ backupPath: z.string(), createdAt: z.string() });
export type FileVersionDto = z.infer<typeof FileVersionDtoSchema>;
export const FileHistoryResSchema = z.object({ versions: z.array(FileVersionDtoSchema) });
export type FileHistoryRes = z.infer<typeof FileHistoryResSchema>;

// --- folder operations (T-905) -------------------------------------------------------
/**
 * Lexical safety check for a work_space-relative **folder** path: same rules as
 * {@link isSafeWorkspacePath} minus the file-extension requirement.
 */
export function isSafeWorkspaceDirPath(path: string): boolean {
  if (!path || path.includes('\0') || path.includes('\\')) return false;
  if (path.startsWith('/') || /^[a-zA-Z]:/.test(path)) return false;
  return path.split('/').every((s) => s !== '' && s !== '.' && s !== '..');
}

export const WorkspaceDirPathSchema = z
  .string()
  .min(1)
  .refine(isSafeWorkspaceDirPath, { message: 'unsafe work_space folder path' });

/**
 * Query `?path=` for DELETE /api/admin/files (T-905): a file **or** a folder. Lexical only —
 * the api decides which one exists and applies the matching rule set.
 */
export const WorkspaceEntryPathQuerySchema = z.object({ path: WorkspaceDirPathSchema });
export type WorkspaceEntryPathQuery = z.infer<typeof WorkspaceEntryPathQuerySchema>;

// POST /api/admin/files/mkdir
export const CreateDirReqSchema = z.object({ path: WorkspaceDirPathSchema });
export type CreateDirReq = z.infer<typeof CreateDirReqSchema>;
export const CreateDirResSchema = z.object({ path: z.string() });
export type CreateDirRes = z.infer<typeof CreateDirResSchema>;

// POST /api/admin/files/rename (file or folder — the api checks which one exists)
export const RenameFileReqSchema = z.object({
  path: WorkspaceDirPathSchema,
  newPath: WorkspaceDirPathSchema,
});
export type RenameFileReq = z.infer<typeof RenameFileReqSchema>;
export const RenameFileResSchema = z.object({ path: z.string(), newPath: z.string() });
export type RenameFileRes = z.infer<typeof RenameFileResSchema>;

// POST /api/admin/files/restore — response = WriteFileRes (backupPath = backup of the replaced version)
export const RestoreFileReqSchema = z.object({
  path: WorkspacePathSchema,
  backupPath: z.string().min(1),
});
export type RestoreFileReq = z.infer<typeof RestoreFileReqSchema>;
export const RestoreFileResSchema = WriteFileResSchema;
export type RestoreFileRes = WriteFileRes;

// GET /api/admin/llm-models
export const LlmModelDtoSchema = z.object({ id: z.string(), ownedBy: z.string().optional() });
export type LlmModelDto = z.infer<typeof LlmModelDtoSchema>;
export const ListLlmModelsResSchema = z.object({ models: z.array(LlmModelDtoSchema) });
export type ListLlmModelsRes = z.infer<typeof ListLlmModelsResSchema>;

// GET /api/admin/video-models
/**
 * VideoModelInfo + `configured` (= adapter has its env key) + `effectiveLimits` (T-921: what the
 * api really runs the model at, after env VIDEO_LIMITS > catalog > default and the -1 buffer).
 * Same shape as listVideoModels().
 */
export const AdminVideoModelDtoSchema = VideoModelInfoSchema.extend({
  configured: z.boolean(),
  effectiveLimits: EffectiveVideoLimitsSchema.optional(),
});
export type AdminVideoModelDto = z.infer<typeof AdminVideoModelDtoSchema>;
export const ListVideoModelsResSchema = z.object({ models: z.array(AdminVideoModelDtoSchema) });
export type ListVideoModelsRes = z.infer<typeof ListVideoModelsResSchema>;

// GET /api/admin/generations
export const ListGenerationsQuerySchema = z.object({
  templateSlug: z.string().min(1).optional(),
  model: z.string().min(1).optional(),
  agentModel: z.string().min(1).optional(),
  status: GenerationStatusSchema.optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  /** createdAt ISO of the last item of the previous page. */
  cursor: z.string().min(1).optional(),
});
export type ListGenerationsQuery = z.infer<typeof ListGenerationsQuerySchema>;

/** T-922: compose state as admin sees it (no storage keys). */
export const GenerationComposeDtoSchema = z.object({
  status: ComposeStatusSchema,
  error: ComposeErrorSchema.optional(),
  fitApplied: FitAppliedSchema.optional(),
});
export type GenerationComposeDto = z.infer<typeof GenerationComposeDtoSchema>;

/** T-922: a voice clip as admin sees it (`GET /api/admin/debug/runs/:runId`). */
export const VoiceClipDtoSchema = z.object({
  /** audioId */
  id: z.string(),
  status: VoiceClipStatusSchema,
  durationSec: z.number().nonnegative().nullable(),
  characters: z.number().int().nonnegative(),
  costUsd: z.number().nonnegative(),
  voiceId: z.string(),
  modelId: z.string(),
  segments: z.array(VoiceSegmentSchema),
  error: ErrorInfoSchema.nullable(),
  stub: z.boolean(),
});
export type VoiceClipDto = z.infer<typeof VoiceClipDtoSchema>;

// GET /api/admin/voices (T-922; T-928: models that speak Vietnamese + the default model)
export const ListVoicesResSchema = z.object({
  voices: z.array(VoiceDtoSchema),
  /** T-928: models the template editor may suggest — ONLY models that support Vietnamese. */
  models: z.array(VoiceModelInfoSchema).optional(),
  /** T-928: `ELEVENLABS_DEFAULT_MODEL`. */
  defaultModelId: z.string().optional(),
});
export type ListVoicesRes = z.infer<typeof ListVoicesResSchema>;

export const GenerationLogDtoSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  templateSlug: z.string(),
  templateVersion: z.string().nullable(),
  provider: VideoProviderIdSchema,
  model: z.string(),
  agentModel: z.string().nullable(),
  masterPrompt: z.string(),
  referenceImages: z.array(ReferenceImageDtoSchema),
  params: z.object({
    durationSec: z.number().int(),
    aspectRatio: AspectRatioSchema,
    resolution: z.string().optional(),
  }),
  status: GenerationStatusSchema,
  error: ErrorInfoSchema.nullable(),
  estimatedCost: z.number(),
  actualCost: z.number().nullable(),
  /** T-955: `estimatedCost` / `actualCost` (credit) in USD, converted by the api for the admin app. */
  estimatedCostUsd: z.number().optional(),
  actualCostUsd: z.number().nullable().optional(),
  /** Real provider cost (USD) when reported, for reconciliation. */
  providerCost: ProviderCostSchema.nullable().optional(),
  videoUrl: z.string().nullable(),
  /** T-922: USD breakdown (video / voice / total); absent on generations without it. */
  costs: GenerationCostsSchema.optional(),
  /** T-922: admin-only warnings (`VOICE_FAILED`, `COMPOSE_FAILED`). Absent/empty = none. */
  warnings: z.array(GenerationWarningSchema).optional(),
  /** T-922: voice compose state (absent = template without voice). */
  compose: GenerationComposeDtoSchema.optional(),
  createdAt: z.string(),
  /** finishedAt - startedAt (ms), null if not finished. */
  durationMs: z.number().nullable(),
});
export type GenerationLogDto = z.infer<typeof GenerationLogDtoSchema>;
export const ListGenerationsResSchema = z.object({
  items: z.array(GenerationLogDtoSchema),
  nextCursor: z.string().nullable(),
});
export type ListGenerationsRes = z.infer<typeof ListGenerationsResSchema>;

// GET /api/admin/generations/:id
export const GenerationDetailDtoSchema = GenerationLogDtoSchema.extend({
  inputValues: InputValuesSchema,
  note: z.string(),
  messages: z.array(MessageDtoSchema),
});
export type GenerationDetailDto = z.infer<typeof GenerationDetailDtoSchema>;

// --- admin debug E2E (T-911, contracts/05) ------------------------------------------

/**
 * POST /api/admin/debug/runs — admin only. `debug` is always true for these projects.
 * Two body forms (contracts/05): JSON (this schema; reference images = sample files of the
 * template folder) or multipart/form-data (T-913: same fields, `inputValues` as a JSON string,
 * `stub` as "true"/"false", plus `images[<slotKey>]` files; a slot without an upload falls
 * back to its sample image).
 */
export const CreateDebugRunReqSchema = z.object({
  templateSlug: z.string().min(1),
  /** Same shape the customer submit sends (validated against the template). */
  inputValues: InputValuesSchema.default({}),
  note: z.string().max(MAX_NOTE_CHARS).default(''),
  /** Sample images of the template folder fill any slot the request did not upload. */
  stub: z.boolean().default(true),
});
export type CreateDebugRunReq = z.infer<typeof CreateDebugRunReqSchema>;

export const CreateDebugRunResSchema = z.object({
  projectId: z.string(),
  runId: z.string(),
});
export type CreateDebugRunRes = z.infer<typeof CreateDebugRunResSchema>;

/** One admin debug timeline entry (contracts/09). `input`/`output` are truncated JSON. */
export const DebugEventDtoSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  runId: z.string(),
  seq: z.number().int().positive(),
  kind: DebugEventKindSchema,
  /** Tool name, skill name, file path, step name… */
  name: z.string().nullable(),
  input: z.string().max(DEBUG_FIELD_MAX_CHARS).nullable(),
  output: z.string().max(DEBUG_FIELD_MAX_CHARS).nullable(),
  /** T-913: pairs a tool_call with its tool_result (null for other kinds / older rows). */
  toolUseId: z.string().nullable().default(null),
  isError: z.boolean().default(false),
  createdAt: z.string(),
});
export type DebugEventDto = z.infer<typeof DebugEventDtoSchema>;

export const ListDebugEventsResSchema = z.object({ events: z.array(DebugEventDtoSchema) });
export type ListDebugEventsRes = z.infer<typeof ListDebugEventsResSchema>;

/** GET /api/admin/debug/runs/:runId — status of the run and of its generation. */
export const DebugRunStatusDtoSchema = z.object({
  projectId: z.string(),
  runId: z.string(),
  /** Admin-only stream route (`/api/admin/debug/runs/:runId/video`) when succeeded. */
  videoUrl: z.string().nullable(),
  projectStatus: ProjectStatusSchema,
  runStatus: RunStatusSchema,
  error: ErrorInfoSchema.nullable(),
  generation: z
    .object({
      id: z.string(),
      status: GenerationStatusSchema,
      stub: z.boolean(),
      provider: VideoProviderIdSchema,
      model: z.string(),
      estimatedCost: z.number(),
      actualCost: z.number().nullable(),
      /** T-955: the same two amounts in USD. */
      estimatedCostUsd: z.number().optional(),
      actualCostUsd: z.number().nullable().optional(),
      providerCost: ProviderCostSchema.nullable(),
      videoUrl: z.string().nullable(),
      error: ErrorInfoSchema.nullable(),
      /** T-922: ORIGINAL video (no voice) route `?raw=1`, only when a composed video replaced it. */
      rawVideoUrl: z.string().nullable().optional(),
      /** T-922: USD breakdown of the run (video / voice / total). */
      costs: GenerationCostsSchema.optional(),
      /** T-922: admin-only warnings (`VOICE_FAILED`, `COMPOSE_FAILED`). */
      warnings: z.array(GenerationWarningSchema).optional(),
      /** T-922: voice compose state (absent = template without voice). */
      compose: GenerationComposeDtoSchema.optional(),
    })
    .nullable(),
  /** T-922: admin-only mp3 route (`/api/admin/debug/runs/:runId/voice`) when a voice clip succeeded. */
  voiceUrl: z.string().nullable().optional(),
  /** T-922: the run's voice clip (also when it failed); null/absent = no voice clip. */
  voice: VoiceClipDtoSchema.nullable().optional(),
});
export type DebugRunStatusDto = z.infer<typeof DebugRunStatusDtoSchema>;

// POST /api/admin/credit/adjust
export const AdjustCreditReqSchema = z.object({
  /** `default` (the legacy shared wallet) or a user wallet `user:<id>` (T-933). */
  accountId: z.string().min(1),
  /** Positive → ledger `refund`; negative → ledger `deduct`. */
  amount: z
    .number()
    .finite()
    .refine((n) => n !== 0, { message: 'amount must not be 0' }),
  note: z.string().max(500),
});
export type AdjustCreditReq = z.infer<typeof AdjustCreditReqSchema>;
export const AdjustCreditResSchema = z.object({ balance: z.number() });
export type AdjustCreditRes = z.infer<typeof AdjustCreditResSchema>;

/** Admin-visible customer wallet summary. Google subject and session data are never exposed. */
export const CreditUserDtoSchema = z.object({
  id: z.string().min(1),
  email: z.string().min(3),
  name: z.string(),
  accountId: z.string().min(1),
  balance: z.number(),
});
export type CreditUserDto = z.infer<typeof CreditUserDtoSchema>;
export const ListCreditUsersResSchema = z.object({ users: z.array(CreditUserDtoSchema) });
export type ListCreditUsersRes = z.infer<typeof ListCreditUsersResSchema>;

/** POST /api/admin/credit/add — add credit to one signed-in customer's wallet. */
export const AddCreditReqSchema = z.object({
  userId: z.string().min(1, { message: 'Chưa chọn người dùng.' }),
  amount: z
    .number({ message: 'Số credit không hợp lệ.' })
    .int({ message: 'Số credit phải là số nguyên.' })
    .positive({ message: 'Số credit phải lớn hơn 0.' })
    .max(Number.MAX_SAFE_INTEGER, { message: 'Số credit quá lớn.' }),
  note: z.string().max(500, { message: 'Ghi chú tối đa 500 ký tự.' }).default(''),
});
export type AddCreditReq = z.infer<typeof AddCreditReqSchema>;
export const AddCreditResSchema = z.object({
  userId: z.string().min(1),
  accountId: z.string().min(1),
  balance: z.number(),
});
export type AddCreditRes = z.infer<typeof AddCreditResSchema>;

// =====================================================================================
// Internal (contracts/06-internal-api.md) — header X-Service-Token required
// =====================================================================================

export const SERVICE_TOKEN_HEADER = 'x-service-token';

// GET /internal/projects/:id/context
export const ProjectContextDtoSchema = z.object({
  project: z.object({
    id: z.string(),
    status: ProjectStatusSchema,
    inputValues: InputValuesSchema,
    note: z.string(),
    templateVersion: z.string().nullable(),
    /** T-911: admin debug run — agent-service emits debug events + may stub the video. */
    debug: z.boolean().default(false),
    /** T-911: ask for the stub video (fake provider, no credit). Only true for a debug project. */
    stub: z.boolean().default(false),
  }),
  /** Active run. */
  run: z.object({ id: z.string(), status: RunStatusSchema }).nullable(),
  /** Full template (video, agent, skills, rules included). */
  template: TemplateSchema,
  /** Content of instructions.md. */
  instructions: z.string(),
  /** Content of the rules the template declares. */
  rules: z.array(z.object({ name: z.string(), content: z.string() })),
  referenceImages: z.array(
    z.object({ id: z.string(), slot: z.string(), slotLabel: z.string(), mime: z.string() }),
  ),
  /**
   * T-917: the template's fixed reference images, always available to the agent. `id` = `fixed:<key>`
   * (pass it in `generate_video.referenceImageIds`), `role` tells the agent what the image is for.
   */
  fixedReferences: z
    .array(
      z.object({
        id: z.string(),
        key: z.string(),
        label: z.string(),
        role: z.string(),
        mime: z.string(),
      }),
    )
    .default([]),
  /**
   * T-917: limits of the template's video model that the agent must respect while writing:
   * prompt characters and reference images (customer + fixed). null when the model is unknown.
   */
  videoLimits: z
    .object({
      maxPromptChars: z.number().int().positive(),
      maxRefImages: z.number().int().nonnegative(),
    })
    .nullable()
    .default(null),
  /**
   * T-934: what this customer's latest videos of this template used (newest first), already cut to the api's
   * `SCRIPT_MEMORY_SIZE` / `SCRIPT_MEMORY_TTL_DAYS`. `[]` = memory off, no signed-in owner, debug / stub project,
   * or nothing remembered. Ids only; the agent writes it to `recent.json` for `compose.py --recent`.
   */
  recentScripts: z.array(ScriptMetaSchema).default([]),
  /**
   * T-939: the voice tempo of a voice template (`template.voice.tempo`, default applied). agent-service writes it
   * to `voice.json` in the run's scratch folder for the script tools. Absent = no voice (or an older api: the
   * scripts then keep the natural-speed budget).
   */
  voiceTempo: z.number().min(VOICE_TEMPO_MIN).max(VOICE_TEMPO_MAX).optional(),
  /** T-951: `template.shotConfig`; agent-service writes it to `shot_config.json` in scratch. Absent = not set. */
  shotConfig: ShotConfigSchema.optional(),
  /** Resolved: template.agent.model → agentConfig.defaultModel → env AGENT_MODEL. */
  agentModel: z.string(),
  agentConfig: AgentConfigSchema,
});
export type ProjectContextDto = z.infer<typeof ProjectContextDtoSchema>;

/** Generic 200 body for internal endpoints with no specified response (start/finish). */
export const InternalOkResSchema = z.object({ ok: z.literal(true) });
export type InternalOkRes = z.infer<typeof InternalOkResSchema>;

// POST /internal/runs/:runId/start
export const StartRunReqSchema = z.object({ agentModel: z.string().min(1) });
export type StartRunReq = z.infer<typeof StartRunReqSchema>;

// POST /internal/runs/:runId/finish
export const FinishRunReqSchema = z.object({
  status: z.enum(['completed', 'failed']),
  error: ErrorInfoSchema.optional(),
  assistantMessage: z.string().optional(),
});
export type FinishRunReq = z.infer<typeof FinishRunReqSchema>;

// POST /internal/runs/:runId/handoff (T-920): the agent session is over and a media job was accepted;
// the media worker now owns closing the run. The api only stamps `runs.agentFinishedAt`.
export const HandoffRunReqSchema = z.object({
  /** The accepted media job (= generationId); informational (logged), not validated against the run. */
  generationId: IdSchema.optional(),
  /**
   * T-934: what the last `compose.py` run of the session used (captured by agent-service from the script's stdout,
   * not from the model). The api remembers it for the project's owner when the run has an accepted, non-stub
   * generation. Optional; an invalid value is dropped (`catch`) so it can never fail the hand-off.
   */
  scriptMeta: ScriptMetaSchema.optional().catch(undefined),
});
export type HandoffRunReq = z.infer<typeof HandoffRunReqSchema>;

// POST /internal/events (agent may only send `status`, `assistant.message` and — for a debug
// run — `debug`) → 204
const internalEventBase = { projectId: IdSchema, runId: IdSchema };
export const InternalEventReqSchema = z.discriminatedUnion('type', [
  z.object({ ...internalEventBase, type: z.literal('status'), payload: StatusPayloadSchema }),
  z.object({
    ...internalEventBase,
    type: z.literal('assistant.message'),
    payload: AssistantMessagePayloadSchema,
  }),
  z.object({ ...internalEventBase, type: z.literal('debug'), payload: DebugEventPayloadSchema }),
]);
export type InternalEventReq = z.infer<typeof InternalEventReqSchema>;

// POST /internal/voice (T-922, async since T-928) — 202 `GenerateVoiceRes`, errors = standard error body.
export const GenerateVoiceReqSchema = z.object({
  runId: IdSchema,
  projectId: IdSchema,
  /** The agent's lines; the voice/model/settings come from `template.voice` (api reads them). */
  segments: VoiceSegmentsSchema,
});
export type GenerateVoiceReq = z.infer<typeof GenerateVoiceReqSchema>;

/**
 * T-928: accepted, not finished — the clip is `pending` and synthesized on `voice.generate`; no audio facts
 * (duration/characters/cost) are returned. Unknown extra keys of an older api are stripped by zod.
 */
export const GenerateVoiceResSchema = z.object({
  /** `voice_clips._id`. */
  audioId: z.string(),
  accepted: z.literal(true),
});
export type GenerateVoiceRes = z.infer<typeof GenerateVoiceResSchema>;

// POST /internal/media/jobs
export const CreateMediaJobReqSchema = z.object({
  runId: IdSchema,
  projectId: IdSchema,
  kind: z.literal('video'),
  params: z.object({
    /** Master prompt: 1..MAX_PROMPT_CHARS here, then 1..the video model's own limit (api). */
    prompt: z.string().min(1).max(MAX_PROMPT_CHARS),
    /**
     * Customer image ids (must belong to the project) and/or `fixed:<key>` (must be in the template);
     * 1..model.maxRefImages of them (≥ 1 after merging: a fixed-only template passes its
     * `fixed:*` ids), no duplicates, checked by api; the schema only applies the hard ceiling. The order is the order the model
     * receives them (Image 1..N).
     */
    referenceImageIds: z.array(z.string().min(1)).min(1).max(REF_IMAGES_HARD_CEILING),
    /** Default: template.video.params.durationSec. */
    durationSec: z.number().int().min(1).optional(),
    /** Default: template.video.params.aspectRatio. */
    aspectRatio: AspectRatioSchema.optional(),
  }),
  /** T-911: only an admin debug run may ask for a stub (fake provider, no credit). */
  stub: z.boolean().optional(),
});
export type CreateMediaJobReq = z.infer<typeof CreateMediaJobReqSchema>;

export const CreateMediaJobResSchema = z.object({
  /** = generationId */
  jobId: z.string(),
  estimatedCost: z.number(),
});
export type CreateMediaJobRes = z.infer<typeof CreateMediaJobResSchema>;

// GET /internal/media/jobs/:jobId
export const GetMediaJobResSchema = z.object({
  jobId: z.string(),
  status: GenerationStatusSchema,
  result: z.object({ videoUrl: z.string(), durationSec: z.number().nullable() }).nullable(),
  error: z
    .object({
      code: ErrorCodeSchema,
      message: z.string(),
      retryAfterSec: z.number().int().nonnegative().optional(),
    })
    .nullable(),
});
export type GetMediaJobRes = z.infer<typeof GetMediaJobResSchema>;
