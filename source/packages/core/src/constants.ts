// Contract constants (contracts/00-glossary.md, 01, 02, 03, 07, 09).
// Values are defaults; apps may override some via env (see contracts/11) — env may only
// tighten limits, core schemas use these defaults as the hard upper bound.

export const CONTRACT_VERSION = 18;

// --- Limits (00-glossary) ---
/**
 * Global ceiling of the master prompt (T-917: 4000 → 25 000). The real limit is per video model:
 * `VideoModelInfo.prompt.maxChars` (null → {@link DEFAULT_MODEL_PROMPT_CHARS}), see `effectivePromptMaxChars`.
 */
export const MAX_PROMPT_CHARS = 25_000;
/** Prompt limit used for a model that does not document one (`prompt.maxChars === null`). */
export const DEFAULT_MODEL_PROMPT_CHARS = 20_000;
/**
 * System-wide SAFETY ceiling of reference images per video (customer uploads + template fixed images),
 * only for code that does not know the video model (schemas, job payloads, multipart limits). It is NOT
 * the limit of a template or a submit: that is the model's own catalog limit, see `effectiveMaxRefImages`.
 * Must never be lower than the largest limit in the provider catalog (T-944: Happy Wan, 50).
 */
export const REF_IMAGES_HARD_CEILING = 50;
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
/**
 * Poll cadence / budget for waiting on a media job. T-920: `generate_video` no longer polls (it
 * returns as soon as the job is accepted), so agent-service does not use these any more; they stay
 * for tools/scripts that wait on a job.
 */
export const MEDIA_POLL_INTERVAL_MS = 2000;
export const MEDIA_JOB_TIMEOUT_MS = 900_000;
/**
 * Default assistant message stored when the media worker closes a run (T-920). The agent session is
 * already over by then, so the worker writes the customer-facing text itself. On failure the
 * standard error message (`DEFAULT_ERROR_MESSAGES[code]`) is used instead.
 */
export const RUN_COMPLETED_MESSAGE = 'Video của bạn đã sẵn sàng.';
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

// --- Per-customer script memory (T-934, contracts/02 + 06 + 09) ---
/** How many of a customer's latest videos (per template) the composer avoids repeating. 0 = memory off. */
export const SCRIPT_MEMORY_DEFAULT_SIZE = 5;
/** Largest `SCRIPT_MEMORY_SIZE` accepted from env. */
export const SCRIPT_MEMORY_MAX_SIZE = 20;
/** A remembered video is forgotten after this many days (env `SCRIPT_MEMORY_TTL_DAYS`). */
export const SCRIPT_MEMORY_DEFAULT_TTL_DAYS = 7;
/**
 * Hard retention of `script_usages` documents (Mongo TTL index, fixed at index creation): garbage collection only.
 * The configurable TTL is applied at read time, so it can change without touching the index; it may not exceed this.
 */
export const SCRIPT_USAGE_RETENTION_DAYS = 90;
/** Upper bounds of one remembered video (ids / hashes only, never spoken text). */
export const SCRIPT_META_MAX_CHAIN = 40;
export const SCRIPT_META_MAX_CLAIMS = 10;
export const SCRIPT_META_MAX_LINES = 24;
export const AGENT_MAX_TURNS = 20;

// --- Watchdog (07-queue-jobs) ---
export const RUN_STALE_MS = 1_200_000;
export const WATCHDOG_INTERVAL_MS = 60_000;

// --- Queues (07-queue-jobs) ---
export const QUEUE_AGENT_RUN = 'agent.run';
/**
 * Legacy shared video queue (before T-921). Nothing is enqueued here any more; one drain worker
 * keeps processing jobs that were queued under the old name. Real jobs use `mediaVideoQueueName()`.
 */
