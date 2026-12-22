// Internal routes (agent-service → api) — contracts/06-internal-api.md.
// Registered with prefix `/internal`; every request must carry `X-Service-Token`.
import { MEDIA_VIDEO_JOB_OPTIONS, SERVICE_TOKEN_HEADER, mediaVideoQueueName, type RunEvent } from '@ugc/core';
import { emitEvent, publish } from '@ugc/shared';
import { estimateCost, hasPricing, listVideoModels } from '@ugc/providers';
import type { FastifyPluginAsync, preHandlerHookHandler } from 'fastify';
import { createGenerationsService, createQueuedGenerationCanceller } from '../../services/generations.js';
import { createVideoRateLimiter } from '../../services/rate-limit.js';
import { createRunsService } from '../../services/runs.js';
import { createVoiceProvider, createVoiceService } from '../../services/voice.js';
import { createDebugStepWriter } from '../../workers/media-video.js';
import { isServiceTokenValid, unauthorizedError } from '../../server.js';
import type { ApiContext } from '../../server.js';
import { registerContextRoutes } from './context.js';
import { registerEventRoutes } from './events.js';
import { registerMediaRoutes } from './media.js';
import { registerRunRoutes } from './runs.js';
import { registerVoiceRoutes } from './voice.js';

/** Deny-by-default: valid `X-Service-Token` required on every /internal request. */
export function requireServiceToken(ctx: ApiContext): preHandlerHookHandler {
  return async (req) => {
    if (isServiceTokenValid(ctx.config.SERVICE_TOKEN, req.headers[SERVICE_TOKEN_HEADER])) return;
    throw unauthorizedError();
  };
}

export function createInternalRoutes(ctx: ApiContext): FastifyPluginAsync {
  const guard = requireServiceToken(ctx);
  const runs = createRunsService({
    repos: ctx.repos,
    workspace: ctx.workspace,
    listVideoModels,
    emit: (input) => emitEvent({ repos: ctx.repos, redis: ctx.redis }, input) as Promise<RunEvent>,
    // T-911: debug timeline channel, admin-only subscribers.
    publish: (channel, payload) => publish(ctx.redis, channel, payload),
    logger: {
      warn: (fields, message) => ctx.logger.warn(fields, message),
    },
    // T-927: the agent is gone → the voice + video join stops waiting for a voice that will not come.
    ...(ctx.compose ? { onAgentHandoff: (runId: string) => ctx.compose!.onAgentHandedOff(runId) } : {}),
  });
  const generations = createGenerationsService({
    repos: ctx.repos,
    workspace: ctx.workspace,
    rateLimiter: createVideoRateLimiter({
      redis: ctx.redis,
      limit: ctx.config.RATE_VIDEO_PER_MIN,
    }),
    // Pricing comes from the parsed config (env VIDEO_PRICING), never from process.env here.
    estimateCost: (provider, model, durationSec, resolution) =>
      estimateCost(provider, model, durationSec, ctx.config.VIDEO_PRICING, resolution),
    hasPricing: (provider, model, resolution) =>
      hasPricing(provider, model, ctx.config.VIDEO_PRICING, resolution),
    listVideoModels,
    cancelQueued: createQueuedGenerationCanceller(ctx.repos),
    enqueueMediaVideo: async (job, { provider, model }) => {
      // T-921: one queue per video model. jobId = generationId: a retried request can never queue the
      // same generation twice.
      await ctx.queues.mediaVideo.forModel(provider, model).add(mediaVideoQueueName(provider, model), job, {
        ...MEDIA_VIDEO_JOB_OPTIONS,
        jobId: job.generationId,
      });
    },
    emit: (input) => emitEvent({ repos: ctx.repos, redis: ctx.redis }, input) as Promise<RunEvent>,
    logger: {
      warn: (fields, message) => ctx.logger.warn(fields, message),
      error: (fields, message) => ctx.logger.error(fields, message),
    },
  });

  // T-923: synchronous voice-over (ElevenLabs). The key stays in the api; agent-service only calls this route.
  const voice = createVoiceService({
    repos: ctx.repos,
    workspace: ctx.workspace,
    storage: ctx.storage,
    provider: createVoiceProvider(ctx.config),
    usdPer1kChars: ctx.config.ELEVENLABS_USD_PER_1K_CHARS,
    defaultModelId: ctx.config.ELEVENLABS_DEFAULT_MODEL,
    // T-927: a clip (or its failure) may be the missing half of a finished video.
    ...(ctx.compose ? { onClipSettled: (runId: string) => ctx.compose!.onVoiceSettled(runId) } : {}),
    debugStep: createDebugStepWriter({
      repos: ctx.repos,
      publish: (channel, payload) => publish(ctx.redis, channel, payload),
      logger: { warn: (fields, message) => ctx.logger.warn(fields, message) },
    }),
    logger: {
      warn: (fields, message) => ctx.logger.warn(fields, message),
      error: (fields, message) => ctx.logger.error(fields, message),
    },
  });

  return async (app) => {
    app.addHook('preHandler', guard);
    // T-014: context, run lifecycle, agent events.
    registerContextRoutes(app, runs);
    registerRunRoutes(app, runs);
    registerEventRoutes(app, runs);
    // T-015: media job creation (credit + rate limit) and its status.
    registerMediaRoutes(app, generations);
    // T-923: voice-over clip for the run (contract 14).
    registerVoiceRoutes(app, voice);
  };
}
