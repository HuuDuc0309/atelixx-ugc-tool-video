// BullMQ worker for `agent.run` (contracts/07-queue-jobs.md) + the one-run lifecycle
// (contracts/09-agent-mcp-tools.md). finishRun is ALWAYS called in `finally` so a project
// never gets stuck `running`.
import {
  AgentRunJobSchema,
  DEFAULT_ERROR_MESSAGES,
  GenerationStatusSchema,
  MEDIA_JOB_TIMEOUT_MS,
  MEDIA_POLL_INTERVAL_MS,
  QUEUE_AGENT_RUN,
  isAppError,
  statusPayload,
  type AgentRunJob,
  type ErrorInfo,
  type FinishRunReq,
  type GenerationStatus,
  type ProjectContextDto,
  type StatusPayload,
} from '@ugc/core';
import type { Logger } from '@ugc/shared/agent';
import { Worker, type ConnectionOptions } from 'bullmq';
import type { SdkRuntimeConfig } from './config.js';
import type { InternalClient } from './internal-client.js';
import { createAppMcp } from './mcp-tools.js';
import { buildSystemPrompt } from './prompts.js';
import { runAgent as defaultRunAgent, type AgentMcp, type RunAgent } from './sdk.js';
import { buildUserPrompt } from './user-prompt.js';

/**
 * Per-run handle shared with the MCP tools. The `generate_video` tool (T-021) records the
 * media job it created here; the worker reads it to decide completed/failed.
 */
export type JobContext = {
  projectId: string;
  runId: string;
  generation: {
    /** generationId returned by POST /internal/media/jobs, or null if never created. */
    mediaJobId: string | null;
    status: GenerationStatus | null;
    error?: ErrorInfo;
  };
};

export type AgentRunDeps = {
  client: InternalClient;
  config: SdkRuntimeConfig;
  logger: Logger;
  /** Default: the real SDK wrapper. Tests inject a mock. */
  runAgent?: RunAgent;
  /** Override the `app` MCP server (tests). Default: the real server (contracts/09). */
  createMcp?: (jobCtx: JobContext) => AgentMcp;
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

/** Authoritative generation status: confirm with api when a media job exists, else use jobCtx. */
async function resolveGeneration(
  deps: AgentRunDeps,
  jobCtx: JobContext,
  log: Logger,
): Promise<{ status: GenerationStatus | null; error?: ErrorInfo }> {
  const { mediaJobId, status, error } = jobCtx.generation;
  if (mediaJobId) {
    try {
      const job = await deps.client.getMediaJob(mediaJobId);
      return {
        status: GenerationStatusSchema.parse(job.status),
        ...(job.error ? { error: { code: job.error.code, message: job.error.message } } : {}),
      };
    } catch (err) {
      log.warn({ err, mediaJobId }, 'getMediaJob failed, falling back to jobCtx generation');
    }
  }
  return { status, ...(error ? { error } : {}) };
}

/**
 * Run one `agent.run` job end-to-end.
 * Lifecycle: context → start (api emits status agent/running) → emit status prompt/running →
 * runAgent → finish (ALWAYS, in finally).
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
  let finishBody: FinishRunReq = {
    status: 'failed',
    error: { code: 'INTERNAL', message: DEFAULT_ERROR_MESSAGES.INTERNAL },
  };

  try {
    // Contract 09 §8: the wrapper (not the model) emits prompt/running before the query.
    await safeEmit(deps, projectId, runId, statusPayload('prompt', 'running'), log);

    const mcp = deps.createMcp
      ? deps.createMcp(jobCtx)
      : createAppMcp({
          client: deps.client,
          jobCtx,
          logger: log,
          pollIntervalMs: MEDIA_POLL_INTERVAL_MS,
          jobTimeoutMs: MEDIA_JOB_TIMEOUT_MS,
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
      ...(deps.signal ? { signal: deps.signal } : {}),
    });
    assistantMessage = result.assistantMessage;

    const generation = await resolveGeneration(deps, jobCtx, log);
    if (generation.status === 'succeeded') {
      finishBody = { status: 'completed', ...(assistantMessage ? { assistantMessage } : {}) };
    } else {
      finishBody = {
        status: 'failed',
        error: generation.error ?? { code: 'INTERNAL', message: 'Chưa tạo được video, vui lòng thử lại.' },
        ...(assistantMessage ? { assistantMessage } : {}),
      };
    }
  } catch (err) {
    log.error({ err }, 'agent run failed');
    finishBody = {
      status: 'failed',
      error: toErrorInfo(err),
      ...(assistantMessage ? { assistantMessage } : {}),
    };
  } finally {
    try {
      await deps.client.finishRun(runId, finishBody);
    } catch (err) {
      // Run stays `running`; the api watchdog (contract 07) will reconcile it.
      log.error({ err }, 'finishRun failed');
      throw err;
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