export const QUEUE_MEDIA_VIDEO = 'media.video';
/** Per-model video queues are `media.video.<provider>.<model>` (T-921, see `mediaVideoQueueName`). */
export const MEDIA_VIDEO_QUEUE_PREFIX = 'media.video';
/** Safety buffer subtracted from every provider rate limit: effective = max(1, limit - 1) (T-921). */
export const VIDEO_LIMIT_BUFFER = 1;
/** `Retry-After` is clamped to this range; absent header -> the default (T-921, 429 before submit). */
export const MEDIA_RATE_LIMIT_MIN_DELAY_MS = 1_000;
export const MEDIA_RATE_LIMIT_MAX_DELAY_MS = 600_000;
export const MEDIA_RATE_LIMIT_DEFAULT_DELAY_MS = 30_000;
/** The api logs a warning when the summed effective video concurrency exceeds this. */
export const VIDEO_TOTAL_CONCURRENCY_WARN = 20;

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

/**
 * T-922 (contracts/14): api -> video-service. Mixes a generated voice track into a generated video
 * (jobId = generationId). Payload `VideoComposeJobSchema`.
 */
export const QUEUE_VIDEO_COMPOSE = 'video.compose';
/** T-922: video-service -> api. Terminal outcome of one compose job (jobId = generationId). Payload `VideoComposeResultSchema`. */
export const QUEUE_VIDEO_COMPOSE_RESULT = 'video.compose.result';

/**
 * T-928 (contracts/07 + 14): api -> api. The voice-over is generated asynchronously: `POST /internal/voice`
 * stores a `pending` clip and enqueues `voice.generate` (jobId = audioId); an api worker calls ElevenLabs.
 * Payload `VoiceGenerateJobSchema`.
 */
export const QUEUE_VOICE_GENERATE = 'voice.generate';
/**
 * `voice.generate` options: ONE attempt (retries of a transient provider error live inside the adapter,
 * `ELEVENLABS_MAX_RETRIES`); a job-level retry could pay for the same clip twice.
 */
export const VOICE_GENERATE_JOB_OPTIONS = {
  attempts: 1,
  removeOnComplete: 1000,
  removeOnFail: 1000,
} as const;
/** Safety limiter of the `voice.generate` worker (BullMQ): at most `max` clips per `duration` ms. */
export const VOICE_GENERATE_LIMITER = { max: 30, duration: 60_000 } as const;
/** Default env ELEVENLABS_CONCURRENCY: clips the api synthesizes at once. */
export const DEFAULT_ELEVENLABS_CONCURRENCY = 2;
/**
 * Default env VOICE_GENERATE_TIMEOUT_MS: a `pending` voice clip older than this (since it was enqueued)
 * is failed by the join/watchdog and the video is delivered without voice-over. Also the abort deadline
 * of the worker's ElevenLabs call.
 */
export const VOICE_GENERATE_TIMEOUT_MS = 180_000;

/**
 * BullMQ job options for `video.compose`. `attempts` covers transient failures only (MinIO download,
 * temp I/O); a broken input or an ffmpeg failure is reported as a `failed` result, not thrown.
 */
export const VIDEO_COMPOSE_JOB_OPTIONS = {
  attempts: 2,
  backoff: { type: 'exponential', delay: 5_000 },
  removeOnComplete: 1000,
  removeOnFail: 1000,
} as const;

/** BullMQ job options for `video.compose.result` (the api consumer is idempotent). */
export const VIDEO_COMPOSE_RESULT_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: 'exponential', delay: 2_000 },
  removeOnComplete: 1000,
  removeOnFail: 1000,
} as const;

/**
 * Suggested defaults for the join step in api (T-927 may make them env-configurable):
 * how long a finished video waits for a voice clip that has not arrived yet (agent handed off
 * without calling `generate_voice` = no wait at all), and how long a compose may stay `pending`
 * before the watchdog falls back to the raw video.
 */
