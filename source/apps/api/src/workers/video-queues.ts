// Per-model video queues (T-921, contracts/07, 10, 11): which queues/workers exist, at what
// effective concurrency/rate, and the producer that routes a generation to the right queue.
// Pure planning + a thin BullMQ producer; the workers themselves are built by workers/media-video.ts.
import {
  QUEUE_MEDIA_VIDEO,
  VIDEO_TOTAL_CONCURRENCY_WARN,
  capTotalConcurrency,
  lookupVideoLimits,
  mediaVideoQueueName,
  pricingKey,
  resolveVideoLimits,
  type EffectiveVideoLimits,
  type MediaVideoJob,
  type VideoLimits,
  type VideoPricing,
} from '@ugc/core';
import type { VideoModelListItem } from '@ugc/providers';
import { Queue, type ConnectionOptions } from 'bullmq';

/** The env knobs the plan needs (a subset of the parsed ApiEnv). */
export type VideoLimitsConfig = {
  VIDEO_PRICING: VideoPricing;
  VIDEO_LIMITS: VideoLimits;
  RATE_VIDEO_CONCURRENCY: number;
  RATE_VIDEO_PER_MIN: number;
  RATE_VIDEO_GLOBAL_CONCURRENCY?: number | undefined;
};

type PlanModel = Pick<VideoModelListItem, 'provider' | 'model' | 'available'> & {
  limits?: VideoModelListItem['limits'];
};

/** Effective limits of one model: env VIDEO_LIMITS > catalog > RATE_VIDEO_* default, minus the buffer. */
export function effectiveLimitsFor(model: PlanModel, config: VideoLimitsConfig): EffectiveVideoLimits {
  return resolveVideoLimits({
    catalog: model.limits ?? null,
    env: lookupVideoLimits(config.VIDEO_LIMITS, model.provider, model.model),
    defaults: { concurrency: config.RATE_VIDEO_CONCURRENCY, perMin: config.RATE_VIDEO_PER_MIN },
  });
}

/** Adds `effectiveLimits` to every model (admin `GET /api/admin/video-models`). */
export function withEffectiveLimits<T extends PlanModel>(
  models: readonly T[],
  config: VideoLimitsConfig,
): (T & { effectiveLimits: EffectiveVideoLimits })[] {
  return models.map((model) => ({ ...model, effectiveLimits: effectiveLimitsFor(model, config) }));
}

export type VideoQueuePlan = {
  provider: string;
  model: string;
  queueName: string;
  limits: EffectiveVideoLimits;
  /** Concurrency the worker really gets (effective, then possibly lowered by the global ceiling). */
  concurrency: number;
  perMin: number;
};

export type VideoQueuePlanResult = {
  plans: VideoQueuePlan[];
  total: number;
  /** The global ceiling lowered at least one model. */
  reduced: boolean;
  /** The global ceiling is lower than the number of models (each keeps 1). */
  belowFloor: boolean;
  /** The summed concurrency is above VIDEO_TOTAL_CONCURRENCY_WARN. */
  high: boolean;
};

/**
 * One queue/worker per catalog model that can actually be enqueued: `available` and with an entry in
 * VIDEO_PRICING (`generate_video` rejects an unpriced model before it reaches any queue).
 */
export function planVideoQueues(models: readonly PlanModel[], config: VideoLimitsConfig): VideoQueuePlanResult {
  const priced = models.filter(
    (model) => model.available && Object.hasOwn(config.VIDEO_PRICING, pricingKey(model.provider, model.model)),
  );
  const base = priced.map((model) => {
    const limits = effectiveLimitsFor(model, config);
    return {
      provider: model.provider,
      model: model.model,
      queueName: mediaVideoQueueName(model.provider, model.model),
      limits,
      concurrency: limits.concurrency,
      perMin: limits.perMin,
    };
  });
  const capped = capTotalConcurrency(base, config.RATE_VIDEO_GLOBAL_CONCURRENCY);
  return {
    plans: capped.items,
    total: capped.total,
    reduced: capped.reduced,
    belowFloor: capped.belowFloor,
    high: capped.total > VIDEO_TOTAL_CONCURRENCY_WARN,
  };
}

export type MediaWorkerSpec = { queueName: string; concurrency: number; perMin: number; legacy: boolean };

/**
 * Every worker the api starts: one per planned model queue, plus ONE drain worker (concurrency 1) on the
 * legacy shared `media.video` queue so jobs queued before T-921 are never orphaned. Nothing is enqueued
 * on the legacy queue any more.
 */
export function mediaWorkerSpecs(
  result: Pick<VideoQueuePlanResult, 'plans'>,
  config: Pick<VideoLimitsConfig, 'RATE_VIDEO_PER_MIN'>,
): MediaWorkerSpec[] {
  return [
    ...result.plans.map((plan) => ({
      queueName: plan.queueName, concurrency: plan.concurrency, perMin: plan.perMin, legacy: false,
    })),
    { queueName: QUEUE_MEDIA_VIDEO, concurrency: 1, perMin: config.RATE_VIDEO_PER_MIN, legacy: true },
  ];
}

/** Startup log lines for the plan (effective values, never secrets). */
export function describePlan(result: VideoQueuePlanResult): Record<string, unknown>[] {
  return result.plans.map((plan) => ({
    queue: plan.queueName,
    model: `${plan.provider}:${plan.model}`,
    concurrency: plan.concurrency,
    perMin: plan.perMin,
    declared: plan.limits.declared,
    source: plan.limits.source,
  }));
}

export type MediaVideoQueues = {
  /** Producer of the queue for `provider/model` (created lazily, one per queue name). */
  forModel(provider: string, model: string): Pick<Queue<MediaVideoJob>, 'add'>;
  close(): Promise<void>;
};

/** BullMQ producers keyed by `mediaVideoQueueName` (the legacy `media.video` is consumed, never produced). */
export function createMediaVideoQueues(connection: ConnectionOptions): MediaVideoQueues {
  const queues = new Map<string, Queue<MediaVideoJob>>();
  return {
    forModel(provider, model) {
      const name = mediaVideoQueueName(provider, model);
      if (name === QUEUE_MEDIA_VIDEO) throw new Error('per-model queue must not use the legacy name');
      let queue = queues.get(name);
      if (!queue) {
        queue = new Queue<MediaVideoJob>(name, { connection });
        queues.set(name, queue);
      }
      return queue;
    },
    async close() {
      await Promise.all([...queues.values()].map((queue) => queue.close()));
      queues.clear();
    },
  };
}
