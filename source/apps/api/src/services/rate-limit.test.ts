import { describe, expect, it, vi } from 'vitest';
import { VIDEO_RATE_LIMIT_KEY_PREFIX, createVideoRateLimiter } from './rate-limit.js';

/** Minimal Redis stub: INCR/EXPIRE/TTL over a Map of counters with an injected clock. */
function fakeRedis(nowMs: () => number) {
  const values = new Map<string, { count: number; expiresAt: number }>();
  const live = (key: string) => {
    const entry = values.get(key);
    if (entry && entry.expiresAt <= nowMs()) {
      values.delete(key);
      return undefined;
    }
    return entry;
  };
  const redis = {
    async incr(key: string) {
      const entry = live(key);
      if (!entry) {
        values.set(key, { count: 1, expiresAt: Number.POSITIVE_INFINITY });
        return 1;
      }
      entry.count += 1;
      return entry.count;
    },
    async expire(key: string, seconds: number) {
      const entry = live(key);
      if (!entry) return 0;
      entry.expiresAt = nowMs() + seconds * 1000;
      return 1;
    },
    async ttl(key: string) {
      const entry = live(key);
      if (!entry) return -2;
      if (!Number.isFinite(entry.expiresAt)) return -1;
      return Math.max(1, Math.ceil((entry.expiresAt - nowMs()) / 1000));
    },
  };
  return { redis, values };
}

describe('createVideoRateLimiter', () => {
  it('allows exactly `limit` requests per minute, then answers retryAfterSec', async () => {
    let now = 1_000_000;
    const { redis } = fakeRedis(() => now);
    const limiter = createVideoRateLimiter({ redis, limit: 2, now: () => now });

    await expect(limiter.check()).resolves.toEqual({ allowed: true, remaining: 1 });
    await expect(limiter.check()).resolves.toEqual({ allowed: true, remaining: 0 });

    const denied = await limiter.check();
    expect(denied.allowed).toBe(false);
    expect(denied).toMatchObject({ retryAfterSec: expect.any(Number) });
    if (!denied.allowed) {
      expect(denied.retryAfterSec).toBeGreaterThan(0);
      expect(denied.retryAfterSec).toBeLessThanOrEqual(60);
    }
  });

  it('uses a fresh window on the next minute', async () => {
    let now = 1_000_000;
    const { redis, values } = fakeRedis(() => now);
    const limiter = createVideoRateLimiter({ redis, limit: 1, now: () => now });

    expect((await limiter.check()).allowed).toBe(true);
    expect((await limiter.check()).allowed).toBe(false);

    now += 60_000;
    expect((await limiter.check()).allowed).toBe(true);
    // The new bucket has its own counter; expiry is lazy in this stub.
    expect(values.size).toBe(2);
    expect([...values.keys()][0]).toMatch(new RegExp(`^${VIDEO_RATE_LIMIT_KEY_PREFIX}:\\d+$`));
  });

  it('shares one window across instances (Redis counter, not process memory)', async () => {
    const now = () => 1_000_000;
    const { redis } = fakeRedis(now);
    const a = createVideoRateLimiter({ redis, limit: 2, now });
    const b = createVideoRateLimiter({ redis, limit: 2, now });

    expect((await a.check()).allowed).toBe(true);
    expect((await b.check()).allowed).toBe(true);
    expect((await a.check()).allowed).toBe(false);
  });

  it('repairs a counter with no expiry instead of blocking forever', async () => {
    const now = 1_000_000;
    const { redis, values } = fakeRedis(() => now);
    const limiter = createVideoRateLimiter({ redis, limit: 1, now: () => now });
    const key = `${VIDEO_RATE_LIMIT_KEY_PREFIX}:${Math.floor(now / 1000 / 60)}`;
    values.set(key, { count: 5, expiresAt: Number.POSITIVE_INFINITY });

    await expect(limiter.check()).resolves.toEqual({ allowed: false, retryAfterSec: 60 });
    expect(values.get(key)!.expiresAt).toBe(now + 60_000);
  });

  it('propagates Redis failures instead of failing open', async () => {
    const limiter = createVideoRateLimiter({
      redis: {
        incr: vi.fn().mockRejectedValue(new Error('redis down')),
        expire: vi.fn(),
        ttl: vi.fn(),
      },
      limit: 5,
    });
    await expect(limiter.check()).rejects.toThrow('redis down');
  });
});
