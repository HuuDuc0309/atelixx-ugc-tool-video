// In-process MCP server `app` for one agent run (contracts/09-agent-mcp-tools.md §"MCP tools").
// Tools of the model (plus the script tools of T-918):
//   get_project_context — re-read the run context (optional for the model).
//   generate_video      — create ONE media job and return as soon as the api accepted it (T-920);
//                         the agent session is then stopped (sdk.ts PostToolUse hook) and the api's
//                         media worker closes the run. Never throws.
//   generate_voice      — T-927, only for a template that has `voice`: hands the voice-over lines to the api
//                         (the ElevenLabs key never leaves the api). T-928: ASYNCHRONOUS like generate_video —
//                         the tool returns `{ ok, accepted, audioId }` right after the api accepted it (the api
//                         queues `voice.generate`); it never returns or waits for audio facts. Never throws.
//                         The session ends once BOTH `generate_voice` is settled (accepted, or a final error)
//                         and `generate_video` accepted, in either order.
// Both return JSON text; errors come back as `{ error: { code, message } }` so the agent can
// relay a Vietnamese message instead of the run crashing.
import {
  DEFAULT_ERROR_MESSAGES,
  GenerateVideoToolInputShape,
  GenerateVideoToolOutputSchema,
  GenerateVoiceToolInputShape,
  GenerateVoiceToolOutputSchema,
  GetProjectContextInputShape,
  MCP_SERVER_NAME,
  RunScriptInputShape,
  TOOL_GENERATE_VIDEO,
  TOOL_GENERATE_VOICE,
  TOOL_GET_PROJECT_CONTEXT,
  TOOL_RUN_SCRIPT,
  TOOL_WRITE_SCRATCH,
  VOICE_MAX_INVALID_PARAMS_ATTEMPTS,
  WriteScratchInputShape,
  countVoiceCharacters,
  isAppError,
  statusPayload,
  type GenerateVideoToolInput,
  type GenerateVideoToolOutput,
  type GenerateVoiceToolInput,
  type GenerateVoiceToolOutput,
  type ProjectContextDto,
  type ToolError,
} from '@ugc/core';
import type { Logger } from '@ugc/shared/agent';
import {
  createSdkMcpServer,
  tool,
  type SdkMcpToolDefinition,
} from '@anthropic-ai/claude-agent-sdk';
import type { InternalClient } from './internal-client.js';
import type { DebugEmitter } from './debug-events.js';
import type { AgentMcp } from './sdk.js';
import type { ScriptSandbox } from './script-sandbox.js';
import type { JobContext } from './worker.js';

/** Fully-qualified MCP tool names the SDK exposes (see SDK_NOTES.md). */
export const GENERATE_VIDEO_TOOL = `mcp__${MCP_SERVER_NAME}__${TOOL_GENERATE_VIDEO}`;
export const GENERATE_VOICE_TOOL = `mcp__${MCP_SERVER_NAME}__${TOOL_GENERATE_VOICE}`;
export const GET_PROJECT_CONTEXT_TOOL = `mcp__${MCP_SERVER_NAME}__${TOOL_GET_PROJECT_CONTEXT}`;

/** Tool names the SDK wrapper must allow (contracts/09 allowedTools). */
export const APP_ALLOWED_TOOLS = [GET_PROJECT_CONTEXT_TOOL, GENERATE_VIDEO_TOOL] as const;
/** T-927: only present when the template has `voice` (the tool is not even registered otherwise). */
export const VOICE_ALLOWED_TOOLS = [GENERATE_VOICE_TOOL] as const;

export const RUN_SCRIPT_TOOL = `mcp__${MCP_SERVER_NAME}__${TOOL_RUN_SCRIPT}`;
export const WRITE_SCRATCH_TOOL = `mcp__${MCP_SERVER_NAME}__${TOOL_WRITE_SCRATCH}`;
/** T-918: only present when the run has a script sandbox (scratch dir). */
export const SCRIPT_ALLOWED_TOOLS = [RUN_SCRIPT_TOOL, WRITE_SCRATCH_TOOL] as const;