export const VOICE_WAIT_AFTER_VIDEO_MS = 120_000;
// T-928: the wait for the voice is now driven by the clip: a `pending` clip is waited for until
// `VOICE_GENERATE_TIMEOUT_MS` after it was enqueued; with NO clip the join still waits while the agent has
// not handed off, bounded by `VOICE_WAIT_AFTER_VIDEO_MS` (safety net).
export const COMPOSE_STALE_MS = 600_000;

// --- Credit (02-data-model) ---
export const DEFAULT_CREDIT_ACCOUNT_ID = 'default';
/**
 * Default env CREDIT_PER_USD: one internal credit is one VND, so this is the FX rate
 * (VND per USD) used when USD provider/voice costs enter the wallet. RapidStory publishes
 * its token prices in VND; 26,000 VND/USD is the one reference rate for every model.
 */
export const DEFAULT_CREDIT_PER_USD = 26_000;
/** Highest plausible VIDEO_PRICING rate (USD per output second); above it = the old credit scale. */
export const MAX_VIDEO_USD_PER_SEC = 10;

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
/**
 * T-936: file name prefix of a slot's example image (`templates/<slug>/example-<slotKey>.<ext>`).
 * `-` is not a legal slot key character, so such a file can never match the `<slotKey>.<ext>`
 * sample images a debug run uses as real input.
 */
export const EXAMPLE_IMAGE_PREFIX = 'example-';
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
/** T-922: synthesize the voice-over of a template that has `voice` (contracts/09, 14). */
export const TOOL_GENERATE_VOICE = 'generate_voice';
/** T-918: run a skill's Python script (no shell) / write a file into the run's scratch dir. */
export const TOOL_RUN_SCRIPT = 'run_script';
export const TOOL_WRITE_SCRATCH = 'write_scratch';
export const AGENT_ALLOWED_TOOLS = [
  'Read',
  'Glob',
  'Grep',
  'mcp__app__get_project_context',
  'mcp__app__generate_video',
  'mcp__app__generate_voice',
  'mcp__app__run_script',
  'mcp__app__write_scratch',
] as const;
/** Built-in shell/file/web tools stay OFF (T-918: scripts + scratch files go through the `app` MCP tools). */
export const AGENT_DISALLOWED_TOOLS = ['Write', 'Edit', 'Bash', 'WebFetch', 'WebSearch'] as const;

// --- Voice-over (T-922, contracts/14) ---
/** `generate_voice` input: 1–20 segments, each 1–500 characters, pause after a segment 0–5 s. */
export const VOICE_SEGMENTS_MIN = 1;
export const VOICE_SEGMENTS_MAX = 20;
export const VOICE_SEGMENT_MAX_CHARS = 500;
export const VOICE_PAUSE_MAX_SEC = 5;
/** `generate_voice` may be called again after `INVALID_PARAMS` up to this many calls per run (like `generate_video`). */
export const VOICE_MAX_INVALID_PARAMS_ATTEMPTS = 3;
/**
 * T-939: `template.voice.tempo`, the speed the voice track is played at (ffmpeg `atempo` in video-service,
 * pitch kept). ElevenLabs `speed` is all but ignored by eleven_v4, so the speed-up happens at compose time.
 * 1 = natural. A template without the field uses {@link VOICE_TEMPO_DEFAULT}.
 */
export const VOICE_TEMPO_MIN = 1;
export const VOICE_TEMPO_MAX = 1.5;
export const VOICE_TEMPO_DEFAULT = 1.3;
/** At most one voice clip per run (a second call -> `GENERATION_EXISTS`). */
export const VOICE_MAX_CLIPS_PER_RUN = 1;
/** `template.voice.voiceId`: ElevenLabs ids are alphanumeric; the regex also keeps it safe as a URL path segment. */
export const VOICE_ID_REGEX = /^[A-Za-z0-9_-]{1,64}$/;
/**
 * Placeholder `voiceId` for a template whose admin has not chosen a voice yet (valid for the schema).
 * api refuses to synthesize with it (`TEMPLATE_INVALID`, "chưa chọn giọng").
 */
