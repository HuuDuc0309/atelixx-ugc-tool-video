// Internal API service (contracts/06-internal-api.md): the agent's view of a project and
// the run lifecycle it drives. Routes stay thin; this module owns the Mongo writes and
// event emits so the whole sequence is testable with stub repositories.
//
// Closing a run is idempotent by construction: the queued|running → completed|failed transition
// is a single conditional `findOneAndUpdate` (repos.runs.finish). Only the call that wins it
// writes the assistant message and emits `run.completed`/`run.error` + `run.locked`; a
// repeat call (agent retry, watchdog already settled it) returns without writing or
// emitting anything again.
//
// T-920: the closing logic lives in `createRunFinalizer`, shared by three callers:
//   * `finishRun`   — agent-service reports a failure (no media job was accepted);
//   * the media.video worker — closes the run when the generation reaches its FINAL state;
//   * (the watchdog keeps its own TIMEOUT path, same conditional transition).
// When the agent did accept a media job it calls `handoffRun` instead: the run stays `running`
// and only `agentFinishedAt` is stamped; the worker closes it.
import {
  AppError,
  DEFAULT_ERROR_MESSAGES,
  FinishRunReqSchema,
  HandoffRunReqSchema,
  InternalEventReqSchema,
  ProjectContextDtoSchema,
  SCRIPT_MEMORY_DEFAULT_TTL_DAYS,
  StartRunReqSchema,
  debugEventsChannel,
  effectiveMaxRefImages,
  effectivePromptMaxChars,
  fixedReferenceId,
  fixedReferenceMime,
  resolveVoiceTempo,
  statusPayload,
  type ErrorInfo,
  type FinishRunReq,
  type ListDebugEventsRes,
  type ProjectContextDto,
  type RunEvent,
  type ScriptMeta,
} from '@ugc/core';
import { toDebugEvent, type Repositories } from '@ugc/db';
import type { VideoModelListItem } from '@ugc/providers';
import type { EmitInput } from '@ugc/shared';
import type { Workspace } from '../workspace/index.js';

/** Input of the shared run-closing function (T-920). */
export type FinalizeRunInput = {
  runId: string;
  status: 'completed' | 'failed';
  error?: ErrorInfo | null;
  /** Saved as the assistant message when non-blank. */
  assistantMessage?: string;
};

/** `closed: true` = this call won the transition and wrote/emitted; `false` = already closed (no-op). */
export type FinalizeRunResult = { closed: boolean };

/** Closes a run exactly once (see file header). Throws `NOT_FOUND` for an unknown run. */
export type RunFinalizer = (input: FinalizeRunInput) => Promise<FinalizeRunResult>;

export type RunFinalizerDeps = {
  repos: Pick<Repositories, 'projects' | 'runs' | 'messages'>;
  /** `@ugc/shared` emitEvent bound to the app's Mongo + Redis. */
  emit: (input: EmitInput) => Promise<RunEvent>;
  logger: { warn(fields: Record<string, unknown>, message: string): void };
};

/**
 * The single place that closes a run: conditional run transition → assistant message → project
 * status (`expectedStatus: 'running'`, never resurrects a project the watchdog settled) →
 * `run.completed` | `run.error` → `run.locked`. Only the caller that wins the transition does the
 * rest, so any race between agent finish, media worker and watchdog closes the run once.
 */
export function createRunFinalizer(deps: RunFinalizerDeps): RunFinalizer {
  const { repos, emit, logger } = deps;

  /** Events are notifications: a Redis hiccup must not fail a transition that already persisted. */
  async function safeEmit(input: EmitInput): Promise<void> {
    try {
      await emit(input);
    } catch (err) {
      logger.warn(
        { projectId: input.projectId, runId: input.runId, type: input.type, err },
        'internal event emit failed',
      );
    }
  }

  return async function finalizeRun(input) {
    const { runId, status } = input;
    // Exactly one caller wins this conditional update; everybody else gets `null`.
    const run = await repos.runs.finish(runId, { status, error: input.error ?? null });
    if (!run) {
      // Already finished (agent retry / watchdog / media worker): idempotent no-op.
      if (!(await repos.runs.get(runId))) throw new AppError('NOT_FOUND');
      return { closed: false };
    }

    if (input.assistantMessage !== undefined && input.assistantMessage.trim() !== '') {
      await repos.messages.insert({
        projectId: run.projectId,
        role: 'assistant',
        text: input.assistantMessage,
        runId,
      });
    }

    // Never resurrect a project the watchdog already settled.
    await repos.projects.setStatus(run.projectId, status, { expectedStatus: 'running' });

    if (status === 'completed') {
      await safeEmit({ projectId: run.projectId, runId, type: 'run.completed', payload: { runId } });
    } else {
      const error = input.error ?? { code: 'INTERNAL', message: DEFAULT_ERROR_MESSAGES.INTERNAL };
      await safeEmit({
        projectId: run.projectId,
        runId,
        type: 'run.error',
        payload: { runId, code: error.code, message: error.message },
      });
    }
    await safeEmit({ projectId: run.projectId, runId, type: 'run.locked', payload: {} });
    return { closed: true };
  };
}