/** generate_video calls allowed in one run while the api keeps answering INVALID_PARAMS (T-917). */
export const MAX_INVALID_PARAMS_ATTEMPTS = 3;

/**
 * Per-call wall clock for the server (SDK_NOTES). T-920: no tool waits for a video any more (the
 * slowest is `generate_video` = one internal HTTP call, 30 s timeout), so a short ceiling is plenty.
 */
const SERVER_TOOL_TIMEOUT_MS = 120_000;

export type CreateAppMcpServerParams = {
  client: InternalClient;
  jobCtx: JobContext;
  logger: Logger;
  /** T-911: debug timeline emitter (no-op when absent — normal runs never emit debug events). */
  debug?: DebugEmitter;
  /** T-918: sandboxed `run_script` / `write_scratch`. Absent → those two tools are not registered. */
  sandbox?: ScriptSandbox;
  /** T-911: stub video for this run (from ctx.project.stub; only a debug project can set it). */
  stub?: boolean;
  /** T-927: the template has `voice` → register `generate_voice` and wait for it before ending the session. */
  voice?: boolean;
};

export type AppMcpServer = ReturnType<typeof createSdkMcpServer>;

/** SDK tool result carrying JSON text (never throws). */
function textResult(value: unknown): { content: [{ type: 'text'; text: string }] } {
  return { content: [{ type: 'text', text: JSON.stringify(value) }] };
}

/** Map any error to a customer-safe ToolError (Vietnamese message). */
function toToolError(err: unknown): ToolError {
  if (isAppError(err)) {
    return {
      code: err.code,
      message: err.message || DEFAULT_ERROR_MESSAGES[err.code],
      ...(err.retryAfterSec !== undefined ? { retryAfterSec: err.retryAfterSec } : {}),
    };
  }
  const name = (err as { name?: string } | null)?.name;
  if (name === 'AbortError' || name === 'TimeoutError') {
    return { code: 'TIMEOUT', message: DEFAULT_ERROR_MESSAGES.TIMEOUT };
  }
  return { code: 'INTERNAL', message: DEFAULT_ERROR_MESSAGES.INTERNAL };
}

/**
 * Build the two `app` tool definitions bound to one run (exported for tests). `jobCtx` is a
 * closure — the model never supplies projectId/runId. `generate_video` records the accepted media
 * job on `jobCtx.generation` so the worker can hand the run off (and the stop hook can fire).
 */
