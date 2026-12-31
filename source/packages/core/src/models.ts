// MongoDB document schemas (contracts/02-data-model.md). Times are `Date` in Mongo.
// Validate with these schemas before writing (contract 02).
import { z } from 'zod';
import { InputValuesSchema } from './common.js';
import { GenerationCostsSchema } from './costs.js';
import {
  AspectRatioSchema,
  ComposeStatusSchema,
  DebugEventKindSchema,
  GenerationStatusSchema,
  LedgerTypeSchema,
  MessageRoleSchema,
  ProjectStatusSchema,
  RunStatusSchema,
  RunTriggerSchema,
  VideoProviderIdSchema,
  VoiceClipStatusSchema,
  GenerationWarningCodeSchema,
} from './enums.js';
import { ErrorInfoSchema } from './errors.js';
import { RunEventTypeSchema } from './events.js';
import { ComposeErrorSchema, FitAppliedSchema } from './jobs.js';
import {
  SCRIPT_META_MAX_CHAIN,
  SCRIPT_META_MAX_CLAIMS,
  SCRIPT_META_MAX_LINES,
} from './constants.js';
import { ProviderCostSchema } from './provider.js';
import { VoiceSegmentSchema } from './voice.js';

/** Collection names. */
export const Collections = {
  projects: 'projects',
  messages: 'messages',
  runs: 'runs',
  generations: 'generations',
  runEvents: 'run_events',
  /** Admin debug timeline (T-911) — never read by the customer API. */
  debugEvents: 'debug_events',
  counters: 'counters',
  settings: 'settings',
  creditAccounts: 'credit_accounts',
  creditLedger: 'credit_ledger',
  workspaceVersions: 'workspace_versions',
  /** Voice-over clips (T-922): one per run, kept even when failed. */
  voiceClips: 'voice_clips',
  /** Google sign-in accounts (T-933). */
  users: 'users',
  /** Login sessions (T-933): `_id` = HMAC of the cookie token, TTL index on `expiresAt`. */
  sessions: 'sessions',
  /** Per-customer short-term script memory (T-934): ids/hashes of what a customer's latest videos used. */
  scriptUsages: 'script_usages',
} as const;
export type CollectionName = (typeof Collections)[keyof typeof Collections];

const DocIdSchema = z.string().min(1);
const DateSchema = z.date();

// --- projects ---
export const ReferenceImageSchema = z.object({
  id: DocIdSchema,
  /** imageSlots[].key */
  slot: z.string(),
  mime: z.string(),
  size: z.number().int().nonnegative(),
  /** MinIO key: projects/<projectId>/inputs/<imageId>.<ext> */
  key: z.string(),
  createdAt: DateSchema,
});
export type ReferenceImage = z.infer<typeof ReferenceImageSchema>;

export const ProjectSchema = z.object({
  _id: DocIdSchema,
  /** Default: template.name + " – " + date. */
  title: z.string(),
  templateSlug: z.string(),
  templateVersion: z.string().nullable(),
  status: ProjectStatusSchema,
  inputValues: InputValuesSchema,
  /** Extra note typed by the customer; '' if none. */
  note: z.string(),
  referenceImages: z.array(ReferenceImageSchema),
  /** M1 = 'default'. */
  creditAccountId: z.string(),
  /**
   * T-933: owner (`users._id`). Absent/null = legacy project created before login existed: only the
   * admin API sees it, no customer does.
   */
  userId: z.string().nullable().optional(),
  activeRunId: z.string().nullable(),
  /** T-911: admin debug run (hidden from the customer history, emits debug events). */
  debug: z.boolean().default(false),
  /** T-911: debug run asked for the stub video (fake provider, no credit). */
  stub: z.boolean().default(false),
  createdAt: DateSchema,
  updatedAt: DateSchema,
  completedAt: DateSchema.nullable(),
});
export type Project = z.infer<typeof ProjectSchema>;

// --- messages ---
export const MessageSchema = z.object({
  _id: DocIdSchema,
  projectId: z.string(),
  role: MessageRoleSchema,
  text: z.string(),
  runId: z.string().nullable(),
  createdAt: DateSchema,
});
export type Message = z.infer<typeof MessageSchema>;