/**
 * T-934: per-customer short-term script memory. `size` 0 / absent = off. Reads and writes are best-effort:
 * a memory failure never fails a context request or a hand-off.
 */
export type ScriptMemoryConfig = {
  /** How many of the customer's latest videos (per template) are handed back to the composer. */
  size?: number;
  /** A video older than this many days is forgotten (read-time window). */
  ttlDays?: number;
};

export type RunsServiceDeps = {
  repos: Pick<Repositories, 'projects' | 'runs' | 'messages' | 'debugEvents'> &
    Partial<Pick<Repositories, 'generations' | 'scriptUsages'>>;
  scriptMemory?: ScriptMemoryConfig;
  workspace: Workspace;
  /**
   * `@ugc/providers.listVideoModels`: lets the context tell the agent the prompt/image limits of the
   * template's model (T-917). Without it `videoLimits` is null.
   */
  listVideoModels?: () => VideoModelListItem[];
  /** `@ugc/shared` emitEvent bound to the app's Mongo + Redis. */
  emit: (input: EmitInput) => Promise<RunEvent>;
  /** Raw Redis publish (T-911: `debug:<runId>` timeline channel, admin only). */
  publish: (channel: string, payload: unknown) => Promise<unknown>;
  logger: { warn(fields: Record<string, unknown>, message: string): void };
  /**
   * T-927: the agent session ended after a media job was accepted (hand-off stamped). The voice + video
   * join uses it to stop waiting for a `generate_voice` that will never come. Must not throw.
   */
  onAgentHandoff?: (runId: string) => Promise<void>;
};

export type RunsService = {
  getProjectContext(projectId: string): Promise<ProjectContextDto>;
  /** queued → running (+ agentModel); emits `status agent/running`. 409 RUN_NOT_ACTIVE otherwise. */
  startRun(runId: string, body: unknown): Promise<void>;
  /**
   * Terminal transition + assistant message + project status + `run.completed|run.error` + `run.locked`
   * (via the shared {@link RunFinalizer}). Agent-service uses it only when NO media job was accepted.
   */
  finishRun(runId: string, body: unknown): Promise<void>;
  /**
   * T-920: the agent session ended after a media job was accepted. Does NOT close the run or touch the
   * project: it stamps `agentFinishedAt` (idempotent; no-op if the media worker already closed the
   * run). 404 for an unknown run.
   */
  handoffRun(runId: string, body: unknown): Promise<void>;
  /** Persist + publish one agent event (`status` / `assistant.message` / debug-run `debug`). */
  emitInternalEvent(body: unknown): Promise<void>;
  /** Admin debug timeline of a run (T-911). */
  listDebugEvents(runId: string): Promise<ListDebugEventsRes>;
  /** Admin debug timeline of a project's (latest) run (T-911). */
  listProjectDebugEvents(projectId: string): Promise<ListDebugEventsRes>;
};