export const VOICE_ID_PLACEHOLDER = 'CHON_GIONG_O_ADMIN';
/**
 * T-928: default model. `eleven_multilingual_v2` does NOT support Vietnamese (no `vi` in its 29 languages),
 * so the default is `eleven_v4`, which does and is what the Vietnamese voices are verified with.
 */
export const ELEVENLABS_DEFAULT_MODEL_ID = 'eleven_v4';
/** Default env ELEVENLABS_LANGUAGE_CODE: ISO 639-1 code sent as `language_code` when the model supports it. */
export const DEFAULT_ELEVENLABS_LANGUAGE_CODE = 'vi';
/** The language the voice-over is written in (voice `verified_languages` are looked up for it). */
export const VOICE_LANGUAGE = 'vi';
/** Admin "Nghe thử đúng cấu hình": the sample text is at most this long (and a default is used when absent). */
export const VOICE_PREVIEW_MAX_CHARS = 120;
export const VOICE_PREVIEW_DEFAULT_TEXT = 'Xin chào, đây là giọng đọc thử cho video quảng cáo của bạn.';
/** Admin previews allowed per minute (each one is a billed ElevenLabs request). */
export const VOICE_PREVIEW_PER_MIN = 6;
/** How long the api caches the ElevenLabs voice detail / model list. */
export const VOICE_DETAIL_CACHE_MS = 5 * 60_000;
export const VOICE_MODELS_CACHE_MS = 10 * 60_000;
/**
 * Models that support Vietnamese (verified through `GET /v1/models`, `can_do_text_to_speech`), best first,
 * with their `character_cost_multiplier` and text limit. Static FALLBACK for when `/v1/models` cannot be
 * read; `eleven_multilingual_v2` is deliberately absent (no Vietnamese).
 */
export const ELEVENLABS_VI_MODELS = [
  { modelId: 'eleven_v4', name: 'Eleven v4', costMultiplier: 1, maxChars: 100_000 },
  { modelId: 'eleven_v4_turbo', name: 'Eleven v4 Turbo', costMultiplier: 0.5, maxChars: 100_000 },
  { modelId: 'eleven_v3', name: 'Eleven v3', costMultiplier: 1, maxChars: 5_000 },
  { modelId: 'eleven_v3_conversational', name: 'Eleven v3 Conversational', costMultiplier: 0.5, maxChars: 5_000 },
  { modelId: 'eleven_flash_v2_5', name: 'Eleven Flash v2.5', costMultiplier: 0.5, maxChars: 40_000 },
  { modelId: 'eleven_turbo_v2_5', name: 'Eleven Turbo v2.5', costMultiplier: 0.5, maxChars: 40_000 },
] as const;
/** Preference order when a voice is verified for Vietnamese with several models: v4, then v4 turbo, then any. */
export const VOICE_MODEL_PREFERENCE = ['eleven_v4', 'eleven_v4_turbo'] as const;
/** Default env ELEVENLABS_USD_PER_1K_CHARS: USD per 1000 characters (about the Creator plan; the owner tunes it). */
export const DEFAULT_ELEVENLABS_USD_PER_1K_CHARS = 0.22;
/** Default env ELEVENLABS_MAX_RETRIES: retries of a transient failure (429, 5xx, network, timeout). */
export const DEFAULT_ELEVENLABS_MAX_RETRIES = 3;
/** Stored voice clip: mime of the mp3 produced by every voice adapter. */
export const VOICE_MIME = 'audio/mpeg';

/**
 * Defaults for `video.compose` (api fills `mix` from here unless configured otherwise; video-service
 * uses the fit numbers as defaults of `fitAudio`). Volumes are linear gains (1 = unchanged).
 */
