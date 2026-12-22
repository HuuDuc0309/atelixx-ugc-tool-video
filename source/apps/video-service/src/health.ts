// Internal `GET /health` (never published to the host): Redis answers PING and ffmpeg runs.
import http from 'node:http';
import { runCommand, type FfmpegTools } from './ffmpeg/run.js';

export type HealthChecks = {
  redis: () => Promise<boolean>;
  ffmpeg: () => Promise<boolean>;
  /** Is the BullMQ worker still consuming? */
  worker?: () => boolean;
};

export type HealthReport = { ok: boolean; redis: boolean; ffmpeg: boolean; worker: boolean };

async function safe(check: () => Promise<boolean>): Promise<boolean> {
  try {
    return await check();
  } catch {
    return false;
  }
}

export async function runHealth(checks: HealthChecks): Promise<HealthReport> {
  const [redis, ffmpeg] = await Promise.all([safe(checks.redis), safe(checks.ffmpeg)]);
  const worker = checks.worker ? checks.worker() : true;
  return { ok: redis && ffmpeg && worker, redis, ffmpeg, worker };
}

/** `ffmpeg -version` / `ffprobe -version` both run (cached for `ttlMs` so health polling stays cheap). */
export function createFfmpegCheck(tools: FfmpegTools, ttlMs = 60_000, now: () => number = Date.now) {
  let cached: { at: number; ok: boolean } | null = null;
  return async (): Promise<boolean> => {
    if (cached && now() - cached.at < ttlMs) return cached.ok;
    let ok = false;
    try {
      await runCommand(tools.ffmpegBin, ['-hide_banner', '-version'], { timeoutMs: 5_000 });
      await runCommand(tools.ffprobeBin, ['-hide_banner', '-version'], { timeoutMs: 5_000 });
      ok = true;
    } catch {
      ok = false;
    }
    cached = { at: now(), ok };
    return ok;
  };
}

/** Redis PING with a hard timeout (a dead connection must not hang the probe). */
export function createRedisCheck(redis: { ping(): Promise<string> }, timeoutMs = 2_000) {
  return async (): Promise<boolean> => {
    let timer: NodeJS.Timeout | undefined;
    try {
      const pong = await Promise.race([
        redis.ping(),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error('redis ping timeout')), timeoutMs);
        }),
      ]);
      return pong === 'PONG';
    } finally {
      if (timer) clearTimeout(timer);
    }
  };
}

export function createHealthServer(checks: HealthChecks): http.Server {
  return http.createServer((req, res) => {
    const url = (req.url ?? '').split('?')[0];
    if (req.method !== 'GET' || url !== '/health') {
      res.writeHead(404, { 'content-type': 'application/json' }).end('{"error":"not found"}');
      return;
    }
    void runHealth(checks).then((report) => {
      res
        .writeHead(report.ok ? 200 : 503, { 'content-type': 'application/json', 'cache-control': 'no-store' })
        .end(JSON.stringify(report));
    });
  });
}
