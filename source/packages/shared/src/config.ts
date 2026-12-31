// Env loading + zod validation (contracts/11-env-and-compose.md).
// Every service calls `loadConfig(<Service>EnvSchema)` once at boot; a missing/invalid
// variable fails fast with a message that names the offending variables.
import {
  DEFAULT_CREDIT_PER_USD,
  DEFAULT_NEW_USER_CREDIT,
  DEFAULT_SESSION_TTL_DAYS,
  SCRIPT_MEMORY_DEFAULT_SIZE,
  SCRIPT_MEMORY_DEFAULT_TTL_DAYS,
  SCRIPT_MEMORY_MAX_SIZE,
  SCRIPT_USAGE_RETENTION_DAYS,
  parseAdminEmails,
  DEFAULT_ELEVENLABS_CONCURRENCY,
  DEFAULT_ELEVENLABS_LANGUAGE_CODE,
  DEFAULT_ELEVENLABS_MAX_RETRIES,
  DEFAULT_ELEVENLABS_USD_PER_1K_CHARS,
  VOICE_GENERATE_TIMEOUT_MS,
  ELEVENLABS_DEFAULT_MODEL_ID,
  VideoLimitsSchema,
  VideoPricingSchema,
  formatZodIssues,
} from '@ugc/core';
import { z } from 'zod';

export type EnvSource = Record<string, string | undefined>;

/** Invalid env (missing var / bad value / bad JSON). `problems` is user-facing and lists paths. */
export class ConfigError extends Error {
  readonly problems: string[];

  constructor(problems: string[]) {
    super(`Invalid environment:\n  - ${problems.join('\n  - ')}`);
    this.name = 'ConfigError';
    this.problems = problems;
  }
}

const boolString = z.union([z.boolean(), z.stringbool()]);

/** Empty string means "unset" (compose env files are full of `KEY=` placeholders). */
const optionalString = z.preprocess(
  (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
  z.string().min(1).optional(),
);

/** Optional URL; empty -> undefined. */
const optionalUrl = z.preprocess(
  (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
  z.url().optional(),
);

/** JSON object in an env var (e.g. `VIDEO_PRICING`), validated with the contract schema. */
function jsonOf<T extends object>(
  schema: z.ZodType<T, unknown>,
  label: string,
  fallback: T,
): z.ZodType<T, unknown> {
  return z.preprocess((raw, ctx) => {
    if (raw === undefined || (typeof raw === 'string' && raw.trim() === '')) return undefined;
    if (typeof raw !== 'string') return raw;
    try {
      return JSON.parse(raw);
    } catch (err) {
      ctx.addIssue({
        code: 'custom',
        message: `${label} is not valid JSON (${(err as Error).message})`,
      });
      return z.NEVER;
    }
  }, schema.default(fallback));
}

// --- shared building blocks -----------------------------------------------------------

const BaseEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  /** pino level (`trace|debug|info|warn|error|fatal` or a number). */
  LOG_LEVEL: optionalString,
  /** `pretty` (human readable) | `json`. Default: pretty unless NODE_ENV=production. */
  LOG_FORMAT: z.enum(['pretty', 'json']).optional(),
  REDIS_URL: z.url(),
  SERVICE_TOKEN: z.string().min(1),
});

const mongoUrl = z.string().refine(
  (v) => v.startsWith('mongodb://') || v.startsWith('mongodb+srv://'),
  'must start with mongodb:// or mongodb+srv://',
);

// --- api ------------------------------------------------------------------------------

/** Lowest plausible VND per USD rate for CREDIT_PER_USD. */
const MIN_CREDIT_PER_USD = 10_000;

