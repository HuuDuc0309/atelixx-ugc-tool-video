// Per-model video queues and rate limits (T-921, contracts/07, 10, 11). Pure helpers: the api wires
// them to BullMQ, `@ugc/shared` wires the env, nothing here touches the network.
import { MEDIA_VIDEO_QUEUE_PREFIX, VIDEO_LIMIT_BUFFER } from './constants.js';
import {
  pricingKey,
  type EffectiveVideoLimits,
  type VideoLimitSource,
  type VideoLimits,
  type VideoLimitsEntry,
  type VideoModelLimits,
} from './provider.js';

/** Lowercase, `/` → `.`, anything outside `[a-z0-9._-]` → `-`, no leading/trailing separators. */
function queueSegment(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/\//g, '.')
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/\.{2,}/g, '.')
    .replace(/^[.-]+|[.-]+$/g, '');
}

/**
 * BullMQ queue of one video model: `media.video.<provider>.<model>` (e.g. `media.video.tein.magi-2`,
 * `media.video.higgsfield.alibaba.wan-3.0.reference-to-video`). BullMQ rejects `:` in a queue name,
 * so the model id is normalised (`queueSegment`). Always differs from the legacy `media.video`.
 */
export function mediaVideoQueueName(provider: string, model: string): string {
  const p = queueSegment(provider);
  const m = queueSegment(model);
  if (p === '' || m === '') {
    throw new Error(`cannot derive a queue name from provider "${provider}" / model "${model}"`);
  }
  return `${MEDIA_VIDEO_QUEUE_PREFIX}.${p}.${m}`;
}

/** `max(1, limit - 1)`: the app never uses the provider's last slot (T-921). */
export function applyLimitBuffer(limit: number): number {
  return Math.max(1, limit - VIDEO_LIMIT_BUFFER);
}

/** `VIDEO_LIMITS[<provider>:<model>]` (own keys only), or undefined. */
export function lookupVideoLimits(
  limits: VideoLimits | undefined,
  provider: string,
  model: string,
): VideoLimitsEntry | undefined {
  if (!limits) return undefined;
  const key = pricingKey(provider, model);
  return Object.hasOwn(limits, key) ? limits[key] : undefined;
}

/**
 * Effective limits of one model. Per field: env `VIDEO_LIMITS` > catalog > default. A provider limit
 * (env or catalog) gets the -1 buffer (min 1); a default (`defaults`, from RATE_VIDEO_CONCURRENCY /
 * RATE_VIDEO_PER_MIN) is the operator's own number and is used as is.
 */
export function resolveVideoLimits(input: {
  catalog?: Pick<VideoModelLimits, 'concurrency' | 'perMin'> | null | undefined;
  env?: VideoLimitsEntry | undefined;
  defaults: { concurrency: number; perMin: number };
}): EffectiveVideoLimits {
  const pick = (
    fromEnv: number | undefined,
    fromCatalog: number | null | undefined,
    fallback: number,
  ): { value: number; source: VideoLimitSource; declared: number | null } => {
    if (fromEnv !== undefined) return { value: applyLimitBuffer(fromEnv), source: 'env', declared: fromEnv };
    if (fromCatalog !== null && fromCatalog !== undefined) {
      return { value: applyLimitBuffer(fromCatalog), source: 'catalog', declared: fromCatalog };
    }
    return { value: Math.max(1, fallback), source: 'default', declared: null };
  };
  const concurrency = pick(input.env?.concurrency, input.catalog?.concurrency, input.defaults.concurrency);
  const perMin = pick(input.env?.perMin, input.catalog?.perMin, input.defaults.perMin);
  return {
    concurrency: concurrency.value,
    perMin: perMin.value,
    source: { concurrency: concurrency.source, perMin: perMin.source },
    declared: { concurrency: concurrency.declared, perMin: perMin.declared },
  };
}

export type CappedConcurrency<T> = {
  items: T[];
  /** Sum of the concurrency after capping. */
  total: number;
  /** true = at least one model was reduced to fit the cap. */
  reduced: boolean;
  /** true = the cap is lower than the number of models (every model keeps at least 1). */
  belowFloor: boolean;
};

/**
 * Optional global ceiling (`RATE_VIDEO_GLOBAL_CONCURRENCY`) on the summed concurrency of all model
 * workers: repeatedly takes one slot from the model with the most (the first on a tie) until the
 * sum fits. Every model keeps at least 1. `cap` undefined = no ceiling.
 */
export function capTotalConcurrency<T extends { concurrency: number }>(
  items: readonly T[],
  cap: number | undefined,
): CappedConcurrency<T> {
  const out = items.map((item) => ({ ...item }));
  const before = out.reduce((sum, item) => sum + item.concurrency, 0);
  let total = before;
  if (cap !== undefined) {
    while (total > cap) {
      let widest = -1;
      for (let i = 0; i < out.length; i += 1) {
        if (out[i]!.concurrency > 1 && (widest === -1 || out[i]!.concurrency > out[widest]!.concurrency)) widest = i;
      }
      if (widest === -1) break;
      out[widest]!.concurrency -= 1;
      total -= 1;
    }
  }
  return {
    items: out,
    total,
    reduced: total < before,
    belowFloor: cap !== undefined && total > cap,
  };
}