export function createAppTools(params: CreateAppMcpServerParams): {
  getProjectContext: SdkMcpToolDefinition<typeof GetProjectContextInputShape>;
  generateVideo: SdkMcpToolDefinition<typeof GenerateVideoToolInputShape>;
  generateVoice?: SdkMcpToolDefinition<typeof GenerateVoiceToolInputShape>;
  runScript?: SdkMcpToolDefinition<typeof RunScriptInputShape>;
  writeScratch?: SdkMcpToolDefinition<typeof WriteScratchInputShape>;
} {
  const { client, jobCtx, logger } = params;
  /** T-911: this debug run asked for a stub video (fake provider, no credit). */
  const stub = params.stub === true;
  const log = logger.child({ projectId: jobCtx.projectId, runId: jobCtx.runId });

  /**
   * Contract 09: at most one media job per run. Second call → GENERATION_EXISTS error. The one
   * exception (T-917): the api rejected the request with INVALID_PARAMS (e.g. prompt over the
   * model's character limit) — nothing was created or charged, so the agent may fix it and call
   * again, up to MAX_INVALID_PARAMS_ATTEMPTS calls in total.
   */
  let videoRequested = false;
  let videoAttempts = 0;

  const getProjectContext = tool(
    TOOL_GET_PROJECT_CONTEXT,
    'Read the current project context (template, customer inputs, reference images, instructions, rules). Use it only if you need to re-check the input.',
    GetProjectContextInputShape,
    async () => {
      // T-913: the SDK stream already records this call + its result (paired by tool_use id),
      // so the handler only logs a failure.
      try {
        const ctx: ProjectContextDto = await client.getContext(jobCtx.projectId);
        return textResult(ctx);
      } catch (err) {
        log.warn({ err }, 'get_project_context failed');
        const error = toToolError(err);
        params.debug?.step('get_project_context_failed', { error });
        return textResult({ error });
      }
    },
  );

  const generateVideo = tool(
    TOOL_GENERATE_VIDEO,
    'Create the video for this project from ONE English master prompt and the chosen reference image ids. Call this exactly once. Returns { ok: true, accepted: true, jobId } as soon as the video job is accepted (the video renders afterwards; the session ends right after this result, so write nothing more) or { error }.',
    GenerateVideoToolInputShape,
    async (input: GenerateVideoToolInput) => {
      // T-913: tool_use / tool_result come from the SDK stream (paired by tool_use id); this
      // handler only adds the media-job steps below.
      const output = await runGenerateVideo(input);
      const parsed = GenerateVideoToolOutputSchema.safeParse(output);
      return textResult(parsed.success ? parsed.data : output);
    },
  );

  async function runGenerateVideo(input: GenerateVideoToolInput): Promise<GenerateVideoToolOutput> {
    if (videoRequested) {
      log.warn('generate_video called twice in one run, refusing');
      return {
        error: {
          code: 'GENERATION_EXISTS',
          message: DEFAULT_ERROR_MESSAGES.GENERATION_EXISTS,
        },
      };
    }
    videoRequested = true;
    videoAttempts += 1;
    const firstAttempt = videoAttempts === 1;

    // 1. Prompt is ready → status prompt/done (contract 09 behaviour).
    if (firstAttempt) {
      try {
        await client.emitEvent({
          projectId: jobCtx.projectId,
          runId: jobCtx.runId,
          type: 'status',
          payload: statusPayload('prompt', 'done'),
        });
      } catch (err) {
        log.warn({ err }, 'emit prompt/done failed (continuing)');
      }
    }

    // 2. Create the media job. An HTTP error is returned immediately.
    let jobId: string;
    try {
      const res = await client.createMediaJob({
        runId: jobCtx.runId,
        projectId: jobCtx.projectId,
        kind: 'video',
        params: {
          prompt: input.prompt,
          referenceImageIds: input.referenceImageIds,
          ...(input.durationSec !== undefined ? { durationSec: input.durationSec } : {}),
          ...(input.aspectRatio !== undefined ? { aspectRatio: input.aspectRatio } : {}),
        },
        // T-911: forward the project's stub flag (set by the admin debug submit). The api
        // refuses it for any non-debug project, so a normal run can never use it.
        ...(stub ? { stub: true } : {}),
      });
      jobId = res.jobId;
      jobCtx.generation.mediaJobId = jobId;
      delete jobCtx.generation.error;
      params.debug?.step('media_job_created', { jobId, estimatedCost: res.estimatedCost, stub });
      params.debug?.step('media_job_status', { jobId, status: 'queued', stub });
    } catch (err) {
      const error = toToolError(err);
      jobCtx.generation.error = { code: error.code, message: error.message };
      log.warn({ err, code: error.code }, 'createMediaJob failed');
      // INVALID_PARAMS is decided before any credit moves: let the agent correct and retry.
      if (error.code === 'INVALID_PARAMS' && videoAttempts < MAX_INVALID_PARAMS_ATTEMPTS) {
        videoRequested = false;
      }
      return { error };
    }

    // 3. The api accepted the job (validated, credit reserved, enqueued). Do NOT wait for the video:
    //    the media worker renders it and closes the run; the PostToolUse hook ends this session.
    jobCtx.generation.status = 'queued';
    return { ok: true, accepted: true, jobId };
  }

  /**
   * T-927 `generate_voice`: one clip per run; a retry is allowed only after INVALID_PARAMS (nothing was
   * created or paid), up to VOICE_MAX_INVALID_PARAMS_ATTEMPTS calls. Any other outcome settles the voice:
   * accepted (T-928: the api queued it), or a final error after which the agent must STILL call
   * generate_video (no voice-over).
   */
  let voiceRequested = false;
  let voiceAttempts = 0;

  const generateVoice = params.voice === true
    ? tool(
        TOOL_GENERATE_VOICE,
        'Hand over the voice-over lines of this video. segments = the spoken lines in order (plain spoken text only, 1-500 characters each, optional pauseAfterSec). You do not choose the voice. Call this exactly once. It only ACCEPTS the lines and returns at once { ok: true, accepted: true, audioId } or { error }: the voice is made in the background and mixed into the video automatically, so there is nothing to wait for, read or use from it. After an error you must still call generate_video (the video is delivered without voice-over).',
        GenerateVoiceToolInputShape,
        async (input: GenerateVoiceToolInput) => {
          const output = await runGenerateVoice(input);
          const parsed = GenerateVoiceToolOutputSchema.safeParse(output);
          return textResult(parsed.success ? parsed.data : output);
        },
      )
    : undefined;

  async function runGenerateVoice(input: GenerateVoiceToolInput): Promise<GenerateVoiceToolOutput> {
    if (voiceRequested) {
      log.warn('generate_voice called twice in one run, refusing');
      return { error: { code: 'GENERATION_EXISTS', message: DEFAULT_ERROR_MESSAGES.GENERATION_EXISTS } };
    }
    voiceRequested = true;
    voiceAttempts += 1;
    params.debug?.step('voice_requested', {
      attempt: voiceAttempts,
      segments: input.segments.length,
      characters: countVoiceCharacters(input.segments),
    });
    try {
      const res = await client.generateVoice({ runId: jobCtx.runId, projectId: jobCtx.projectId, segments: input.segments });
      // T-928: accepted = the api stored a pending clip and queued `voice.generate`; nothing else comes back.
      jobCtx.voice = { status: 'succeeded', audioId: res.audioId };
      return { ok: true, accepted: true, audioId: res.audioId };
    } catch (err) {
      const error = toToolError(err);
      log.warn({ err, code: error.code }, 'generate_voice failed');
      // INVALID_PARAMS is decided before anything is created or paid: let the agent fix the lines.
      if (error.code === 'INVALID_PARAMS' && voiceAttempts < VOICE_MAX_INVALID_PARAMS_ATTEMPTS) {
        voiceRequested = false;
      } else {
        // Final: the run goes on without voice-over (the api falls back to the raw video).
        jobCtx.voice = { status: 'failed', error: { code: error.code, message: error.message } };
      }
      return { error };
    }
  }

  const runScript = params.sandbox ? createRunScriptTool(params.sandbox) : undefined;
  const writeScratch = params.sandbox ? createWriteScratchTool(params.sandbox) : undefined;

  return { getProjectContext, generateVideo, ...(generateVoice ? { generateVoice } : {}), ...(runScript ? { runScript } : {}), ...(writeScratch ? { writeScratch } : {}) };
}

