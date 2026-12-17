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
  statusPayload,
  type FinishRunReq,
  type ProjectContextDto,
  type RunEvent,
} from '@ugc/core';
import type { Repositories } from '@ugc/db';
import type { EmitInput } from '@ugc/shared';
import type { Workspace } from '../workspace/index.js';

export type RunsServiceDeps = {
  repos: Pick<Repositories, 'projects' | 'runs' | 'messages'>;
  workspace: Workspace;
  /** `@ugc/shared` emitEvent bound to the app's Mongo + Redis. */
  emit: (input: EmitInput) => Promise<RunEvent>;
  logger: { warn(fields: Record<string, unknown>, message: string): void };
};

export type RunsService = {
  getProjectContext(projectId: string): Promise<ProjectContextDto>;
  /** queued → running (+ agentModel); emits `status agent/running`. 409 RUN_NOT_ACTIVE otherwise. */
  startRun(runId: string, body: unknown): Promise<void>;
  /** Terminal transition + assistant message + project status + `run.completed|run.error` + `run.locked`. */
  finishRun(runId: string, body: unknown): Promise<void>;
  /** Persist + publish one agent event (`status` / `assistant.message`). */
  emitInternalEvent(body: unknown): Promise<void>;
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

    return ProjectContextDtoSchema.parse({
      project: {
        id: project._id,
        status: project.status,
        inputValues: project.inputValues,
        note: project.note,
        templateVersion: project.templateVersion,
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
    // Discriminated union: only `status` and `assistant.message` parse (anything else → 400).
    const event = InternalEventReqSchema.parse(body ?? {});
    const run = await repos.runs.get(event.runId);
    // An agent may only report on its own run — never write events into another project.
    if (!run || run.projectId !== event.projectId) throw new AppError('NOT_FOUND');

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

  return { getProjectContext, startRun, finishRun, emitInternalEvent };
}