/** api env (contracts/11). `MONGO_URL` etc. may use the in-docker hostnames (`mongo`, `redis`, `minio`). */
const ApiEnvObjectSchema = BaseEnvSchema.extend({
  API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  WEB_ORIGIN: z.url(),
  /** Origin of the separate admin app (T-909). Optional: unset = only WEB_ORIGIN is allowed by CORS. */
  ADMIN_ORIGIN: optionalUrl,
  MONGO_URL: mongoUrl,
  MONGO_DB_NAME: optionalString,

  MINIO_ENDPOINT: z.string().min(1),
  MINIO_PORT: z.coerce.number().int().min(1).max(65535).default(9000),
  MINIO_USE_SSL: boolString.default(false),
  MINIO_ACCESS_KEY: z.string().min(1),
  MINIO_SECRET_KEY: z.string().min(1),
  MINIO_BUCKET: z.string().min(1).default('media'),
  /**
   * Optional browser-reachable MinIO endpoint (e.g. `http://localhost:9010` on a host where
   * 9000 is taken). Pass to createStorage({ publicEndpoint }); URLs are signed for this origin.
   */
  MINIO_PUBLIC_URL: optionalUrl,
  MINIO_PUBLIC_ENDPOINT: optionalUrl,

  WORK_SPACE_DIR: z.string().min(1),

  DEFAULT_CREDIT_BALANCE: z.coerce.number().nonnegative().default(100000),
  VIDEO_PRICING: jsonOf(VideoPricingSchema, 'VIDEO_PRICING', {}),
  /**
   * VND/credit per 1 USD of provider or voice cost. One internal credit is one VND;
   * the name is retained for backwards compatibility with existing deployment env.
   */
  CREDIT_PER_USD: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
    z.coerce
      .number()
      // Fails fast on the pre-T-955 value (1000), which would bill and display USD costs wrongly.
      .min(MIN_CREDIT_PER_USD, 'is the VND per USD rate since 1 credit = 1 VND, e.g. 26000')
      .default(DEFAULT_CREDIT_PER_USD),
  ),
  /**
   * T-921: per-model video limits (provider numbers; the app subtracts 1). Overrides the catalog:
   * `{"tein:magi-2":{"concurrency":10,"perMin":60}}`. Empty = use the catalog.
   */
  VIDEO_LIMITS: jsonOf(VideoLimitsSchema, 'VIDEO_LIMITS', {}),
  /**
   * Default concurrency of a video model whose limit is unknown (and of nothing else): each model
   * has its own queue/worker since T-921. Legacy name kept; see contracts/11.
   */
  RATE_VIDEO_CONCURRENCY: z.coerce.number().int().min(1).default(1),
  /**
   * Per-minute submit gate (`POST /internal/media/jobs`, global) AND default per-minute limiter of a
   * model whose limit is unknown / of the legacy `media.video` drain worker.
   */
  RATE_VIDEO_PER_MIN: z.coerce.number().int().min(1).default(10),
  /** T-921: optional ceiling on the summed concurrency of all model workers (unset = no ceiling). */
  RATE_VIDEO_GLOBAL_CONCURRENCY: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
    z.coerce.number().int().min(1).optional(),
  ),
  RUN_STALE_MS: z.coerce.number().int().min(1).default(1_200_000),
  MAX_PROMPT_CHARS: z.coerce.number().int().min(1).max(4000).default(4000),
  MAX_REF_IMAGES: z.coerce.number().int().min(1).max(6).default(6),
  SSE_HEARTBEAT_MS: z.coerce.number().int().min(1000).default(15_000),

  // Video providers (optional: without keys only the fake provider is available).
  GEMINI_API_KEY: optionalString,
  GOOGLE_APPLICATION_CREDENTIALS: optionalString,
  VERTEX_PROJECT: optionalString,
  VERTEX_LOCATION: optionalString,
  HIGGSFIELD_API_KEY: optionalString,
  HIGGSFIELD_SECRET: optionalString,
  TEIN_API_KEY: optionalString,

  // Voice-over (T-923, contracts/14). Only api holds the key; missing = the voice feature reports
  // "not configured" and templates without `voice` are unaffected.
  ELEVENLABS_API_KEY: optionalString,
  /** USD per 1000 characters; `costUsd = characters x this / 1000`. */
  ELEVENLABS_USD_PER_1K_CHARS: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
    z.coerce.number().nonnegative().default(DEFAULT_ELEVENLABS_USD_PER_1K_CHARS),
  ),
  /**
   * Model used last (T-928): template `modelId` -> the model the voice is verified with for Vietnamese ->
   * this. Default `eleven_v4` (`eleven_multilingual_v2` has no Vietnamese).
   */
  ELEVENLABS_DEFAULT_MODEL: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
    z.string().min(1).default(ELEVENLABS_DEFAULT_MODEL_ID),
  ),
  /** `language_code` sent when the model supports it (T-928); `off` = never send it. */
  ELEVENLABS_LANGUAGE_CODE: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
    z.string().min(1).default(DEFAULT_ELEVENLABS_LANGUAGE_CODE),
  ),
  /** Voice clips the `voice.generate` worker synthesizes at once (T-928). */
  ELEVENLABS_CONCURRENCY: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
    z.coerce.number().int().min(1).max(20).default(DEFAULT_ELEVENLABS_CONCURRENCY),
  ),
  /** A `pending` voice clip older than this is failed and the video is delivered without voice (T-928). */
  VOICE_GENERATE_TIMEOUT_MS: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
    z.coerce.number().int().min(10_000).default(VOICE_GENERATE_TIMEOUT_MS),
  ),
  /** Retries of a transient failure (429, 5xx, network, timeout) after the first attempt. */
  ELEVENLABS_MAX_RETRIES: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
    z.coerce.number().int().min(0).max(10).default(DEFAULT_ELEVENLABS_MAX_RETRIES),
  ),

  ROUTER_INTERNAL_URL: z.url(),
  ROUTER_API_KEY: optionalString,

  // --- Google sign-in (T-933, contracts/04 + 05 + 11) ---
  /** OAuth 2.0 web client of the Google Cloud project. Missing = sign-in answers "unavailable" (dev) / refuses to boot (production). */
  GOOGLE_CLIENT_ID: optionalString,
  GOOGLE_CLIENT_SECRET: optionalString,
  /** Absolute URL of `GET /api/auth/google/callback` as registered in Google Cloud Console. */
  GOOGLE_CALLBACK_URL: optionalUrl,
  /** Where the customer app lives (login redirects land here). Default = WEB_ORIGIN. */
  FRONTEND_URL: optionalUrl,
  /** Where the admin app lives. Default = ADMIN_ORIGIN, else http://localhost:3001. */
  ADMIN_FRONTEND_URL: optionalUrl,
  /** Key for the session-id HMAC and the OAuth state cookie signature (>= 32 chars). Required in production; dev generates one per run. */
  SESSION_SECRET: optionalString,
  SESSION_TTL_DAYS: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
    z.coerce.number().int().min(1).max(90).default(DEFAULT_SESSION_TTL_DAYS),
  ),
  /** Credit of the wallet of a NEW account (1 credit = 1 VND). */
  NEW_USER_CREDIT: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
    z.coerce.number().nonnegative().default(DEFAULT_NEW_USER_CREDIT),
  ),
  /** Google accounts allowed into the admin app (comma separated, case-insensitive). Empty = nobody. */
  ADMIN_EMAILS: z.preprocess(
    (v) => (typeof v === 'string' ? parseAdminEmails(v) : v),
    z.array(z.string().regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'must be a list of e-mail addresses')).default([]),
  ),
  /** `Secure` flag (and `__Host-` prefix) on the cookies: true behind HTTPS, false for http://localhost. */
  COOKIE_SECURE: boolString.default(false),
  /**
   * Internal testing escape hatch, default true. false = no login at all (every request acts as an admin
   * owning the legacy 'default' wallet). Refused when NODE_ENV=production.
   */
  AUTH_REQUIRED: boolString.default(true),

  // Per-customer short-term script memory (T-934, contracts/11). Applies to templates whose skill uses compose.py.
  /** How many of a customer's latest videos (per template) are avoided again. 0 = memory off. */
  SCRIPT_MEMORY_SIZE: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
    z.coerce.number().int().min(0).max(SCRIPT_MEMORY_MAX_SIZE).default(SCRIPT_MEMORY_DEFAULT_SIZE),
  ),
  /** A remembered video is forgotten after this many days (read-time window; the hard TTL index is 90 days). */
  SCRIPT_MEMORY_TTL_DAYS: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
    z.coerce.number().int().min(1).max(SCRIPT_USAGE_RETENTION_DAYS).default(SCRIPT_MEMORY_DEFAULT_TTL_DAYS),
  ),

  // Fake video provider (test / no-key runs) — see T-030.
  VIDEO_FAKE: boolString.default(false),
  VIDEO_FAKE_MODE: z.enum(['retryable', 'fatal', 'timeout']).optional(),
  VIDEO_FAKE_FAIL_TIMES: z.coerce.number().int().min(0).optional(),
  VIDEO_FAKE_DELAY_MS: z.coerce.number().int().min(0).optional(),
});

