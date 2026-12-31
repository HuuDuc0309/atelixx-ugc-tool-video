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
  displayGenerationCosts,
  generationCostsUsd,
  type DebugEvent,
  type DebugRunStatusDto,
  type VoiceClipDto,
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
  repos: Pick<Repositories, 'projects' | 'runs' | 'generations' | 'voiceClips'>;
  redis: RedisClient;
  /** env CREDIT_PER_USD (VND per USD), to show the costs of records written before T-955. */
  creditPerUsd?: number;
};

export type AdminDebugService = {
  /** POST /api/admin/debug/runs → create + submit a debug project (T-913: optional uploaded images). */
  createRun(body: unknown, uploads?: SubmissionImageInput[]): Promise<{ projectId: string; runId: string }>;
  /** GET /api/admin/debug/runs/:runId/events → the stored timeline. */
  listEvents(runId: string): Promise<{ events: DebugEvent[] }>;
  /** GET /api/admin/debug/runs/:runId → project/run/generation status for the screen. */
  getStatus(runId: string): Promise<DebugRunStatusDto>;
  /**
   * GET /api/admin/debug/runs/:runId/video → the generated object (MinIO key). T-927: `raw` = the ORIGINAL
   * video without the voice-over (`rawOutput`, only when a composed one replaced it).
   */
  getVideo(runId: string, opts?: { raw?: boolean }): Promise<{ key: string; mime: string; size: number }>;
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
      // T-927: the voice clip (also a failed one, for the audit) and the original video of a composed run.
      const clip = await repos.voiceClips.getByRunId(runId);
      const voice: VoiceClipDto | null = clip
        ? {
            id: clip._id,
            status: clip.status,
            durationSec: clip.durationSec,
            characters: clip.characters,
            costUsd: clip.costUsd,
            voiceId: clip.voiceId,
            modelId: clip.modelId,
            segments: clip.segments,
            error: clip.error,
            stub: clip.stub,
          }
        : null;
      const rawReady = ready && generation?.rawOutput != null;
      const costs = generation ? displayGenerationCosts(generation, deps.creditPerUsd) : undefined;
      return DebugRunStatusDtoSchema.parse({
        projectId: project._id,
        runId: run._id,
        // Admin-only stream route: the public `/api/projects/:id/video` 404s a debug project.
        videoUrl: ready ? AdminApiPaths.debugVideo(run._id) : null,
        projectStatus: project.status,
        runStatus: run.status,
        error: run.error,
        ...(clip ? { voiceUrl: clip.status === 'succeeded' && clip.key ? AdminApiPaths.debugVoice(run._id) : null, voice } : {}),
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
              ...generationCostsUsd(generation, deps.creditPerUsd),
              providerCost: generation.providerCost ?? null,
              videoUrl: ready ? AdminApiPaths.debugVideo(run._id) : null,
              error: generation.error,
              ...(rawReady ? { rawVideoUrl: AdminApiPaths.debugRawVideo(run._id) } : {}),
              ...(costs ? { costs } : {}),
              ...(generation.warnings && generation.warnings.length > 0 ? { warnings: generation.warnings } : {}),
              ...(generation.compose
                ? {
                    compose: {
                      status: generation.compose.status,
                      ...(generation.compose.error ? { error: generation.compose.error } : {}),
                      ...(generation.compose.fitApplied ? { fitApplied: generation.compose.fitApplied } : {}),
                    },
                  }
                : {}),
            }
          : null,
      });
    },

    /** Stream the generated video of a debug run (admin-only; Range supported by the route). */
    async getVideo(runId, opts = {}) {
      // debugRun() is the authorization check: 404 for an unknown run or a customer project.
      const { run } = await debugRun(runId);
      const generation = await repos.generations.getByRunId(run._id);
      if (!generation || generation.status !== 'succeeded' || !generation.output) {
        throw new AppError('NOT_FOUND', 'Video chưa sẵn sàng.');
      }
      if (opts.raw === true) {
        const raw = generation.rawOutput;
        if (!raw) throw new AppError('NOT_FOUND', 'Không có video gốc (video chưa được ghép giọng).');
        return { key: raw.key, mime: raw.mime, size: raw.sizeBytes };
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
