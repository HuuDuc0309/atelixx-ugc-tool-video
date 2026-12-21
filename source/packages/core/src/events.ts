// Run events & SSE (contracts/08-events-sse.md).
import { z } from 'zod';
import { IdSchema, IsoDateTimeSchema } from './common.js';
import { DEBUG_FIELD_MAX_CHARS, DEBUG_TRUNCATED_MARK } from './constants.js';
import {
  DebugEventKindSchema,
  StatusStateSchema,
  StatusStepSchema,
  type StatusState,
  type StatusStep,
} from './enums.js';
import { ErrorCodeSchema } from './errors.js';

export const RunEventType = [
  'run.started',
  'status',
  'assistant.message',
  'artifact.created',
  'run.completed',
  'run.error',
  'run.locked',
] as const;
export type RunEventType = (typeof RunEventType)[number];
export const RunEventTypeSchema = z.enum(RunEventType);

// --- Payload schemas ---
export const RunStartedPayloadSchema = z.object({ runId: z.string() });
export const StatusPayloadSchema = z.object({
  step: StatusStepSchema,
  state: StatusStateSchema,
  /** Vietnamese, shown directly to the customer. */
  message: z.string(),
});
export const AssistantMessagePayloadSchema = z.object({ text: z.string() });
export const ArtifactCreatedPayloadSchema = z.object({
  generationId: z.string(),
  videoUrl: z.string(),
  durationSec: z.number().nullable(),
});
export const RunCompletedPayloadSchema = z.object({ runId: z.string() });
export const RunErrorPayloadSchema = z.object({
  runId: z.string(),
  code: ErrorCodeSchema,
  message: z.string(),
});
/** Project locked → UI locks the input. */
export const RunLockedPayloadSchema = z.object({});

export const RunEventPayloadSchemas = {
  'run.started': RunStartedPayloadSchema,
  status: StatusPayloadSchema,
  'assistant.message': AssistantMessagePayloadSchema,
  'artifact.created': ArtifactCreatedPayloadSchema,
  'run.completed': RunCompletedPayloadSchema,
  'run.error': RunErrorPayloadSchema,
  'run.locked': RunLockedPayloadSchema,
} as const satisfies Record<RunEventType, z.ZodType>;

export type RunEventPayloads = {
  [K in RunEventType]: z.infer<(typeof RunEventPayloadSchemas)[K]>;
};
export type StatusPayload = RunEventPayloads['status'];

/**
 * Event envelope. `RunEvent` (no type arg) is a discriminated union on `type`,
 * so `if (e.type === 'status') e.payload.step` narrows correctly.
 */
export type RunEvent<T extends RunEventType = RunEventType> = {
  [K in T]: {
    id: string;
    projectId: string;
    runId: string | null;
    /** Increasing per project (counters). */
    seq: number;
    type: K;
    payload: RunEventPayloads[K];
    /** ISO */
    createdAt: string;
  };
}[T];

const envelope = {
  id: IdSchema,
  projectId: z.string(),
  runId: z.string().nullable(),
  seq: z.number().int().positive(),
  createdAt: IsoDateTimeSchema,
};

/** Validates a full event (e.g. Redis message / SSE `data`), discriminated on `type`. */
export const RunEventSchema = z.discriminatedUnion('type', [
  z.object({ ...envelope, type: z.literal('run.started'), payload: RunStartedPayloadSchema }),
  z.object({ ...envelope, type: z.literal('status'), payload: StatusPayloadSchema }),
  z.object({
    ...envelope,
    type: z.literal('assistant.message'),
    payload: AssistantMessagePayloadSchema,
  }),
  z.object({
    ...envelope,
    type: z.literal('artifact.created'),
    payload: ArtifactCreatedPayloadSchema,
  }),
  z.object({ ...envelope, type: z.literal('run.completed'), payload: RunCompletedPayloadSchema }),
  z.object({ ...envelope, type: z.literal('run.error'), payload: RunErrorPayloadSchema }),
  z.object({ ...envelope, type: z.literal('run.locked'), payload: RunLockedPayloadSchema }),
]);

/** Parse a payload for a given event type (throws ZodError if invalid). */
export function parseRunEventPayload<T extends RunEventType>(
  type: T,
  payload: unknown,
): RunEventPayloads[T] {
  return RunEventPayloadSchemas[type].parse(payload) as RunEventPayloads[T];
}

/** Standard Vietnamese status messages. `*\/error` uses the error message instead. */
export const STATUS_MESSAGES = {
  agent: { running: 'Đang đọc mẫu video và thông tin của bạn…' },
  prompt: {
    running: 'Đang viết kịch bản hình ảnh cho video…',
    done: 'Đã chuẩn bị xong, bắt đầu tạo video.',
  },
  video: {
    running: 'Đang tạo video, thường mất vài phút…',
    done: 'Video đã sẵn sàng.',
  },
} as const satisfies Record<StatusStep, Partial<Record<StatusState, string>>>;

/** Build a `status` payload with the standard message (or `errorMessage`/fallback for state 'error'). */
export function statusPayload(
  step: StatusStep,
  state: StatusState,
  errorMessage?: string,
): StatusPayload {
  const standard = (STATUS_MESSAGES[step] as Partial<Record<StatusState, string>>)[state];
  const message =
    state === 'error'
      ? (errorMessage ?? standard ?? 'Có lỗi xảy ra.')
      : (standard ?? errorMessage ?? '');
  return { step, state, message };
}

/** Redis Pub/Sub channel for a project's events. */
export function projectEventsChannel(projectId: string): string {
  return `project:${projectId}`;
}