// --- runs ---
export const RunSchema = z.object({
  _id: DocIdSchema,
  projectId: z.string(),
  trigger: RunTriggerSchema,
  status: RunStatusSchema,
  /** Actual agent model used. */
  agentModel: z.string().nullable(),
  error: ErrorInfoSchema.nullable(),
  createdAt: DateSchema,
  startedAt: DateSchema.nullable(),
  /**
   * T-920: when the agent session ended after a media job was accepted (handoff). The run stays
   * `running` until the media worker closes it. Absent/null on runs created before T-920 and on
   * runs whose agent has not handed off.
   */
  agentFinishedAt: DateSchema.nullable().optional(),
  finishedAt: DateSchema.nullable(),
});
export type Run = z.infer<typeof RunSchema>;

// --- generations ---
export const GenerationParamsSchema = z.object({
  durationSec: z.number().int(),
  aspectRatio: AspectRatioSchema,
  /** From template.video.resolution; absent = provider default. */
  resolution: z.string().min(1).optional(),
});
export type GenerationParams = z.infer<typeof GenerationParamsSchema>;

export const GenerationOutputSchema = z.object({
  /** MinIO key: projects/<projectId>/generations/<generationId>/video.mp4 */
  key: z.string(),
  mime: z.string(),
  durationSec: z.number().nullable(),
  sizeBytes: z.number().int().nonnegative(),
});
export type GenerationOutput = z.infer<typeof GenerationOutputSchema>;

/** Warning on a generation (admin/debug only — never shown to the customer). */
export const GenerationWarningSchema = z.object({
  code: GenerationWarningCodeSchema,
  message: z.string().max(2000),
});
export type GenerationWarning = z.infer<typeof GenerationWarningSchema>;

/**
 * Voice compose state of a generation (T-922). Absent = the template has no voice (or the generation
 * predates T-922). `pending` from the moment the `video.compose` job is enqueued; the terminal states
 * come from `video.compose.result` (or the watchdog). On `succeeded`, `generation.output` points at the
 * mixed file (`outputKey`) and the original video moves to `generation.rawOutput`.
 */
export const GenerationComposeSchema = z.object({
  status: ComposeStatusSchema,
  /** MinIO key of the mixed mp4 (succeeded). */
  outputKey: z.string().optional(),
  error: ComposeErrorSchema.optional(),
  /** What `fitAudio` did when the voice was longer than the video. */
  fitApplied: FitAppliedSchema.optional(),
  /** When the join enqueued the compose job — the watchdog's `COMPOSE_STALE_MS` clock. */
  startedAt: DateSchema.optional(),
  finishedAt: DateSchema.optional(),
});
export type GenerationCompose = z.infer<typeof GenerationComposeSchema>;

export const GenerationSchema = z.object({
  _id: DocIdSchema,
  projectId: z.string(),
  runId: z.string(),
  templateSlug: z.string(),
  templateVersion: z.string().nullable(),
  provider: VideoProviderIdSchema,
  model: z.string(),
  agentModel: z.string().nullable(),
  masterPrompt: z.string(),
  referenceImageIds: z.array(z.string()),
  params: GenerationParamsSchema,
  status: GenerationStatusSchema,
  error: ErrorInfoSchema.nullable(),
  estimatedCost: z.number(),
  actualCost: z.number().nullable(),
  /** Real cost reported by the provider (USD), for reconciliation. Absent/null = not reported. */
  providerCost: ProviderCostSchema.nullable().optional(),
  output: GenerationOutputSchema.nullable(),
  providerJobId: z.string().nullable(),
  /** T-911: generated with the fake provider and no credit movement (admin debug only). */
  stub: z.boolean().default(false),
  /**
   * T-922 (all optional: generations written before T-922 parse unchanged).
   * `costs`: USD breakdown set at settlement; `warnings`: admin-only notes (`VOICE_FAILED`,
   * `COMPOSE_FAILED`); `compose`: voice mixing state; `rawOutput`: the ORIGINAL video (no voice) once
   * `output` was replaced by the mixed one.
   */
  costs: GenerationCostsSchema.optional(),
  warnings: z.array(GenerationWarningSchema).optional(),
  compose: GenerationComposeSchema.optional(),
  rawOutput: GenerationOutputSchema.nullable().optional(),
  createdAt: DateSchema,
  startedAt: DateSchema.nullable(),
  finishedAt: DateSchema.nullable(),
});
export type Generation = z.infer<typeof GenerationSchema>;