export function createRunsService(deps: RunsServiceDeps): RunsService {
  const { repos, workspace, emit, logger } = deps;

  /** Events are notifications: a Redis hiccup must not fail a transition that already persisted. */
  async function safeEmit(input: EmitInput): Promise<void> {
    try {
      await emit(input);
    } catch (err) {
      logger.warn(
        { projectId: input.projectId, runId: input.runId, type: input.type, err },
        'internal event emit failed',
      );
    }
  }

  const memorySize = Math.max(0, Math.trunc(deps.scriptMemory?.size ?? 0));
  const memoryTtlMs = (deps.scriptMemory?.ttlDays ?? SCRIPT_MEMORY_DEFAULT_TTL_DAYS) * 86_400_000;

  /** What this customer's latest videos of this template used (newest first); `[]` whenever memory does not apply. */
  async function loadRecentScripts(project: {
    userId?: string | null | undefined;
    templateSlug: string;
    debug: boolean;
    stub: boolean;
  }): Promise<ScriptMeta[]> {
    if (memorySize === 0 || !repos.scriptUsages || !project.userId || project.debug || project.stub) return [];
    try {
      const rows = await repos.scriptUsages.recent(project.userId, project.templateSlug, {
        limit: memorySize,
        since: new Date(Date.now() - memoryTtlMs),
      });
      return rows.map((row) => row.meta);
    } catch (err) {
      logger.warn({ err, templateSlug: project.templateSlug }, 'script memory read failed (continuing without it)');
      return [];
    }
  }

  /**
   * Remember what the session's last `compose.py` used. Only for a real, accepted, non-stub video of a signed-in
   * customer: the owner comes from run → project (never from the request), the generation must belong to this
   * run. Best-effort and idempotent per run; never throws.
   */
  async function recordScriptMeta(runId: string, meta: ScriptMeta, generationId: string | undefined): Promise<void> {
    if (memorySize === 0 || !repos.scriptUsages || !repos.generations) return;
    try {
      const run = await repos.runs.get(runId);
      if (!run) return;
      const project = await repos.projects.get(run.projectId);
      if (!project?.userId || project.debug || project.stub) return;
      const generation = await repos.generations.getByRunId(runId);
      if (!generation || generation.stub || generation.projectId !== project._id) return;
      if (generationId !== undefined && generationId !== generation._id) return;
      await repos.scriptUsages.record({
        userId: project.userId,
        templateSlug: project.templateSlug,
        runId,
        generationId: generation._id,
        meta,
      });
    } catch (err) {
      logger.warn({ err, runId }, 'script memory write failed (ignored)');
    }
  }

  async function getProjectContext(projectId: string): Promise<ProjectContextDto> {
    const project = await repos.projects.getOrThrow(projectId);
    const template = await workspace.getTemplate(project.templateSlug);
    const [instructions, rules, agentConfig, activeRun] = await Promise.all([
      workspace.readInstructions(template),
      workspace.readRules(template.rules),
      workspace.readAgentConfig(),
      project.activeRunId ? repos.runs.get(project.activeRunId) : Promise.resolve(null),
    ]);
    // template.agent.model → config/agent.json defaultModel (contract 01). The env AGENT_MODEL
    // fallback lives in agent-service's env, not api's (see Ghi chú in T-014).
    const agentModel = await workspace.resolveAgentModel(template, agentConfig);
    const slotLabels = new Map(template.inputSchema.imageSlots.map((slot) => [slot.key, slot.label]));
    const recentScripts = await loadRecentScripts(project);
    const modelInfo = deps
      .listVideoModels?.()
      .find((m) => m.provider === template.video.provider && m.model === template.video.model);

    return ProjectContextDtoSchema.parse({
      project: {
        id: project._id,
        status: project.status,
        inputValues: project.inputValues,
        note: project.note,
        templateVersion: project.templateVersion,
        debug: project.debug,
        stub: project.stub,
      },
      run: activeRun ? { id: activeRun._id, status: activeRun.status } : null,
      // T-936: slot example images are for the customer's eyes only — the agent never gets them.
      template: {
        ...template,
        inputSchema: {
          ...template.inputSchema,
          imageSlots: template.inputSchema.imageSlots.map(({ example: _example, ...slot }) => slot),
        },
      },
      instructions,
      rules,
      referenceImages: project.referenceImages.map((image) => ({
        id: image.id,
        slot: image.slot,
        // Template edited after submit: fall back to the raw slot key, never drop the image.
        slotLabel: slotLabels.get(image.slot) ?? image.slot,
        mime: image.mime,
      })),
      // T-917: template images the agent can always use; `id` goes into generate_video.referenceImageIds.
      fixedReferences: template.fixedReferences.map((ref) => ({
        id: fixedReferenceId(ref.key),
        key: ref.key,
        label: ref.label,
        role: ref.role,
        mime: fixedReferenceMime(ref.file) ?? 'image/jpeg',
      })),
      videoLimits: modelInfo
        ? {
            maxPromptChars: effectivePromptMaxChars(modelInfo),
            maxRefImages: effectiveMaxRefImages(modelInfo),
          }
        : null,
      recentScripts,
      // T-939: resolved here so agent-service never has to know the default.
      ...(template.voice ? { voiceTempo: resolveVoiceTempo(template.voice) } : {}),
      ...(template.shotConfig ? { shotConfig: template.shotConfig } : {}),
      agentModel,
      agentConfig,
    });
  }

  async function startRun(runId: string, body: unknown): Promise<void> {
    const { agentModel } = StartRunReqSchema.parse(body ?? {});
    // Atomic queued → running; throws 409 RUN_NOT_ACTIVE (or 404) when it was not ours.
    const run = await repos.runs.start(runId, agentModel);
    await safeEmit({
      projectId: run.projectId,
      runId,
      type: 'status',
      payload: statusPayload('agent', 'running'),
    });
  }

  const finalizeRun = createRunFinalizer({ repos, emit, logger });

  async function finishRun(runId: string, body: unknown): Promise<void> {
    const req: FinishRunReq = FinishRunReqSchema.parse(body ?? {});
    await finalizeRun({
      runId,
      status: req.status,
      error: req.error ?? null,
      ...(req.assistantMessage !== undefined ? { assistantMessage: req.assistantMessage } : {}),
    });
  }

  async function handoffRun(runId: string, body: unknown): Promise<void> {
    // `generationId` is informational for the run (the media worker finds its run through the generation);
    // with `scriptMeta` (T-934) it must match the run's own generation before anything is remembered.
    const req = HandoffRunReqSchema.parse(body ?? {});
    if (req.scriptMeta) await recordScriptMeta(runId, req.scriptMeta, req.generationId);
    const stamped = await repos.runs.markAgentFinished(runId);
    if (stamped) {
      await deps.onAgentHandoff?.(runId);
      return;
    }
    // Not stamped: the run is closed already (the worker won the race), already handed off, or unknown.
    if (!(await repos.runs.get(runId))) throw new AppError('NOT_FOUND');
  }

  async function emitInternalEvent(body: unknown): Promise<void> {
    // Discriminated union: only `status`, `assistant.message` and (debug runs) `debug` parse.
    const event = InternalEventReqSchema.parse(body ?? {});
    const run = await repos.runs.get(event.runId);
    // An agent may only report on its own run — never write events into another project.
    if (!run || run.projectId !== event.projectId) throw new AppError('NOT_FOUND');

    if (event.type === 'debug') {
      // T-911: only a debug project may write the debug timeline; it never touches run_events.
      const project = await repos.projects.get(event.projectId);
      if (!project?.debug) throw new AppError('NOT_FOUND');
      const doc = await repos.debugEvents.insert({
        projectId: event.projectId,
        runId: event.runId,
        ...event.payload,
      });
      // Admin-only channel; a subscriber hiccup must not fail the agent step.
      try {
        await deps.publish(debugEventsChannel(event.runId), toDebugEvent(doc));
      } catch (err) {
        logger.warn({ runId: event.runId, err }, 'debug event publish failed');
      }
      return;
    }

    // Direct emit (not safeEmit): the agent must know its event was not stored.
    if (event.type === 'status') {
      await emit({ projectId: event.projectId, runId: event.runId, type: 'status', payload: event.payload });
    } else {
      await emit({
        projectId: event.projectId,
        runId: event.runId,
        type: 'assistant.message',
        payload: event.payload,
      });
    }
  }

  async function listDebugEvents(runId: string): Promise<ListDebugEventsRes> {
    const run = await repos.runs.get(runId);
    if (!run) throw new AppError('NOT_FOUND');
    const project = await repos.projects.get(run.projectId);
    if (!project?.debug) throw new AppError('NOT_FOUND');
    const docs = await repos.debugEvents.listByRun(runId);
    return { events: docs.map(toDebugEvent) };
  }

  async function listProjectDebugEvents(projectId: string): Promise<ListDebugEventsRes> {
    const project = await repos.projects.get(projectId);
    if (!project?.debug) throw new AppError('NOT_FOUND');
    const run = project.activeRunId
      ? await repos.runs.get(project.activeRunId)
      : await repos.runs.latestForProject(projectId);
    if (!run) return { events: [] };
    const docs = await repos.debugEvents.listByRun(run._id);
    return { events: docs.map(toDebugEvent) };
  }

  return {
    getProjectContext,
    startRun,
    finishRun,
    handoffRun,
    emitInternalEvent,
    listDebugEvents,
    listProjectDebugEvents,
  };
}
