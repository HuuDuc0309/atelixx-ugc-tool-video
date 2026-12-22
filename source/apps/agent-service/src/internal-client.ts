// Typed client for the api internal endpoints (contracts/06-internal-api.md).
// Wraps `@ugc/shared/agent` internal-http: adds X-Service-Token, validates every
// request body and successful response with the @ugc/core schemas.
import {
  CreateMediaJobReqSchema,
  CreateMediaJobResSchema,
  FinishRunReqSchema,
  GetMediaJobResSchema,
  HandoffRunReqSchema,
  InternalEventReqSchema,
  ProjectContextDtoSchema,
  StartRunReqSchema,
  type CreateMediaJobReq,
  type CreateMediaJobRes,
  type FinishRunReq,
  type GetMediaJobRes,
  type HandoffRunReq,
  type InternalEventReq,
  type ProjectContextDto,
} from '@ugc/core';
import { createInternalHttp, type InternalHttp } from '@ugc/shared/agent';

export type InternalClient = {
  /** GET /internal/projects/:id/context */
  getContext(projectId: string): Promise<ProjectContextDto>;
  /** POST /internal/runs/:runId/start — api emits status agent/running. */
  startRun(runId: string, agentModel: string): Promise<void>;
  /** POST /internal/runs/:runId/finish — always called in the worker's finally. */
  finishRun(runId: string, body: FinishRunReq): Promise<void>;
  /**
   * POST /internal/runs/:runId/handoff (T-920) — the agent session ended after a media job was
   * accepted; the api stamps `agentFinishedAt` and leaves the run `running` (the media worker closes it).
   */
  handoffRun(runId: string, body?: HandoffRunReq): Promise<void>;
  /** POST /internal/events — status / assistant.message only. */
  emitEvent(event: InternalEventReq): Promise<void>;
  /** POST /internal/media/jobs (202). Used by the generate_video MCP tool (T-021). */
  createMediaJob(req: CreateMediaJobReq): Promise<CreateMediaJobRes>;
  /** GET /internal/media/jobs/:jobId. */
  getMediaJob(jobId: string): Promise<GetMediaJobRes>;
};

export type InternalClientOptions = {
  baseUrl: string;
  serviceToken: string;
  /** Per-request timeout, default 30s (long polling of media jobs uses its own loop). */
  timeoutMs?: number;
  /** Injected for tests. */
  fetch?: typeof globalThis.fetch;
};

export function createInternalClient(options: InternalClientOptions): InternalClient {
  const http: InternalHttp = createInternalHttp({
    baseUrl: options.baseUrl,
    serviceToken: options.serviceToken,
    ...(options.timeoutMs !== undefined ? { timeoutMs: options.timeoutMs } : {}),
    ...(options.fetch ? { fetch: options.fetch } : {}),
  });

  return {
    async getContext(projectId) {
      return http.get<ProjectContextDto>(`/internal/projects/${projectId}/context`, {
        responseSchema: ProjectContextDtoSchema,
      });
    },
    async startRun(runId, agentModel) {
      const body = StartRunReqSchema.parse({ agentModel });
      await http.post(`/internal/runs/${runId}/start`, body);
    },
    async finishRun(runId, body) {
      const parsed = FinishRunReqSchema.parse(body);
      await http.post(`/internal/runs/${runId}/finish`, parsed);
    },
    async handoffRun(runId, body = {}) {
      const parsed = HandoffRunReqSchema.parse(body);
      await http.post(`/internal/runs/${runId}/handoff`, parsed);
    },
    async emitEvent(event) {
      const parsed = InternalEventReqSchema.parse(event);
      await http.post('/internal/events', parsed);
    },
    async createMediaJob(req) {
      const body = CreateMediaJobReqSchema.parse(req);
      return http.post<CreateMediaJobRes>('/internal/media/jobs', body, {
        responseSchema: CreateMediaJobResSchema,
      });
    },
    async getMediaJob(jobId) {
      return http.get<GetMediaJobRes>(`/internal/media/jobs/${jobId}`, {
        responseSchema: GetMediaJobResSchema,
      });
    },
  };
}