// --- voice_clips (T-922) ---
/**
 * One voice-over clip (collection `voice_clips`, `_id` = audioId, unique `runId`). A failed attempt is
 * stored too (`status: 'failed'`, `key: null`, `error`) so the admin can audit it. `costUsd` is 0 for a
 * failed or stub clip; `characters` = characters sent (priced via `voiceCostUsd`).
 */
export const VoiceClipSchema = z.object({
  _id: DocIdSchema,
  projectId: z.string(),
  runId: z.string(),
  /** MinIO key `projects/<projectId>/voice/<audioId>.mp3`; null when the clip failed. */
  key: z.string().nullable(),
  mime: z.string(),
  durationSec: z.number().nonnegative().nullable(),
  characters: z.number().int().nonnegative(),
  costUsd: z.number().nonnegative(),
  voiceId: z.string(),
  modelId: z.string(),
  /** T-939: the template's voice tempo when the clip was accepted; the join sends it to video-service. */
  tempo: z.number().positive().optional(),
  /** The agent's lines as sent (for debug display). */
  segments: z.array(VoiceSegmentSchema),
  status: VoiceClipStatusSchema,
  error: ErrorInfoSchema.nullable().default(null),
  /** Admin debug stub: no provider call (a tiny silent mp3), `costUsd` 0. */
  stub: z.boolean().default(false),
  createdAt: DateSchema,
});
export type VoiceClip = z.infer<typeof VoiceClipSchema>;

// --- script_usages (T-934) ---
/** An opaque id / hash (shot id, claim id, line hash). Never free text. */
const ScriptIdSchema = z.string().regex(/^[A-Za-z0-9_.:-]{1,64}$/);
/**
 * What one composed script used, as ids only (the `META:` line `compose.py` prints, minus the spoken text):
 * `template` = the composer's template key ("A"), `chain` = shot ids, `claims` = claim ids, `lineIds` = sha1[:8]
 * hashes of the spoken lines. Stored per customer, handed back to `compose.py --recent`.
 */
export const ScriptMetaSchema = z.object({
  template: z.string().regex(/^[A-Za-z0-9_.:-]{0,32}$/).default(''),
  chain: z.array(ScriptIdSchema).max(SCRIPT_META_MAX_CHAIN).default([]),
  claims: z.array(ScriptIdSchema).max(SCRIPT_META_MAX_CLAIMS).default([]),
  lineIds: z.array(ScriptIdSchema).max(SCRIPT_META_MAX_LINES).default([]),
  seed: z.number().int().nullable().default(null),
});
export type ScriptMeta = z.infer<typeof ScriptMetaSchema>;

/**
 * One remembered video (collection `script_usages`, unique `runId`). Written only for a real accepted video of a
 * signed-in customer (never a legacy / debug / stub project). A fixed 90-day TTL index removes old rows; the
 * configurable window (default 7 days / 5 videos) is applied when reading.
 */
export const ScriptUsageSchema = z.object({
  _id: DocIdSchema,
  userId: z.string().min(1),
  templateSlug: z.string().min(1),
  runId: z.string().min(1),
  generationId: z.string().nullable().default(null),
  meta: ScriptMetaSchema,
  createdAt: DateSchema,
});
export type ScriptUsage = z.infer<typeof ScriptUsageSchema>;

// --- run_events ---
/** Stored event. `payload` matches RunEventPayloads[type] (see events.ts). */
export const RunEventDocSchema = z.object({
  _id: DocIdSchema,
  projectId: z.string(),
  runId: z.string().nullable(),
  seq: z.number().int().positive(),
  type: RunEventTypeSchema,
  payload: z.unknown(),
  createdAt: DateSchema,
});
export type RunEventDoc = z.infer<typeof RunEventDocSchema>;

