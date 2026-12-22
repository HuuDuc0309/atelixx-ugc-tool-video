// Tein adapter tests. Every HTTP call is mocked; no provider request is made.
import { Buffer } from 'node:buffer';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { VideoModelInfoSchema } from '@ugc/core';
import { isProviderError } from './errors.js';
import {
  MAGI2_MODEL,
  TEIN_API_BASE,
  TEIN_MAX_BODY_BYTES,
  TeinVideoProvider,
} from './tein.js';
import type { GenerateVideoInput } from './types.js';

const ENV = { TEIN_API_KEY: 'secret' };
const PNG_1PX = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);
type Call = { url: string; init: RequestInit };

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function input(overrides: Partial<GenerateVideoInput> = {}): GenerateVideoInput {
  return {
    model: MAGI2_MODEL,
    prompt: 'Image 1 is the product. Create a natural UGC scene.',
    referenceImages: [{ id: 'image-1', mime: 'image/png', data: PNG_1PX }],
    durationSec: 8,
    aspectRatio: '9:16',
    resolution: '1080p',
    ...overrides,
  };
}

function backend(
  opts: {
    statuses?: unknown[];
    submitStatus?: number;
    submitBody?: unknown;
    pollStatus?: number;
    downloadStatus?: number;
  } = {},
) {
  const calls: Call[] = [];
  const statuses = [
    ...(opts.statuses ?? [
      {
        id: 'gen-1',
        status: 'succeeded',
        data: [{ url: 'https://media.example/video.mp4' }],
        usage: { cost: 0.712 },
      },
    ]),
  ];
  const fetchImpl = (async (url: string, init: RequestInit = {}) => {
    calls.push({ url: String(url), init });
    if (url === `${TEIN_API_BASE}/v1/generate`) {
      if (opts.submitStatus) {
        return jsonResponse(
          opts.submitBody ?? { error: { code: 'server_error', message: 'failed' } },
          opts.submitStatus,
        );
      }
      return jsonResponse({ id: 'gen-1', status: 'queued' }, 202);
    }
    if (url === `${TEIN_API_BASE}/v1/jobs/gen-1`) {
      if (opts.pollStatus) {
        return jsonResponse({ error: { code: 'server_error', message: 'poll failed' } }, opts.pollStatus);
      }
      const next = statuses.length > 1 ? statuses.shift() : statuses[0];
      return jsonResponse(next);
    }
    if (url === 'https://media.example/video.mp4') {
      return new Response(Buffer.from([0, 1, 2, 3]), { status: opts.downloadStatus ?? 200 });
    }
    return jsonResponse({ error: { code: 'unexpected', message: String(url) } }, 500);
  }) as unknown as typeof fetch;
  return { fetchImpl, calls };
}

function provider(fetchImpl: typeof fetch, env: NodeJS.ProcessEnv = ENV, timeoutMs = 10_000) {
  return new TeinVideoProvider({
    env,
    fetch: fetchImpl,
    pollIntervalMs: 0,
    timeoutMs,
    probe: async () => ({ hasVideo: true, durationSec: 8, width: 1080, height: 1920 }),
  });
}

describe('TeinVideoProvider model and config', () => {
  it('documents the Tein rate limits with their source (T-921)', () => {
    const [info] = provider(backend().fetchImpl).models();
    expect(info?.limits).toMatchObject({
      concurrency: 10,
      perMin: 60,
      scope: 'account',
      verified: true,
      sourceUrl: 'https://tein.ai/docs',
    });
  });

  it('publishes valid MAGI-2 metadata and follows TEIN_API_KEY', () => {
    const p = provider(backend().fetchImpl);
    expect(p.models()).toHaveLength(1);
    expect(VideoModelInfoSchema.safeParse(p.models()[0]).success).toBe(true);
    expect(p.models()[0]).toMatchObject({
      provider: 'tein',
      model: 'magi-2',
      available: true,
      prompt: { maxChars: 15_000 },
      output: { resolutions: ['720p', '1080p', '1080p-uhd'] },
    });
    expect(p.isConfigured()).toBe(true);
    expect(provider(backend().fetchImpl, {}).isConfigured()).toBe(false);
  });
});

