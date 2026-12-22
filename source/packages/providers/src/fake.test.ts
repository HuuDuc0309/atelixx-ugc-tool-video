import { existsSync, statSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isProviderError, parseRetryAfterMs, providerErrorFromHttp, ProviderError } from './errors.js';
import { FAKE_SAMPLE_PATH, FakeVideoProvider } from './fake.js';
import { probeVideo } from './ffprobe.js';
import type { GenerateVideoInput } from './types.js';

const img = { id: 'img1', mime: 'image/jpeg', data: Buffer.from([1, 2, 3]) };
function input(over: Partial<GenerateVideoInput> = {}): GenerateVideoInput {
  return {
    model: 'gemini-omni-1.1-flash',
    prompt: 'A mom hands a can of milk to her child',
    referenceImages: [img],
    durationSec: 8,
    aspectRatio: '9:16',
    ...over,
  };
}

async function catchErr(p: Promise<unknown>): Promise<ProviderError> {
  const err = await p.then(
    () => undefined,
    (e: unknown) => e,
  );
  if (!isProviderError(err)) throw new Error(`expected ProviderError, got ${String(err)}`);
  return err;
}

describe('FakeVideoProvider', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('bundled sample exists, small, resolved from package root', () => {
    expect(existsSync(FAKE_SAMPLE_PATH)).toBe(true);
    expect(FAKE_SAMPLE_PATH.replace(/\\/g, '/')).toMatch(/providers\/assets\/sample\.mp4$/);
    expect(statSync(FAKE_SAMPLE_PATH).size).toBeLessThan(100 * 1024);
  });

  it('returns the sample mp4 on success', async () => {
    const p = new FakeVideoProvider();
    expect(p.id).toBe('gemini');
    expect(p.isConfigured()).toBe(true);
    const out = await p.generate(input());
    expect(out.mime).toBe('video/mp4');
    expect(Buffer.isBuffer(out.data)).toBe(true);
    expect(out.data.subarray(4, 8).toString('ascii')).toBe('ftyp');
    expect(out.durationSec).toBe(2);
    expect(out.providerJobId).toBe('fake-gemini-1');
    expect(p.calls).toBe(1);
  });

  it('sample is a real video per ffprobe (skipped if ffprobe missing)', async () => {
    const out = await new FakeVideoProvider().generate(input());
    const probe = await probeVideo(out.data);
    if (probe === null) return;
    expect(probe.hasVideo).toBe(true);
    expect(probe.durationSec).toBeCloseTo(2, 1);
    expect([probe.width, probe.height]).toEqual([180, 320]);
    const bad = await probeVideo(Buffer.from('garbage'));
    expect(bad?.hasVideo).toBe(false);
  });

  it('mode retryable -> retryable PROVIDER_ERROR; failTimes then success', async () => {
    const p = new FakeVideoProvider({ mode: 'retryable', failTimes: 1 });
    const err = await catchErr(p.generate(input()));
    expect(err.code).toBe('PROVIDER_ERROR');
    expect(err.retryable).toBe(true);
    await expect(p.generate(input())).resolves.toMatchObject({ mime: 'video/mp4' });
    expect(p.calls).toBe(2);
  });

  it('mode fatal -> non-retryable, always (no failTimes)', async () => {
    const p = new FakeVideoProvider({ mode: 'fatal' });
    for (let i = 0; i < 3; i++) {
      const err = await catchErr(p.generate(input()));
      expect(err.retryable).toBe(false);
      expect(err.code).toBe('PROVIDER_ERROR');
    }
  });

  it('mode timeout -> retryable TIMEOUT', async () => {
    const err = await catchErr(new FakeVideoProvider({ mode: 'timeout' }).generate(input()));
    expect(err.code).toBe('TIMEOUT');
    expect(err.retryable).toBe(true);
  });

  it('mode via env VIDEO_FAKE_MODE + VIDEO_FAKE_FAIL_TIMES', async () => {
    vi.stubEnv('VIDEO_FAKE_MODE', 'retryable');
    vi.stubEnv('VIDEO_FAKE_FAIL_TIMES', '2');
    const p = new FakeVideoProvider();
    expect((await catchErr(p.generate(input()))).retryable).toBe(true);
    expect((await catchErr(p.generate(input()))).retryable).toBe(true);
    await expect(p.generate(input())).resolves.toBeTruthy();
  });

  it('mode via prompt marker', async () => {
    const err = await catchErr(
      new FakeVideoProvider().generate(input({ prompt: 'x [fake:fatal]' })),
    );
    expect(err.retryable).toBe(false);
  });

  it('validates params like a real adapter (INVALID_PARAMS, non-retryable)', async () => {
    const p = new FakeVideoProvider();
    const cases: Partial<GenerateVideoInput>[] = [
      { durationSec: 30 },
      { referenceImages: [] },
      { model: 'nope' },
      { prompt: '  ' },
      { resolution: '4k' },
    ];
    for (const c of cases) {
      const err = await catchErr(p.generate(input(c)));
      expect(err.code).toBe('INVALID_PARAMS');
      expect(err.retryable).toBe(false);
    }
  });

  it('accepts a listed resolution and reports a configured providerCost only', async () => {
    expect((await new FakeVideoProvider().generate(input({ resolution: '720p' }))).providerCost).toBeUndefined();
    const withCost = new FakeVideoProvider({ providerCost: { amount: 0.4, currency: 'USD' } });
    expect((await withCost.generate(input())).providerCost).toEqual({ amount: 0.4, currency: 'USD' });
  });

  it('honours abort signal', async () => {
    const ac = new AbortController();
    const p = new FakeVideoProvider({ delayMs: 5_000 });
    const pending = p.generate(input({ signal: ac.signal }));
    ac.abort();
    const err = await catchErr(pending);
    expect(err.code).toBe('TIMEOUT');
  });

  it('higgsfield fake exposes Wan 3 limits', async () => {
    const p = new FakeVideoProvider({ id: 'higgsfield' });
    expect(p.models()[0]).toMatchObject({ provider: 'higgsfield', durations: { min: 2, max: 30 } });
    const out = await p.generate(
      input({ model: 'alibaba/wan-3.0/reference-to-video', durationSec: 20 }),
    );
    expect(out.providerJobId).toBe('fake-higgsfield-1');
  });
});