/** T-933: cross-field rules for the sign-in settings. Paths are variable names only, never values. */
export const ApiEnvSchema = ApiEnvObjectSchema.superRefine((env, ctx) => {
  if (env.SESSION_SECRET !== undefined && env.SESSION_SECRET.length < 32) {
    ctx.addIssue({ code: 'custom', path: ['SESSION_SECRET'], message: 'must be at least 32 characters' });
  }
  if (env.NODE_ENV !== 'production') return;
  if (!env.AUTH_REQUIRED) {
    ctx.addIssue({ code: 'custom', path: ['AUTH_REQUIRED'], message: 'AUTH_REQUIRED=false is not allowed when NODE_ENV=production' });
    return;
  }
  const requiredInProduction = ['SESSION_SECRET', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_CALLBACK_URL'] as const;
  for (const name of requiredInProduction) {
    if (env[name] === undefined) {
      ctx.addIssue({ code: 'custom', path: [name], message: `${name} is required when NODE_ENV=production` });
    }
  }
});
export type ApiEnv = z.infer<typeof ApiEnvSchema>;

// --- agent-service --------------------------------------------------------------------

/**
 * agent-service env (contracts/11). Deliberately has **no** MINIO_*, GEMINI_*, HIGGSFIELD_*,
 * or TEIN_* keys — the agent never touches the video provider or storage directly.
 */
export const AgentEnvSchema = BaseEnvSchema.extend({
  API_INTERNAL_URL: z.url(),
  WORKER_CONCURRENCY: z.coerce.number().int().min(1).default(1),

  /** 9router base URL, WITHOUT `/v1`. */
  ROUTER_BASE_URL: z.url(),
  ROUTER_API_KEY: optionalString,
  /** Fallback model/combo name on 9router when the template names none. */
  AGENT_MODEL: optionalString,

  WORK_SPACE_DIR: z.string().min(1),
  CLAUDE_CONFIG_DIR: optionalString,

  /** Read-only, optional: M1 agent goes through the api internal API. */
  MONGO_URL: optionalString,
});
export type AgentEnv = z.infer<typeof AgentEnvSchema>;

// --- loader ---------------------------------------------------------------------------

export type LoadConfigOptions = {
  /** Defaults to `process.env`. */
  env?: EnvSource;
  /** Short service name used in the error message (`api`, `agent-service`). */
  service?: string;
};

/**
 * Validate `env` against `schema` and return the typed config.
 * @throws ConfigError listing every missing/invalid variable (`VAR: message`).
 */
export function loadConfig<T>(schema: z.ZodType<T>, options: LoadConfigOptions = {}): T {
  const env = options.env ?? process.env;
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    // Missing required vars surface as "VAR: Invalid input: expected string, received undefined".
    const problems = formatZodIssues(parsed.error).map((p) =>
      /expected (string|boolean), received undefined/.test(p)
        ? `${p.split(': ')[0]} is required (missing or empty)`
        : p,
    );
    if (options.service) problems.unshift(`service: ${options.service}`);
    throw new ConfigError(problems);
  }
  return parsed.data;
}
