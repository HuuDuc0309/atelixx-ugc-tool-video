// Admin routes (contracts/05-rest-api-admin.md). Registered with prefix `/api/admin`.
// M1 has no real auth: `requireAdmin` is the no-op guard from contract 05, kept in one place
// for future hardening. All filesystem logic lives in `services/workspace-admin.ts`.
import { AGENT_RUN_JOB_OPTIONS, type RunEvent } from '@ugc/core';
import { listVideoModels } from '@ugc/providers';
import { emitEvent, publish } from '@ugc/shared';
import type { FastifyPluginAsync, preHandlerHookHandler } from 'fastify';
import type { ApiContext } from '../../server.js';
import { createAdminDebugService } from '../../services/admin-debug.js';
import { createProjectsService } from '../../services/projects.js';
import { createRunsService } from '../../services/runs.js';
import { createVoiceProvider, createVoiceService } from '../../services/voice.js';
import { createWorkspaceAdmin } from '../../services/workspace-admin.js';
import { withEffectiveLimits } from '../../workers/video-queues.js';
import { registerCreditRoutes } from './credit.js';
import { registerDebugRoutes } from './debug.js';
import { registerFileRoutes } from './files.js';
import { registerGenerationRoutes } from './generations.js';
import { registerModelRoutes } from './models.js';
import { registerTemplateRoutes } from './templates.js';
import { registerVoiceAdminRoutes } from './voices.js';

/** Contract 05: no-op in M1 (the admin UI sits behind the operator's network). */
export const requireAdmin: preHandlerHookHandler = async () => {};

export function createAdminRoutes(ctx: ApiContext): FastifyPluginAsync {
  const admin = createWorkspaceAdmin({
    workspace: ctx.workspace,
    repos: ctx.repos,
    // Internal credit rates come from the parsed api config (env VIDEO_PRICING); T-921: the limits
    // the media workers really run each model at (env VIDEO_LIMITS > catalog > default, minus 1).
    listVideoModels: () => withEffectiveLimits(listVideoModels(ctx.config.VIDEO_PRICING), ctx.config),
    router: {
      baseUrl: ctx.config.ROUTER_INTERNAL_URL,
      apiKey: ctx.config.ROUTER_API_KEY,
    },
    logger: {
      warn: (fields, message) => ctx.logger.warn(fields, message),
    },
  });

  // T-911: debug E2E reuses the public submit path and the internal run service, but only
  // through the admin routes below (requireAdmin).
  const projects = createProjectsService({
    repos: ctx.repos,
    storage: ctx.storage,
    workspace: ctx.workspace,
    // Per-model image budget for submit validation (T-917).
    listVideoModels,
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
  const runs = createRunsService({
    repos: ctx.repos,
    workspace: ctx.workspace,
    listVideoModels,
    emit: (input) => emitEvent({ repos: ctx.repos, redis: ctx.redis }, input) as Promise<RunEvent>,
    publish: (channel, payload) => publish(ctx.redis, channel, payload),
    logger: {
      warn: (fields, message) => ctx.logger.warn(fields, message),
    },
  });
  const debug = createAdminDebugService({ projects, runs, repos: ctx.repos, redis: ctx.redis });
  // T-923/T-928: ElevenLabs voice list (cached), the model a voice should use, the debug run's mp3 and the
  // admin "nghe thử đúng cấu hình" preview (the only synthesis done from here: short, rate limited).
  const voice = createVoiceService({
    repos: ctx.repos,
    workspace: ctx.workspace,
    storage: ctx.storage,
    provider: createVoiceProvider(ctx.config),
    usdPer1kChars: ctx.config.ELEVENLABS_USD_PER_1K_CHARS,
    defaultModelId: ctx.config.ELEVENLABS_DEFAULT_MODEL,
    languageCode: ctx.config.ELEVENLABS_LANGUAGE_CODE,
    generateTimeoutMs: ctx.config.VOICE_GENERATE_TIMEOUT_MS,
    logger: {
      warn: (fields, message) => ctx.logger.warn(fields, message),
      error: (fields, message) => ctx.logger.error(fields, message),
    },
  });

  return async (app) => {
    app.addHook('preHandler', requireAdmin);
    registerTemplateRoutes(app, admin);
    registerFileRoutes(app, admin);
    registerModelRoutes(app, admin);
    registerGenerationRoutes(app, admin);
    registerCreditRoutes(app, admin);
    registerDebugRoutes(app, debug, {
      storage: ctx.storage,
      logger: {
        warn: (fields, message) => ctx.logger.warn(fields, message),
        error: (fields, message) => ctx.logger.error(fields, message),
      },
    });
    registerVoiceAdminRoutes(app, voice, { storage: ctx.storage });
  };
}
