import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createFfmpegCheck, createHealthServer, createRedisCheck, runHealth } from './health.js';
import { HAS_FFMPEG, tools } from './ffmpeg/media.test-util.js';

// ffmpeg runs are slow on a loaded machine (CI, parallel agents)
vi.setConfig({ testTimeout: 90_000, hookTimeout: 90_000 });

describe('health', () => {
  const servers: ReturnType<typeof createHealthServer>[] = [];
  afterEach(async () => {
    await Promise.all(servers.splice(0).map((s) => new Promise<void>((r) => s.close(() => r()))));
  });

  const start = async (checks: Parameters<typeof createHealthServer>[0]): Promise<string> => {
    const server = createHealthServer(checks);
    servers.push(server);
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
    return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  };

  it('runHealth is ok only when redis, ffmpeg and the worker are all fine', async () => {
    const yes = async () => true;
    expect(await runHealth({ redis: yes, ffmpeg: yes, worker: () => true })).toEqual({ ok: true, redis: true, ffmpeg: true, worker: true });
    expect((await runHealth({ redis: async () => { throw new Error('down'); }, ffmpeg: yes })).ok).toBe(false);
    expect((await runHealth({ redis: yes, ffmpeg: async () => false })).ok).toBe(false);
    expect((await runHealth({ redis: yes, ffmpeg: yes, worker: () => false })).ok).toBe(false);
  });

  it('GET /health answers 200 when healthy, 503 when not, 404 elsewhere', async () => {
    const ok = await start({ redis: async () => true, ffmpeg: async () => true });
    const res = await fetch(`${ok}/health`);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true });
    expect((await fetch(`${ok}/nope`)).status).toBe(404);

    const bad = await start({ redis: async () => false, ffmpeg: async () => true });
    expect((await fetch(`${bad}/health`)).status).toBe(503);
  });

  it('redis check: PONG is healthy, a hung ping times out as unhealthy', async () => {
    expect(await createRedisCheck({ ping: async () => 'PONG' })()).toBe(true);
    await expect(createRedisCheck({ ping: () => new Promise<string>(() => undefined) }, 50)()).rejects.toThrow(/timeout/);
  });

  it('ffmpeg check is false for a missing binary and cached for the TTL', async () => {
    let t = 0;
    const check = createFfmpegCheck({ ffmpegBin: 'ffmpeg-missing', ffprobeBin: 'ffprobe-missing' }, 1000, () => t);
    expect(await check()).toBe(false);
    t = 500;
    expect(await check()).toBe(false); // served from cache
  });

  it.skipIf(!HAS_FFMPEG)('ffmpeg check is true when ffmpeg and ffprobe run', async () => {
    expect(await createFfmpegCheck(tools)()).toBe(true);
  });
});