// --- counters ---
export const CounterSchema = z.object({
  /** 'events:<projectId>' */
  _id: z.string(),
  seq: z.number().int(),
});
export type Counter = z.infer<typeof CounterSchema>;

export function eventCounterId(projectId: string): string {
  return `events:${projectId}`;
}

/** Counter id for the per-run debug timeline seq (T-911). */
export function debugEventCounterId(runId: string): string {
  return `debug:${runId}`;
}

// --- debug_events (T-911) ---
/** Stored debug timeline entry. `payload` matches `DebugEventPayload` (see events.ts). */
export const DebugEventDocSchema = z.object({
  _id: DocIdSchema,
  projectId: z.string(),
  runId: z.string(),
  seq: z.number().int().positive(),
  kind: DebugEventKindSchema,
  name: z.string().nullable(),
  input: z.string().nullable(),
  output: z.string().nullable(),
  /** T-913: SDK tool_use id pairing tool_call/tool_result (rows written before T-913 lack it). */
  toolUseId: z.string().nullable().default(null),
  /** T-913: tool_result the tool reported as failed. */
  isError: z.boolean().default(false),
  /** When the agent observed the step (payload.at). */
  at: DateSchema,
  createdAt: DateSchema,
});
export type DebugEventDoc = z.infer<typeof DebugEventDocSchema>;

// --- settings ---
export const SettingSchema = z.object({
  /** setting key */
  _id: z.string(),
  value: z.unknown(),
  updatedAt: DateSchema,
});
export type Setting = z.infer<typeof SettingSchema>;

// --- credit_accounts ---
export const CreditAccountSchema = z.object({
  /** 'default' */
  _id: z.string(),
  name: z.string(),
  balance: z.number(),
  updatedAt: DateSchema,
});
export type CreditAccount = z.infer<typeof CreditAccountSchema>;

// --- credit_ledger ---
export const LedgerEntrySchema = z.object({
  _id: DocIdSchema,
  accountId: z.string(),
  runId: z.string().nullable(),
  generationId: z.string().nullable(),
  type: LedgerTypeSchema,
  /** reserve: negative (amount taken); refund: positive (amount returned). */
  amount: z.number(),
  balanceAfter: z.number(),
  note: z.string(),
  createdAt: DateSchema,
});
export type LedgerEntry = z.infer<typeof LedgerEntrySchema>;

// --- workspace_versions ---
export const WorkspaceVersionSchema = z.object({
  _id: DocIdSchema,
  /** Relative path inside work_space. */
  path: z.string(),
  backupPath: z.string(),
  createdAt: DateSchema,
});
export type WorkspaceVersion = z.infer<typeof WorkspaceVersionSchema>;

// --- users (T-933) ---
/**
 * A Google account that signed in. `googleSub` (the stable Google subject id) is the identity; the email
 * is only for display and the admin allow-list, it can change on Google's side. The role is NOT stored:
 * admin is decided from env `ADMIN_EMAILS` at login and re-checked on every admin request.
 */
export const UserSchema = z.object({
  _id: DocIdSchema,
  googleSub: z.string().min(1),
  email: z.string().min(3),
  /** Lower-cased `email` (unique index). */
  emailLower: z.string().min(3),
  name: z.string(),
  picture: z.string().nullable(),
  /** This person's own wallet (`credit_accounts._id`), created together with the user. */
  creditAccountId: z.string().min(1),
  createdAt: DateSchema,
  lastLoginAt: DateSchema,
});
export type User = z.infer<typeof UserSchema>;

// --- sessions (T-933) ---
/**
 * A login session. The browser holds a random token in an httpOnly cookie; `_id` is the HMAC-SHA256 of
 * that token (with `SESSION_SECRET`), so a leaked database does not leak usable sessions. `app` keeps a
 * web session from being accepted by the admin API and the other way round.
 */
export const SessionSchema = z.object({
  _id: z.string().min(1),
  userId: z.string().min(1),
  app: z.enum(['web', 'admin']),
  createdAt: DateSchema,
  /** TTL index (`expireAfterSeconds: 0`) deletes the document at this time. */
  expiresAt: DateSchema,
});
export type Session = z.infer<typeof SessionSchema>;