describe('TeinVideoProvider request flow', () => {
  it('submits base64 references, polls once, downloads immediately and returns cost', async () => {
    const { fetchImpl, calls } = backend();
    const result = await provider(fetchImpl).generate(input());
    const submit = calls[0]!;
    expect(submit.url).toBe(`${TEIN_API_BASE}/v1/generate`);
    expect((submit.init.headers as Record<string, string>).authorization).toBe('Bearer secret');
    const body = JSON.parse(String(submit.init.body));
    expect(body).toMatchObject({
      model: 'magi-2',
      mode: 'multi_reference',
      duration: 8,
      resolution: '1080p',
      aspect_ratio: '9:16',
      generate_audio: true,
    });
    expect(body.images).toHaveLength(1);
    expect(body.images[0]).toMatch(/^data:image\/jpeg;base64,/);
    expect(calls.map((call) => call.url)).toEqual([
      `${TEIN_API_BASE}/v1/generate`,
      `${TEIN_API_BASE}/v1/jobs/gen-1`,
      'https://media.example/video.mp4',
    ]);
    expect(result).toMatchObject({
      mime: 'video/mp4',
      durationSec: 8,
      providerJobId: 'gen-1',
      providerCost: { amount: 0.712, currency: 'USD' },
    });
  });

  it('compresses large noisy references so the JSON body stays under the Tein limit', async () => {
    const noisy = await sharp({
      create: {
        width: 2400,
        height: 2400,
        channels: 3,
        background: '#808080',
        noise: { type: 'gaussian', mean: 128, sigma: 70 },
      },
    })
      .png()
      .toBuffer();
    const { fetchImpl, calls } = backend();
    await provider(fetchImpl).generate(
      input({
        referenceImages: Array.from({ length: 6 }, (_, index) => ({
          id: `n${index}`,
          mime: 'image/png',
          data: noisy,
        })),
      }),
    );
    expect(String(calls[0]!.init.body).length).toBeLessThanOrEqual(TEIN_MAX_BODY_BYTES);
  }, 60_000);

  it('maps a 413 body-too-large response to non-retryable invalid params', async () => {
    const error = await provider(
      backend({ submitStatus: 413, submitBody: { message: 'Request Entity Too Large' } }).fetchImpl,
    )
      .generate(input())
      .catch((caught: unknown) => caught);
    expect(isProviderError(error) && error.code === 'INVALID_PARAMS' && !error.retryable).toBe(true);
  });

  it('uses text_to_video and omits images when there are no references', async () => {
    const { fetchImpl, calls } = backend();
    await provider(fetchImpl).generate(input({ referenceImages: [] }));
    const body = JSON.parse(String(calls[0]!.init.body));
    expect(body.mode).toBe('text_to_video');
    expect(body).not.toHaveProperty('images');
  });

  it('does not expose estimated running cost', async () => {
    const { fetchImpl } = backend({
      statuses: [
        { id: 'gen-1', status: 'running', usage: { cost: 0.7, estimated: true } },
        {
          id: 'gen-1', status: 'succeeded', data: [{ url: 'https://media.example/video.mp4' }],
          usage: { cost: 0.72, estimated: true },
        },
      ],
    });
    const result = await provider(fetchImpl).generate(input());
    expect(result.providerCost ?? null).toBeNull();
  });

  it('validates paid request parameters before HTTP', async () => {
    const { fetchImpl, calls } = backend();
    const cases = [
      input({ model: 'other' }),
      input({ prompt: '' }),
      input({ prompt: 'x'.repeat(15_001) }),
      input({ durationSec: 3 }),
      input({ resolution: '4k' }),
      input({ resolution: '720p', durationSec: 16 }),
      input({
        resolution: '720p',
        referenceImages: Array.from({ length: 10 }, (_, index) => ({
          id: String(index), mime: 'image/png', data: PNG_1PX,
        })),
      }),
    ];
    for (const value of cases) {
      const error = await provider(fetchImpl).generate(value).catch((caught: unknown) => caught);
      expect(isProviderError(error) && error.code === 'INVALID_PARAMS' && !error.retryable).toBe(true);
    }
    expect(calls).toHaveLength(0);
  });

  it('maps 401 to provider error, 422 validation to invalid params, and 5xx to retryable', async () => {
    const cases = [
      [401, 'invalid_api_key', 'PROVIDER_ERROR', false],
      [422, 'invalid_params', 'INVALID_PARAMS', false],
      [422, 'file_not_accepted', 'INVALID_PARAMS', false],
      [500, 'server_error', 'PROVIDER_ERROR', true],
    ] as const;
    for (const [status, code, expectedCode, retryable] of cases) {
      const error = await provider(
        backend({ submitStatus: status, submitBody: { error: { code, message: 'bad' } } }).fetchImpl,
      )
        .generate(input())
        .catch((caught: unknown) => caught);
      expect(
        isProviderError(error) && error.code === expectedCode && error.retryable === retryable,
        `${status}/${code}`,
      ).toBe(true);
    }
  });

  it('retries temporary poll errors against the same job without another paid submit', async () => {
    const { fetchImpl: baseFetch, calls } = backend();
    let pollCalls = 0;
    const fetchImpl = (async (url: string, init?: RequestInit) => {
      if (String(url) === `${TEIN_API_BASE}/v1/jobs/gen-1` && pollCalls++ === 0) {
        calls.push({ url: String(url), init: init ?? {} });
        return jsonResponse({ error: { code: 'server_error', message: 'poll failed' } }, 503);
      }
      return baseFetch(url, init);
    }) as typeof fetch;
    const result = await provider(fetchImpl).generate(input());
    expect(result.providerJobId).toBe('gen-1');
    expect(calls.filter((call) => call.url === `${TEIN_API_BASE}/v1/generate`)).toHaveLength(1);
    expect(calls.filter((call) => call.url === `${TEIN_API_BASE}/v1/jobs/gen-1`)).toHaveLength(2);
  });

  it('a 429 on the submit is a deferrable rate limit (nothing accepted) and carries Retry-After', async () => {
    for (const code of ['concurrency_limit_exceeded', 'rate_limited']) {
      const { calls } = backend();
      const fetchImpl = (async (url: string, init?: RequestInit) => {
        calls.push({ url: String(url), init: init ?? {} });
        return new Response(JSON.stringify({ error: { code, message: 'slots busy' } }), {
          status: 429,
          headers: { 'content-type': 'application/json', 'retry-after': '12' },
        });
      }) as unknown as typeof fetch;
      const err = await provider(fetchImpl).generate(input()).catch((e: unknown) => e);
      expect(isProviderError(err) && err.retryable && err.rateLimit?.retryAfterMs === 12_000, code).toBe(true);
      expect(calls.filter((c) => c.url.endsWith('/v1/generate'))).toHaveLength(1);
    }
  });

  it('a 429 without Retry-After still defers (retryAfterMs null)', async () => {
    const err = await provider(backend({ submitStatus: 429 }).fetchImpl).generate(input()).catch((e: unknown) => e);
    expect(isProviderError(err) && err.rateLimit !== undefined && err.rateLimit.retryAfterMs === null).toBe(true);
  });

  it('a 429 while polling an accepted job is NOT a deferral (never resubmits; re-polls the same job)', async () => {
    const { fetchImpl: baseFetch, calls } = backend();
    let polled = 0;
    const fetchImpl = (async (url: string, init?: RequestInit) => {
      if (String(url) === `${TEIN_API_BASE}/v1/jobs/gen-1` && polled++ === 0) {
        return new Response('{}', { status: 429, headers: { 'retry-after': '5' } });
      }
      return baseFetch(url, init);
    }) as typeof fetch;
    const result = await provider(fetchImpl).generate(input());
    expect(result.providerJobId).toBe('gen-1');
    expect(calls.filter((c) => c.url === `${TEIN_API_BASE}/v1/generate`)).toHaveLength(1);
  });

  it('poll timeout is non-retryable and never resubmits', async () => {
    const { fetchImpl, calls } = backend({ statuses: [{ id: 'gen-1', status: 'running' }] });
    const error = await provider(fetchImpl, ENV, 20)
      .generate(input())
      .catch((caught: unknown) => caught);
    expect(isProviderError(error) && error.code === 'TIMEOUT' && !error.retryable).toBe(true);
    expect(String((error as Error).message)).toContain('gen-1');
    expect(calls.filter((call) => call.url === `${TEIN_API_BASE}/v1/generate`)).toHaveLength(1);
  });

  it('maps terminal failed and expired as non-retryable after paid submit', async () => {
    const failed = await provider(
      backend({ statuses: [{ id: 'gen-1', status: 'failed', error: { message: 'blocked' } }] }).fetchImpl,
    )
      .generate(input())
      .catch((caught: unknown) => caught);
    expect(isProviderError(failed) && !failed.retryable && /blocked/.test(failed.message)).toBe(true);

    const expired = await provider(
      backend({ statuses: [{ id: 'gen-1', status: 'expired' }] }).fetchImpl,
    )
      .generate(input())
      .catch((caught: unknown) => caught);
    expect(isProviderError(expired) && expired.code === 'TIMEOUT' && !expired.retryable).toBe(true);
  });
});