export const VIDEO_COMPOSE_MIX_DEFAULTS = {
  videoVolume: 1,
  duckedVideoVolume: 0.3,
  voiceVolume: 1,
} as const;
export const FIT_AUDIO_DEFAULTS = {
  /** `silencedetect` noise floor (dB) and minimum silence length (s). */
  silenceThresholdDb: -35,
  silenceMinSec: 0.15,
  /** Each silent gap keeps at least this much after trimming (s). */
  gapKeepSec: 0.12,
  /** Largest `atempo` applied when trimming silence is not enough. */
  maxTempo: 1.5,
} as const;

// --- Skill script sandbox (T-918, contracts/09 §"Script sandbox") ---
/** Wall clock per `run_script` call; the process group is SIGKILLed after this. */
export const SCRIPT_TIMEOUT_MS = 20_000;
/** stdout and stderr are each cut to this many bytes in the tool result. */
export const SCRIPT_OUTPUT_MAX_BYTES = 32_768;
/** Max `run_script` calls per agent run. */
export const SCRIPT_MAX_CALLS_PER_RUN = 40;
export const SCRIPT_MAX_ARGS = 32;
export const SCRIPT_ARG_MAX_CHARS = 2_000;
/** Address-space cap (bytes) applied to the Python child via RLIMIT_AS on POSIX. */
export const SCRIPT_MEMORY_LIMIT_BYTES = 512 * 1024 * 1024;
/** Scratch dir limits: per file, files per run, total bytes per run. */
export const SCRATCH_MAX_FILE_CHARS = 100_000;
export const SCRATCH_MAX_FILES = 40;
export const SCRATCH_MAX_TOTAL_BYTES = 2_000_000;
/** Extensions `write_scratch` accepts (data the skill scripts read; never executable code). */
export const SCRATCH_ALLOWED_EXTENSIONS = ['.md', '.txt', '.json', '.csv'] as const;

// --- Public URL paths served by api (04-rest-api-public). Relative to NEXT_PUBLIC_API_URL. ---
/** Admin-only media paths (T-911): a debug project is invisible to the public API. */
export const AdminApiPaths = {
  debugVideo: (runId: string): string => `/api/admin/debug/runs/${runId}/video`,
  /** T-936: PUT (multipart `file`) / DELETE the example image of one image slot. */
  templateSlotExample: (slug: string, slotKey: string): string =>
    `/api/admin/templates/${encodeURIComponent(slug)}/slots/${encodeURIComponent(slotKey)}/example`,
  /** T-922: the ORIGINAL video (no voice) of a composed debug run, same route + `?raw=1`. */
  debugRawVideo: (runId: string): string => `/api/admin/debug/runs/${runId}/video?raw=1`,
  /** T-922: mp3 of the run's voice clip (HTTP Range). */
  debugVoice: (runId: string): string => `/api/admin/debug/runs/${runId}/voice`,
  /** T-922: ElevenLabs voice list for the template editor. */
  voices: '/api/admin/voices',
  /** T-928: the model a voice should use (+ its saved settings) — the editor auto-fills `modelId` from it. */
  voice: (voiceId: string): string => `/api/admin/voices/${encodeURIComponent(voiceId)}`,
  /** T-928: POST "Nghe thử đúng cấu hình" — body `VoicePreviewReq`, answers audio/mpeg. */
  voicePreview: '/api/admin/voices/preview',
} as const;

export const ApiPaths = {
  templateCover: (slug: string): string => `/api/templates/${slug}/cover`,
  templatePreview: (slug: string): string => `/api/templates/${slug}/preview`,
  /** T-936: example image of an image slot; `version` only busts the browser cache. */
  templateSlotExample: (slug: string, slotKey: string, version?: string): string =>
    `/api/templates/${slug}/slots/${slotKey}/example${version ? `?v=${encodeURIComponent(version)}` : ''}`,
  projectImage: (projectId: string, imageId: string): string =>
    `/api/projects/${projectId}/images/${imageId}`,
  projectVideo: (projectId: string): string => `/api/projects/${projectId}/video`,
} as const;
