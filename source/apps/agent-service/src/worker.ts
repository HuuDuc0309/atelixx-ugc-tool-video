// BullMQ worker for `agent.run` (contracts/07-queue-jobs.md) + the one-run lifecycle
// (contracts/09-agent-mcp-tools.md). The run is ALWAYS settled in `finally` so a project never gets
// stuck `running`:
//   * a media job was accepted (T-920) → `handoffRun`: the session is over, the api's media.video
//     worker finishes the run (project, message, events) when the video is final;
//   * no job was accepted → `finishRun(failed)` as before.
import {
  AgentRunJobSchema,
  DEFAULT_ERROR_MESSAGES,
  DEBUG_FIELD_MAX_CHARS,
  QUEUE_AGENT_RUN,
  debugJson,
  isAppError,
  statusPayload,
  type AgentRunJob,
  type ErrorInfo,
  type FinishRunReq,
  type GenerationStatus,
  type HandoffRunReq,
  type ProjectContextDto,
  type ScriptMeta,
  type StatusPayload,
} from '@ugc/core';
import type { Logger } from '@ugc/shared/agent';
import { Worker, type ConnectionOptions } from 'bullmq';
import { defaultScriptsConfig, type SdkRuntimeConfig } from './config.js';
import { createDebugEmitter, createDebugObserver, type DebugEmitter } from './debug-events.js';
import type { InternalClient } from './internal-client.js';
import { createAppMcp } from './mcp-tools.js';
import { buildSystemPrompt } from './prompts.js';
import { createScriptSandbox, type ScriptSandbox } from './script-sandbox.js';
import {
  runAgent as defaultRunAgent,
  type AgentDebugObserver,
  type AgentMcp,
  type RunAgent,
} from './sdk.js';
import {
  RECENT_SCRATCH_FILE,
  SHOT_CONFIG_SCRATCH_FILE,
  VOICE_SCRATCH_FILE,
  recentScriptsFile,
  voiceScratchFile,
} from './script-meta.js';
import { buildUserPrompt } from './user-prompt.js';

/**
 * Per-run handle shared with the MCP tools. The `generate_video` tool (T-021) records the
 * media job the api accepted here; the worker reads it to decide handoff vs failed (T-920).
 */
export type JobContext = {
  projectId: string;
  runId: string;
  generation: {
    /** generationId returned by POST /internal/media/jobs once the api accepted the job, else null. */
    mediaJobId: string | null;
    status: GenerationStatus | null;
    error?: ErrorInfo;
  };
  /**
   * T-927: set by `generate_voice` once the voice is SETTLED (T-928: accepted by the api, or a final error). Absent =
   * not requested yet, or only a fixable INVALID_PARAMS so far.
   */
  voice?: { status: 'succeeded' | 'failed'; audioId?: string; error?: ErrorInfo };
};

export type AgentRunDeps = {
  client: InternalClient;
  config: SdkRuntimeConfig;
  logger: Logger;
  /** Default: the real SDK wrapper. Tests inject a mock. */
  runAgent?: RunAgent;
  /** Override the `app` MCP server (tests). Default: the real server (contracts/09). */
  createMcp?: (jobCtx: JobContext, debug?: DebugEmitter, sandbox?: ScriptSandbox) => AgentMcp;
  /** Override the per-run script sandbox (tests). Default: a real scratch dir + python runner (T-918). */
  createSandbox?: (runId: string, log: Logger) => ScriptSandbox | undefined;
  /** Override the system prompt (tests). Default: SYSTEM_PROMPT + extraSystemPrompt (contract 09). */
  buildSystemPrompt?: (ctx: ProjectContextDto) => string;
  /** Graceful-shutdown signal forwarded to the SDK query. */
  signal?: AbortSignal;
};

/** Map any thrown error to a customer-safe ErrorInfo (Vietnamese message). */
function toErrorInfo(err: unknown): ErrorInfo {
  if (isAppError(err)) return { code: err.code, message: err.message };
  const name = (err as { name?: string } | null)?.name;
  if (name === 'AbortError' || name === 'TimeoutError') {
    return { code: 'TIMEOUT', message: DEFAULT_ERROR_MESSAGES.TIMEOUT };
  }
  return { code: 'INTERNAL', message: DEFAULT_ERROR_MESSAGES.INTERNAL };
}

/** debugJson with the contract cap; `undefined`/failure → null (debug must never throw). */
function debugJsonSafe(value: unknown): string | null {
  try {
    return debugJson(value, DEBUG_FIELD_MAX_CHARS);
  } catch {
    return null;
  }
}

