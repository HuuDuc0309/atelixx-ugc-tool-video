// Global per-minute video rate limit (contracts/06-internal-api.md): Redis `INCR`/`EXPIRE`.
//
// One fixed window per wall-clock minute, shared by every api instance, so the whole system
// spends at most `RATE_VIDEO_PER_MIN` generations per minute (the media worker uses the same
// env var as its BullMQ limiter). The check runs BEFORE any credit movement, so a denied
// request can never hold or lose credit.
//
// Redis errors are not swallowed: with Redis down the queue is unusable anyway, and failing
// open would let a request storm through to the paid provider.
import type { RedisClient } from '@ugc/shared';

export type RateLimitDecision =
  | { allowed: true; remaining: number }
  | { allowed: false; retryAfterSec: number };

export type VideoRateLimiterDeps = {
  redis: Pick<RedisClient, 'incr' | 'expire' | 'ttl'>;
  /** env `RATE_VIDEO_PER_MIN` (>= 1, validated by the config schema). */
  limit: number;
  /** Injectable clock in ms (tests). */
  now?: () => number;
};

export type VideoRateLimiter = {
  /** Count one request against the current minute window. Throws when Redis is unreachable. */
  check(): Promise<RateLimitDecision>;
};

export const VIDEO_RATE_LIMIT_KEY_PREFIX = 'ratelimit:video';
const WINDOW_SEC = 60;

export function createVideoRateLimiter(deps: VideoRateLimiterDeps): VideoRateLimiter {
  const now = deps.now ?? Date.now;
  return {
    async check() {
      const bucket = Math.floor(now() / 1000 / WINDOW_SEC);
      const key = `${VIDEO_RATE_LIMIT_KEY_PREFIX}:${bucket}`;
      const count = await deps.redis.incr(key);
      // First request of the window arms the expiry; a crash between INCR and EXPIRE at worst
      // leaves the key behind (it is per-minute, so it is never read again).
      if (count === 1) await deps.redis.expire(key, WINDOW_SEC);
      if (count <= deps.limit) return { allowed: true, remaining: deps.limit - count };

      const ttl = await deps.redis.ttl(key);
      if (ttl < 0) {
        // Missing expiry (race with a restart): repair it and ask the client to wait a window.
        await deps.redis.expire(key, WINDOW_SEC);
        return { allowed: false, retryAfterSec: WINDOW_SEC };
      }
      // Never 0: the caller must be able to sleep for the value it is given.
      return { allowed: false, retryAfterSec: Math.max(1, ttl) };
    },
  };
}