/** T-918 `run_script`: never throws; refusals/timeouts come back as `{ error }`, exit != 0 as `{ ok: false, exitCode }`. */
export function createRunScriptTool(sandbox: ScriptSandbox): SdkMcpToolDefinition<typeof RunScriptInputShape> {
  return tool(
    TOOL_RUN_SCRIPT,
    [
      'Run ONE Python script that ships with a skill (no shell, no network use intended).',
      `script = "<skill>/scripts/<name>.py" (skills live in ${sandbox.skillsRoot}).`,
      'args = argv array, passed to the script as-is: do NOT quote or escape. An arg containing "/" is a file path and',
      `must be inside the scratch dir (${sandbox.scratchDir}) or the skills dir; use absolute paths. A bare file name`,
      '(no "/") means a file in the scratch dir, e.g. ["--file","script_v1.md"]. Values of --out/--output/-o/--file must be in scratch.',
      'Limits: 20s per call, output cut at 32KB, 40 calls per run. Returns { ok, exitCode, stdout, stderr, truncated } or { error }.',
      'Create the input files first with write_scratch.',
    ].join(' '),
    RunScriptInputShape,
    async (input) => {
      try {
        return textResult(await sandbox.runScript(input));
      } catch {
        return textResult({ error: { code: 'INTERNAL', message: DEFAULT_ERROR_MESSAGES.INTERNAL } });
      }
    },
  );
}

