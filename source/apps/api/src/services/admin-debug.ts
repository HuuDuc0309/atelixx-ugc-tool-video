// Admin debug E2E (T-911, contracts/05): run the real customer flow (project → submit →
// agent.run → tool → media.video → video) with an optional stub video, plus the admin-only
// debug timeline (history + SSE stream) and the run/generation status for the screen.
//
// Everything reuses the public/internal services (contract 04 submit sequence); the only
// difference is the project is created with `debug: true` (and `stub` on submit). The
// timeline itself is written by agent-service through POST /internal/events (type 'debug');
// this service only reads and streams it.
import {
  AdminApiPaths,
  AppError,
  DebugRunStatusDtoSchema,
  ListDebugEventsResSchema,
  debugEventsChannel,
  type DebugEvent,
  type DebugRunStatusDto,
} from '@ugc/core';
import type { Repositories } from '@ugc/db';
import { subscribe, type RedisClient, type Subscription } from '@ugc/shared';
import type { ProjectsService, SubmissionImageInput } from './projects.js';
import type { RunsService } from './runs.js';

export type AdminDebugDeps = {
  /** The public projects service; `createDebugRun` (T-911) creates + submits the project. */
  projects: ProjectsService;
  /** The internal runs service; `listDebugEvents` is debug-only and throws NOT_FOUND otherwise. */
  runs: RunsService;
  repos: Pick<Repositories, 'projects' | 'runs' | 'generations'>;
  redis: RedisClient;
};

export type AdminDebugService = {
  /** POST /api/admin/debug/runs → create + submit a debug project (T-913: optional uploaded images). */
  createRun(body: unknown, uploads?: SubmissionImageInput[]): Promise<{ projectId: string; runId: string }>;
  /** GET /api/admin/debug/runs/:runId/events → the stored timeline. */
  listEvents(runId: string): Promise<{ events: DebugEvent[] }>;
  /** GET /api/admin/debug/runs/:runId → project/run/generation status for the screen. */
  getStatus(runId: string): Promise<DebugRunStatusDto>;
  /** GET /api/admin/debug/runs/:runId/video → the generated object (MinIO key). */
  getVideo(runId: string): Promise<{ key: string; mime: string; size: number }>;
  /** GET /api/admin/debug/runs/:runId/stream → SSE subscription handle. */
  subscribeEvents(
    runId: string,
    onEvent: (event: DebugEvent) => void,
    onError: (err: Error) => void,
  ): Promise<Subscription>;
};

export function createAdminDebugService(deps: AdminDebugDeps): AdminDebugService {
  const { repos } = deps;

  async function debugRun(runId: string) {
    const run = await repos.runs.get(runId);
    if (!run) throw new AppError('NOT_FOUND');
    const project = await repos.projects.get(run.projectId);
    // A non-debug run has no admin timeline and must not be readable here.
    if (!project?.debug) throw new AppError('NOT_FOUND');
    return { run, project };
  }

  return {
    createRun: (body, uploads) => deps.projects.createDebugRun(body, uploads),

    async listEvents(runId) {
      await debugRun(runId);
      const res = await deps.runs.listDebugEvents(runId);
      return ListDebugEventsResSchema.parse(res) as { events: DebugEvent[] };
    },

    async getStatus(runId) {
      const { run, project } = await debugRun(runId);
      const generation = await repos.generations.getByRunId(runId);
      const ready = generation?.status === 'succeeded' && generation.output !== null;
      return DebugRunStatusDtoSchema.parse({
        projectId: project._id,
        runId: run._id,
        // Admin-only stream route: the public `/api/projects/:id/video` 404s a debug project.
        videoUrl: ready ? AdminApiPaths.debugVideo(run._id) : null,
        projectStatus: project.status,
        runStatus: run.status,
        error: run.error,
        generation: generation
          ? {
              id: generation._id,
              status: generation.status,
              // Older generations predate the field; they are never stub.
              stub: generation.stub === true,
              provider: generation.provider,
              model: generation.model,
              estimatedCost: generation.estimatedCost,
              actualCost: generation.actualCost,
              providerCost: generation.providerCost ?? null,
              videoUrl: ready ? AdminApiPaths.debugVideo(run._id) : null,
              error: generation.error,
            }
          : null,
      });
    },

    /** Stream the generated video of a debug run (admin-only; Range supported by the route). */
    async getVideo(runId) {
      // debugRun() is the authorization check: 404 for an unknown run or a customer project.
      const { run } = await debugRun(runId);
      const generation = await repos.generations.getByRunId(run._id);
      if (!generation || generation.status !== 'succeeded' || !generation.output) {
        throw new AppError('NOT_FOUND', 'Video chưa sẵn sàng.');
      }
      return {
        key: generation.output.key,
        mime: generation.output.mime,
        size: generation.output.sizeBytes,
      };
    },

    async subscribeEvents(runId, onEvent, onError) {
      // The run must exist and be a debug run before opening a stream.
      await debugRun(runId);
      return subscribe(
        deps.redis,
        debugEventsChannel(runId),
        (_channel, message) => {
          try {
            const parsed = JSON.parse(message) as DebugEvent;
            if (parsed && typeof parsed === 'object' && typeof parsed.seq === 'number') {
              onEvent(parsed);
            }
          } catch {
            // Malformed frame — ignore rather than kill the stream.
          }
        },
        onError,
      );
    },
  };
}
