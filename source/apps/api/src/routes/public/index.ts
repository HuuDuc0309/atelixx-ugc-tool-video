// Public routes (contracts/04-rest-api-public.md) — the customer screen. Registered with
// prefix `/api`, so paths here are relative (e.g. `/templates`). HTTP concerns (multipart,
// Range) stay here; all data access lives in `services/projects.ts`.
import { AGENT_RUN_JOB_OPTIONS, type RunEvent } from '@ugc/core';
import { listVideoModels } from '@ugc/providers';
import { emitEvent } from '@ugc/shared';
import type { FastifyPluginAsync } from 'fastify';
import { createProjectsService } from '../../services/projects.js';
import type { ApiContext } from '../../server.js';
import { pathParam, sendStorageObject, sendWorkspaceFile } from './media.js';
import { readSubmission } from './multipart.js';

export function createPublicRoutes(ctx: ApiContext): FastifyPluginAsync {
  const projects = createProjectsService({
    repos: ctx.repos,
    storage: ctx.storage,
    workspace: ctx.workspace,
    // Per-model image budget for submit validation (T-917).
    listVideoModels,
    // jobId = runId prevents a duplicate enqueue of the same run (contract 07).
    enqueueAgentRun: async (job) => {
      await ctx.queues.agentRun.add('agent.run', job, {
        ...AGENT_RUN_JOB_OPTIONS,
        jobId: job.runId,
      });
    },
    emit: (input) =>
      emitEvent({ repos: ctx.repos, redis: ctx.redis }, input) as Promise<RunEvent>,
    logger: {
      warn: (fields, message) => ctx.logger.warn(fields, message),
    },
  });

  return async (app) => {
    app.get('/templates', async () => projects.listTemplates());

    app.get('/templates/:slug/cover', async (req, reply) => {
      const file = await projects.getTemplateCover(pathParam(req, 'slug'));
      return sendWorkspaceFile(reply, file);
    });

    // Preview video: HTTP Range so the browser can start playing / seek without the whole file.
    app.get('/templates/:slug/preview', async (req, reply) => {
      const file = await projects.getTemplatePreview(pathParam(req, 'slug'));
      return sendWorkspaceFile(reply, file, req.headers.range);
    });

    app.post('/projects', async (req, reply) => {
      const result = await projects.createProject(req.body);
      return reply.status(201).send(result);
    });

    app.get('/projects', async (req) => projects.listProjects(req.query));

    app.get('/projects/:id', async (req) => projects.getProject(pathParam(req, 'id')));

    app.post('/projects/:id/submit', async (req, reply) => {
      const id = pathParam(req, 'id');
      const submission = await readSubmission(req);
      const result = await projects.submitProject(id, submission);
      return reply.status(202).send(result);
    });

    app.get('/projects/:id/video', async (req, reply) => {
      const video = await projects.getVideo(pathParam(req, 'id'));
      const range = req.headers.range;
      return sendStorageObject(reply, ctx.storage, video, range);
    });

    app.get('/projects/:id/images/:imageId', async (req, reply) => {
      const image = await projects.getImage(pathParam(req, 'id'), pathParam(req, 'imageId'));
      return sendStorageObject(reply, ctx.storage, image, undefined);
    });

    app.get('/credit', async () => projects.getCredit());
  };
}