/** Emit a status event without letting an event-write failure abort the run. */
async function safeEmit(
  deps: AgentRunDeps,
  projectId: string,
  runId: string,
  payload: StatusPayload,
  log: Logger,
): Promise<void> {
  try {
    await deps.client.emitEvent({ projectId, runId, type: 'status', payload });
  } catch (err) {
    log.warn({ err, step: payload.step }, 'emit status event failed (continuing)');
  }
}

/**
 * Run one `agent.run` job end-to-end.
 * Lifecycle: context → start (api emits status agent/running) → emit status prompt/running →
 * runAgent (stops right after `generate_video` accepts the job) → handoff (job accepted) or
 * finish failed (no job) — ALWAYS, in finally.
 */
export async function processAgentRun(job: AgentRunJob, deps: AgentRunDeps): Promise<void> {
  const { runId, projectId } = AgentRunJobSchema.parse(job);
  const log = deps.logger.child({ projectId, runId });

  const ctx = await deps.client.getContext(projectId);

  // Claim the run. A non-queued run (409 RUN_NOT_ACTIVE) is not ours — do not finish it.
  try {
    await deps.client.startRun(runId, ctx.agentModel);
  } catch (err) {
    if (isAppError(err) && err.code === 'RUN_NOT_ACTIVE') {
      log.warn('run not active, skipping job');
      return;
    }
    throw err;
  }

  const jobCtx: JobContext = {
    projectId,
    runId,
    generation: { mediaJobId: null, status: null },
  };
  let assistantMessage = '';
  let stoppedAfterTool = false;
  let runError: ErrorInfo | null = null;
  let finishBody: FinishRunReq = {
    status: 'failed',
    error: { code: 'INTERNAL', message: DEFAULT_ERROR_MESSAGES.INTERNAL },
  };

  // T-911: admin debug run → emit the timeline. A normal run gets a no-op emitter.
  const debugRun = ctx.project.debug === true;
  const debugEmitter = createDebugEmitter(
    deps.client,
    { projectId, runId, debug: debugRun },
    log,
  );
  // T-913: the SDK stream observer lives in debug-events.ts (richer kinds, ordered emits).
  const debugObserver: AgentDebugObserver | undefined = debugRun
    ? createDebugObserver(debugEmitter)
    : undefined;

  // T-918: per-run scratch dir + script runner. Failing to create it only disables the two script
  // tools; the run itself (read skills, write prompt, generate_video) still works.
  let sandbox: ScriptSandbox | undefined;
  try {
    sandbox = deps.createSandbox
      ? deps.createSandbox(runId, log)
      : createScriptSandbox({
          runId,
          workSpaceDir: deps.config.workSpaceDir,
          config: deps.config.scripts ?? defaultScriptsConfig(),
          logger: log,
        });
  } catch (err) {
    log.warn({ err }, 'script sandbox unavailable, running without run_script/write_scratch');
  }

  // T-934: hand the customer's recent scripts (ids only) to the composer through `recent.json` in scratch; the
  // prompt never carries them. Best-effort: without the file the composer simply does not avoid anything.
  let recentUsed = 0;
  const recentJson = recentScriptsFile(ctx.recentScripts);
  if (sandbox && recentJson) {
    const written = sandbox.writeScratch({ path: RECENT_SCRATCH_FILE, content: recentJson });
    if ('error' in written) log.warn({ reason: written.error.message }, 'recent scripts file not written (continuing)');
    else recentUsed = ctx.recentScripts.length;
  }

  // T-939: the voice speed of this template, for the syllable budget of the script tools. Only what the api
  // resolved: an api without the field also mixes at natural speed, so no file keeps both sides in step.
  if (sandbox && ctx.voiceTempo !== undefined) {
    const written = sandbox.writeScratch({ path: VOICE_SCRATCH_FILE, content: voiceScratchFile(ctx.voiceTempo) });
    if ('error' in written) log.warn({ reason: written.error.message }, 'voice tempo file not written (continuing)');
  }

  // T-951: the template's shot budget for the script tools.
  if (sandbox && ctx.shotConfig) {
    const written = sandbox.writeScratch({ path: SHOT_CONFIG_SCRATCH_FILE, content: JSON.stringify(ctx.shotConfig) });
    if ('error' in written) log.warn({ reason: written.error.message }, 'shot config file not written (continuing)');
  }

  try {
    // Contract 09 §8: the wrapper (not the model) emits prompt/running before the query.
    await safeEmit(deps, projectId, runId, statusPayload('prompt', 'running'), log);
    if (debugRun) {
      await debugEmitter.emit({ kind: 'step', name: 'run_started', input: null, output: debugJsonSafe({ agentModel: ctx.agentModel, stub: ctx.project.stub }) });
    }

    const mcp = deps.createMcp
      ? deps.createMcp(jobCtx, debugEmitter, sandbox)
      : createAppMcp({
          client: deps.client,
          jobCtx,
          logger: log,
          debug: debugEmitter,
          stub: debugRun && ctx.project.stub === true,
          voice: ctx.template.voice !== undefined,
          ...(sandbox ? { sandbox } : {}),
        });
    const systemPrompt = (deps.buildSystemPrompt ?? buildSystemPrompt)(ctx);
    const run = deps.runAgent ?? defaultRunAgent;

    const result = await run({
      ctx,
      config: deps.config,
      logger: log,
      prompt: buildUserPrompt(ctx),
      systemPrompt,
      mcp,
      skills: ctx.template.skills,
      ...(sandbox ? { guard: { scratchDir: sandbox.scratchDir } } : {}),
      ...(debugObserver ? { debug: debugObserver } : {}),
      ...(deps.signal ? { signal: deps.signal } : {}),
    });
    assistantMessage = result.assistantMessage;
    stoppedAfterTool = result.stoppedAfterTool === true;

    // No job accepted: the run failed. (A job accepted → settled in `finally` as a handoff.)
    finishBody = {
      status: 'failed',
      error: jobCtx.generation.error ?? { code: 'INTERNAL', message: 'Chưa tạo được video, vui lòng thử lại.' },
      ...(assistantMessage ? { assistantMessage } : {}),
    };
  } catch (err) {
    log.error({ err }, 'agent run failed');
    runError = toErrorInfo(err);
    finishBody = {
      status: 'failed',
      error: runError,
      ...(assistantMessage ? { assistantMessage } : {}),
    };
    await debugEmitter.emit({
      kind: 'error',
      name: 'run',
      input: null,
      output: debugJsonSafe({ error: runError }),
    });
  } finally {
    // T-934: ids of the last compose.py run, read before the scratch dir (and its record) goes away.
    let scriptMeta: ScriptMeta | null = null;
    try {
      scriptMeta = sandbox?.scriptMeta() ?? null;
    } catch (err) {
      log.warn({ err }, 'script meta unavailable (ignored)');
    }
    sandbox?.dispose();
    // T-920: a job the api accepted is final-word of the media worker, whatever happened to the
    // session afterwards (even a crash after the tool returned): failing the run here would race the
    // worker and could mark a run `failed` whose video then succeeds.
    const generationId = jobCtx.generation.mediaJobId;
    if (generationId !== null) {
      await debugEmitter.emit({
        kind: 'step',
        name: 'agent_finished',
        input: null,
        output: debugJsonSafe({
          status: 'handoff',
          generationId,
          stoppedAfterTool,
          // an error after the job was accepted does not fail the run (the media worker decides)
          error: runError,
        }),
      });
      // T-934: a debug project is never remembered (the api would ignore it too); the console shows what happened.
      if (debugRun) {
        await debugEmitter.emit({
          kind: 'step',
          name: 'script_memory',
          input: null,
          output: debugJsonSafe({ recentUsed, captured: scriptMeta !== null, stored: false }),
        });
      }
      const handoff: HandoffRunReq = { generationId, ...(scriptMeta && !debugRun ? { scriptMeta } : {}) };
      try {
        await deps.client.handoffRun(runId, handoff);
      } catch (err) {
        // Informational: the media worker closes the run regardless; the watchdog covers the rest.
        log.error({ err, generationId }, 'handoffRun failed');
      }
    } else {
      await debugEmitter.emit({
        kind: 'step',
        name: 'run_finished',
        input: null,
        output: debugJsonSafe({
          status: finishBody.status,
          error: finishBody.error ?? null,
          generation: jobCtx.generation,
        }),
      });
      try {
        await deps.client.finishRun(runId, finishBody);
      } catch (err) {
        // Run stays `running`; the api watchdog (contract 07) will reconcile it.
        log.error({ err }, 'finishRun failed');
        throw err;
      }
    }
  }
}

export type CreateAgentRunWorkerOptions = AgentRunDeps & {
  connection: ConnectionOptions;
  concurrency: number;
};

/** Build the BullMQ worker for `agent.run` (jobId = runId, attempts = 1). */
export function createAgentRunWorker(options: CreateAgentRunWorkerOptions): Worker<AgentRunJob, void> {
  const { connection, concurrency, ...deps } = options;
  const worker = new Worker<AgentRunJob, void>(
    QUEUE_AGENT_RUN,
    (job) => processAgentRun(job.data, deps),
    { connection, concurrency },
  );
  worker.on('error', (err) => deps.logger.error({ err }, 'agent worker error'));
  return worker;
}