// --- Admin debug events (T-911) -------------------------------------------------------
// A separate stream: `debug_events` collection + `debug:<runId>` channel. Never stored in
// `run_events` nor published on `project:<id>`, so a customer never sees a debug run.

/**
 * One debug timeline entry. `input`/`output` are already-truncated strings (JSON for tool
 * input / structured outputs, plain text for prompts / assistant / thinking / tool results).
 *
 * Field use per `kind` (contracts/09, T-913):
 * - `prompt`      `name` = 'system' | 'user' (null = user), `input` = full prompt text
 * - `session`     `name` = 'init', `output` = JSON {@link DebugSessionInfo}
 * - `assistant`   `output` = one assistant text block
 * - `thinking`    `output` = one thinking block (only when the model emits it)
 * - `tool_call`   `name` = tool, `input` = args JSON, `toolUseId` pairs it with its result
 * - `tool_result` `name` = tool, `output` = result text, `toolUseId`, `isError`
 * - `file`        `name` = path / skill read
 * - `step`        `name` = step, `output` = JSON details
 * - `usage`       `output` = JSON {@link DebugUsageInfo}
 * - `error`       `name` = where, `output` = JSON/text
 */
export const DebugEventPayloadSchema = z.object({
  kind: DebugEventKindSchema,
  /** Tool / skill / step / file name. */
  name: z.string().max(200).nullable().default(null),
  input: z.string().max(DEBUG_FIELD_MAX_CHARS).nullable().default(null),
  output: z.string().max(DEBUG_FIELD_MAX_CHARS).nullable().default(null),
  /** SDK `tool_use` id: pairs a `tool_call` with its `tool_result` (T-913). */
  toolUseId: z.string().max(200).nullable().default(null),
  /** `tool_result` the tool reported as failed (T-913). */
  isError: z.boolean().default(false),
  /** ISO 8601. */
  at: IsoDateTimeSchema,
});
export type DebugEventPayload = z.infer<typeof DebugEventPayloadSchema>;
/** What a producer may pass: defaulted fields optional. */
export type DebugEventPayloadInput = z.input<typeof DebugEventPayloadSchema>;

/** `output` of a `session` event (SDK `system/init`). Tolerant: every field has a default. */
export const DebugSessionInfoSchema = z.object({
  model: z.string().nullable().default(null),
  cwd: z.string().nullable().default(null),
  tools: z.array(z.string()).default([]),
  skills: z.array(z.string()).default([]),
  mcpServers: z.array(z.object({ name: z.string(), status: z.string().default('') })).default([]),
  permissionMode: z.string().nullable().default(null),
  claudeCodeVersion: z.string().nullable().default(null),
  /** The run asked for the stub video (fake provider, no credit). */
  stub: z.boolean().default(false),
});
export type DebugSessionInfo = z.infer<typeof DebugSessionInfoSchema>;

/** `output` of a `usage` event (SDK `result`). Cost is the SDK's estimate in USD. */
export const DebugUsageInfoSchema = z.object({
  subtype: z.string().default('success'),
  isError: z.boolean().default(false),
  numTurns: z.number().nullable().default(null),
  durationMs: z.number().nullable().default(null),
  durationApiMs: z.number().nullable().default(null),
  totalCostUsd: z.number().nullable().default(null),
  stopReason: z.string().nullable().default(null),
  tokens: z
    .object({
      input: z.number().default(0),
      output: z.number().default(0),
      cacheRead: z.number().default(0),
      cacheCreation: z.number().default(0),
    })
    .default({ input: 0, output: 0, cacheRead: 0, cacheCreation: 0 }),
  /** Per-model totals when the SDK reports them. */
  modelUsage: z
    .record(
      z.string(),
      z.object({
        inputTokens: z.number().default(0),
        outputTokens: z.number().default(0),
        cacheReadInputTokens: z.number().default(0),
        cacheCreationInputTokens: z.number().default(0),
        costUSD: z.number().nullable().default(null),
      }),
    )
    .default({}),
});
export type DebugUsageInfo = z.infer<typeof DebugUsageInfoSchema>;

/** Wire/stored debug event: envelope + payload fields flattened for the admin timeline. */
export type DebugEvent<T extends DebugEventPayload = DebugEventPayload> = T & {
  id: string;
  projectId: string;
  runId: string;
  /** Increasing per run. */
  seq: number;
  createdAt: string;
};

/** Redis Pub/Sub channel for one debug run's timeline. */
export function debugEventsChannel(runId: string): string {
  return `debug:${runId}`;
}

/**
 * Cut `text` to at most `max` chars, ending with {@link DEBUG_TRUNCATED_MARK} when it was cut
 * (the result never exceeds `max`).
 */
export function truncateDebugText(text: string, max: number = DEBUG_FIELD_MAX_CHARS): string {
  if (text.length <= max) return text;
  const keep = Math.max(0, max - DEBUG_TRUNCATED_MARK.length);
  return `${text.slice(0, keep)}${DEBUG_TRUNCATED_MARK}`.slice(0, max);
}

/** Serialize an arbitrary value to a string of at most `max` chars (debug fields). */
export function debugJson(value: unknown, max: number = DEBUG_FIELD_MAX_CHARS): string | null {
  if (value === undefined || value === null) return null;
  let text: string;
  try {
    text = typeof value === 'string' ? value : JSON.stringify(value);
  } catch {
    text = String(value);
  }
  if (text === undefined) return null;
  return truncateDebugText(text, max);
}

/** SSE frame for one event: `id: <seq>\nevent: <type>\ndata: <JSON>\n\n`. */
export function formatSseEvent(event: RunEvent): string {
  return `id: ${event.seq}\nevent: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`;
}

/** SSE heartbeat comment. */
export const SSE_HEARTBEAT_FRAME = ': ping\n\n';
