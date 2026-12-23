// Light per-IP rate limit for the sign-in routes (T-933): fixed window in Redis, same INCR/EXPIRE pattern as
// the video limiter. Fails OPEN on Redis errors: a Redis outage must not lock everybody out of logging in
// (the rest of the system is down then anyway, and Google has its own limits).
import type { RedisClient } from '@ugc/shared';

export type AuthRateLimiter = {
  /** true = allowed. */
  allow(key: string): Promise<boolean>;
};

export function createAuthRateLimiter(
  redis: Pick<RedisClient, 'incr' | 'expire'> | undefined,
  options: { limit: number; windowSec: number; now?: () => number; onError?: (err: unknown) => void },
): AuthRateLimiter {
  const now = options.now ?? Date.now;
  return {
    async allow(key) {
      if (!redis) return true;
      try {
        const bucket = Math.floor(now() / 1000 / options.windowSec);
        const redisKey = `ratelimit:auth:${key}:${bucket}`;
        const count = await redis.incr(redisKey);
        if (count === 1) await redis.expire(redisKey, options.windowSec);
        return count <= options.limit;
      } catch (err) {
        options.onError?.(err);
        return true;
      }
    },
  };
}