describe('providerErrorFromHttp', () => {
  it('maps status to retryable correctly', () => {
    expect(providerErrorFromHttp(503, 'x')).toMatchObject({
      code: 'PROVIDER_ERROR',
      retryable: true,
    });
    expect(providerErrorFromHttp(429, 'x').retryable).toBe(true);
    expect(providerErrorFromHttp(504, 'x')).toMatchObject({ code: 'TIMEOUT', retryable: true });
    expect(providerErrorFromHttp(400, 'x')).toMatchObject({
      code: 'PROVIDER_ERROR',
      retryable: false,
    });
    expect(providerErrorFromHttp(403, 'x').retryable).toBe(false);
  });
});

describe('parseRetryAfterMs / pre-accept 429 (T-921)', () => {
  it('parses seconds and HTTP dates, clamps to 1 s..10 min, ignores garbage', () => {
    expect(parseRetryAfterMs('30')).toBe(30_000);
    expect(parseRetryAfterMs('1.5')).toBe(1_500);
    expect(parseRetryAfterMs('0')).toBe(1_000);
    expect(parseRetryAfterMs('99999')).toBe(600_000);
    expect(parseRetryAfterMs(new Date(10_000 + 45_000).toUTCString(), 10_000)).toBe(45_000);
    expect(parseRetryAfterMs('soon')).toBeNull();
    expect(parseRetryAfterMs('')).toBeNull();
    expect(parseRetryAfterMs(null)).toBeNull();
  });

  it('only a 429 flagged preAccept carries rateLimit', () => {
    expect(providerErrorFromHttp(429, 'x', { preAccept: true, retryAfter: '7' }).rateLimit).toEqual({ retryAfterMs: 7_000 });
    expect(providerErrorFromHttp(429, 'x', { preAccept: true }).rateLimit).toEqual({ retryAfterMs: null });
    expect(providerErrorFromHttp(429, 'x').rateLimit).toBeUndefined();
    expect(providerErrorFromHttp(503, 'x', { preAccept: true }).rateLimit).toBeUndefined();
    expect(providerErrorFromHttp(429, 'x', { preAccept: true }).retryable).toBe(true);
  });
});
