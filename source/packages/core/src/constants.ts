// Contract constants (contracts/00-glossary.md, 01, 02, 03, 07, 09).
// Values are defaults; apps may override some via env (see contracts/11) — env may only
// tighten limits, core schemas use these defaults as the hard upper bound.

export const CONTRACT_VERSION = 7;

// --- Limits (00-glossary) ---
/**
 * Global ceiling of the master prompt (T-917: 4000 → 25 000). The real limit is per video model:
 * `VideoModelInfo.prompt.maxChars` (null → {@link DEFAULT_MODEL_PROMPT_CHARS}), see `effectivePromptMaxChars`.
 */
export const MAX_PROMPT_CHARS = 25_000;
/** Prompt limit used for a model that does not document one (`prompt.maxChars === null`). */
export const DEFAULT_MODEL_PROMPT_CHARS = 20_000;
/**
 * Global ceiling of reference images per video (customer uploads + template fixed images; T-917:
 * 6 → 10). The real limit is per model, see `effectiveMaxRefImages`.
 */
export const MAX_REF_IMAGES = 10;
/** `referenceImageIds` entry of a template fixed image is `fixed:<key>` (T-917, contract 01/09). */
export const FIXED_REFERENCE_ID_PREFIX = 'fixed:';
/** A `select` text field offers 2–12 options (T-917). */
export const SELECT_MIN_OPTIONS = 2;
export const SELECT_MAX_OPTIONS = 12;
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export const ALLOWED_IMAGE_MIME = ['image/jpeg', 'image/png', 'image/webp'] as const;
export type ImageMime = (typeof ALLOWED_IMAGE_MIME)[number];
export const MAX_NOTE_CHARS = 1000;
/** Template preview video (admin upload into work_space, T-910). */
export const MAX_PREVIEW_BYTES = 50 * 1024 * 1024;
export const ALLOWED_PREVIEW_MIME = ['video/mp4', 'video/webm'] as const;
export type PreviewMime = (typeof ALLOWED_PREVIEW_MIME)[number];
export const MEDIA_POLL_INTERVAL_MS = 2000;
export const MEDIA_JOB_TIMEOUT_MS = 900_000;
/** Max characters kept per debug-event input/output field (contracts/09, T-911; 4 KB → 64 KB in T-913). */
export const DEBUG_FIELD_MAX_CHARS = 65_536;
/** Max total characters (input + output) of one debug run's timeline (T-913). Over it → marker, rest dropped. */
export const DEBUG_RUN_MAX_CHARS = 2_000_000;
/** Max debug events per run (T-913); also the read cap of the timeline endpoint. */
export const DEBUG_RUN_MAX_EVENTS = 1_500;
/** Appended to any debug text cut by a cap, so a truncated log is never mistaken for a full one (T-913). */
export const DEBUG_TRUNCATED_MARK = '…[truncated]';
/** Project note identifying an admin debug run (T-911). */
export const PROJECT_DEBUG_NOTE = '[debug-run]';
export const SSE_HEARTBEAT_MS = 15_000;
export const AGENT_MAX_TURNS = 20;

// --- Watchdog (07-queue-jobs) ---
export const RUN_STALE_MS = 1_200_000;
export const WATCHDOG_INTERVAL_MS = 60_000;

// --- Queues (07-queue-jobs) ---
export const QUEUE_AGENT_RUN = 'agent.run';
export const QUEUE_MEDIA_VIDEO = 'media.video';

/** BullMQ job options for `agent.run` (jobId = runId). */
export const AGENT_RUN_JOB_OPTIONS = {
  attempts: 1,
  removeOnComplete: 1000,
  removeOnFail: 1000,
} as const;

/** BullMQ job options for `media.video` (jobId = generationId). */
export const MEDIA_VIDEO_JOB_OPTIONS = {
  attempts: 2,
  backoff: { type: 'exponential', delay: 10_000 },
} as const;

// --- Credit (02-data-model) ---
export const DEFAULT_CREDIT_ACCOUNT_ID = 'default';
/** Default env CREDIT_PER_USD: internal credit per 1 USD of provider cost (contracts/10, 11). */
export const DEFAULT_CREDIT_PER_USD = 1000;

// --- Storage (03-storage) ---
/** File extension used in MinIO keys, by image mime. */
export const MIME_TO_EXT: Readonly<Record<ImageMime, 'jpg' | 'png' | 'webp'>> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

// --- work_space (01-template) ---
export const SLUG_REGEX = /^[a-z0-9][a-z0-9-]{1,48}$/;
export const FIELD_KEY_REGEX = /^[a-zA-Z][a-zA-Z0-9_]{0,39}$/;
export const WORKSPACE_ALLOWED_EXTENSIONS = [
  '.json',
  '.md',
  '.jpg',
  '.png',
  '.webp',
  '.mp4',
  '.webm',
] as const;

// --- Agent / MCP (09-agent-mcp-tools) ---
export const MCP_SERVER_NAME = 'app';
export const TOOL_GET_PROJECT_CONTEXT = 'get_project_context';
export const TOOL_GENERATE_VIDEO = 'generate_video';
export const AGENT_ALLOWED_TOOLS = [
  'Read',
  'Glob',
  'Grep',
  'mcp__app__get_project_context',
  'mcp__app__generate_video',
] as const;
export const AGENT_DISALLOWED_TOOLS = ['Write', 'Edit', 'Bash', 'WebFetch', 'WebSearch'] as const;

// --- Public URL paths served by api (04-rest-api-public). Relative to NEXT_PUBLIC_API_URL. ---
/** Admin-only media paths (T-911): a debug project is invisible to the public API. */
export const AdminApiPaths = {
  debugVideo: (runId: string): string => `/api/admin/debug/runs/${runId}/video`,
} as const;

export const ApiPaths = {
  templateCover: (slug: string): string => `/api/templates/${slug}/cover`,
  templatePreview: (slug: string): string => `/api/templates/${slug}/preview`,
  projectImage: (projectId: string, imageId: string): string =>
    `/api/projects/${projectId}/images/${imageId}`,
  projectVideo: (projectId: string): string => `/api/projects/${projectId}/video`,
} as const;
