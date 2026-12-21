// Internal API service (contracts/06-internal-api.md): the agent's view of a project and
// the run lifecycle it drives. Routes stay thin; this module owns the Mongo writes and
// event emits so the whole sequence is testable with stub repositories.
//
// Finish is idempotent by construction: the queued|running → completed|failed transition is
// a single conditional `findOneAndUpdate` (repos.runs.finish). Only the call that wins it
// writes the assistant message and emits `run.completed`/`run.error` + `run.locked`; a
// repeat call (agent retry, watchdog already settled it) returns 200 without writing or
// emitting anything again.
import {
  AppError,
  DEFAULT_ERROR_MESSAGES,
  FinishRunReqSchema,
  InternalEventReqSchema,
  ProjectContextDtoSchema,
  StartRunReqSchema,
  debugEventsChannel,
  effectiveMaxRefImages,
  effectivePromptMaxChars,
  fixedReferenceId,
  fixedReferenceMime,
  statusPayload,
  type FinishRunReq,
  type ListDebugEventsRes,
  type ProjectContextDto,
  type RunEvent,
} from '@ugc/core';
import { toDebugEvent, type Repositories } from '@ugc/db';
import type { VideoModelListItem } from '@ugc/providers';
import type { EmitInput } from '@ugc/shared';
import type { Workspace } from '../workspace/index.js';

export type RunsServiceDeps = {
  repos: Pick<Repositories, 'projects' | 'runs' | 'messages' | 'debugEvents'>;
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
};

export type RunsService = {
  getProjectContext(projectId: string): Promise<ProjectContextDto>;
  /** queued → running (+ agentModel); emits `status agent/running`. 409 RUN_NOT_ACTIVE otherwise. */
  startRun(runId: string, body: unknown): Promise<void>;
  /** Terminal transition + assistant message + project status + `run.completed|run.error` + `run.locked`. */
  finishRun(runId: string, body: unknown): Promise<void>;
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
      template,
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

  async function finishRun(runId: string, body: unknown): Promise<void> {
    const req: FinishRunReq = FinishRunReqSchema.parse(body ?? {});

    // Exactly one caller wins this conditional update; everybody else gets `null`.
    const run = await repos.runs.finish(runId, { status: req.status, error: req.error ?? null });
    if (!run) {
      // Already finished (agent retry / watchdog): idempotent no-op — no writes, no events.
      if (!(await repos.runs.get(runId))) throw new AppError('NOT_FOUND');
      return;
    }

    if (req.assistantMessage !== undefined && req.assistantMessage.trim() !== '') {
      await repos.messages.insert({
        projectId: run.projectId,
        role: 'assistant',
        text: req.assistantMessage,
        runId,
      });
    }

    // Never resurrect a project the watchdog already settled.
    await repos.projects.setStatus(run.projectId, req.status, { expectedStatus: 'running' });

    if (req.status === 'completed') {
      await safeEmit({ projectId: run.projectId, runId, type: 'run.completed', payload: { runId } });
    } else {
      const error = req.error ?? { code: 'INTERNAL', message: DEFAULT_ERROR_MESSAGES.INTERNAL };
      await safeEmit({
        projectId: run.projectId,
        runId,
        type: 'run.error',
        payload: { runId, code: error.code, message: error.message },
      });
    }
    await safeEmit({ projectId: run.projectId, runId, type: 'run.locked', payload: {} });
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

  return { getProjectContext, startRun, finishRun, emitInternalEvent, listDebugEvents, listProjectDebugEvents };
}