/** T-918 `write_scratch`: the only way the agent writes a file. */
export function createWriteScratchTool(sandbox: ScriptSandbox): SdkMcpToolDefinition<typeof WriteScratchInputShape> {
  return tool(
    TOOL_WRITE_SCRATCH,
    [
      'Write a UTF-8 text file into the run scratch directory so run_script can read it.',
      'path = a relative file name such as "script_v1.md" (max 3 segments of [A-Za-z0-9._-]; extension .md .txt .json .csv).',
      'Overwrites an existing file. Limits: 100000 chars per file, 40 files per run.',
      'Returns { ok, path, bytes } (absolute path) or { error }.',
    ].join(' '),
    WriteScratchInputShape,
    async (input) => {
      try {
        return textResult(sandbox.writeScratch(input));
      } catch {
        return textResult({ error: { code: 'INTERNAL', message: DEFAULT_ERROR_MESSAGES.INTERNAL } });
      }
    },
  );
}

/** Build the in-process `app` MCP server for one run (contracts/09 `mcpServers.app`). */
export function createAppMcpServer(params: CreateAppMcpServerParams): AppMcpServer {
  const { getProjectContext, generateVideo, generateVoice, runScript, writeScratch } = createAppTools(params);
  return createSdkMcpServer({
    name: MCP_SERVER_NAME,
    version: '1.0.0',
    // MCP tools must load up front; otherwise the model has to ToolSearch first (SDK_NOTES).
    alwaysLoad: true,
    timeout: SERVER_TOOL_TIMEOUT_MS,
    tools: [getProjectContext, generateVideo, ...(generateVoice ? [generateVoice] : []), ...(runScript ? [runScript] : []), ...(writeScratch ? [writeScratch] : [])],
  });
}

/** Wiring the SDK wrapper expects: the `app` server plus its allowed tool names. */
export function createAppMcp(params: CreateAppMcpServerParams): AgentMcp {
  return {
    mcpServers: { [MCP_SERVER_NAME]: createAppMcpServer(params) },
    allowedTools: [
      ...APP_ALLOWED_TOOLS,
      ...(params.voice === true ? VOICE_ALLOWED_TOOLS : []),
      ...(params.sandbox ? SCRIPT_ALLOWED_TOOLS : []),
    ],
    // T-920: the session ends as soon as `generate_video` has accepted the job (set by the tool only).
    // T-927: with a voice-over the session ends only once BOTH tools are done, in either order:
    // video accepted AND voice settled (T-928: `generate_voice` accepted, or a final error -> the run goes on
    // without voice). The agent never waits for the audio itself.
    stopAfter:
      params.voice === true
        ? {
            tool: [GENERATE_VIDEO_TOOL, GENERATE_VOICE_TOOL],
            isAccepted: () => params.jobCtx.generation.mediaJobId !== null && params.jobCtx.voice !== undefined,
          }
        : { tool: GENERATE_VIDEO_TOOL, isAccepted: () => params.jobCtx.generation.mediaJobId !== null },
  };
}
