// Unit tests for the shared Higgsfield adapter (Wan 3 + Happy Wan). All HTTP is mocked; no paid calls.
import { Buffer } from 'node:buffer';
import { describe, expect, it } from 'vitest';
import { VideoModelInfoSchema } from '@ugc/core';
import { isProviderError } from './errors.js';
import {
  HAPPY_WAN_MODEL,
  HIGGSFIELD_API_BASE,
  HIGGSFIELD_MODEL,
  HiggsfieldVideoProvider,
  resolveHiggsfieldCredentials,
} from './higgsfield.js';
import type { GenerateVideoInput } from './types.js';

const ENV = { HIGGSFIELD_API_KEY: 'key-id', HIGGSFIELD_SECRET: 'key-secret' };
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

function baseInput(overrides: Partial<GenerateVideoInput> = {}): GenerateVideoInput {
  return {
    model: HIGGSFIELD_MODEL,
    prompt: 'Image 1: product. Warm UGC scene.',
    referenceImages: [{ id: 'img-1', mime: 'image/jpeg', data: PNG_1PX }],
    durationSec: 8,
    aspectRatio: '9:16',
    ...overrides,
  };
}

function backend(
  opts: {
    statuses?: unknown[];
    submitStatus?: number;
    putStatus?: number;
    downloadStatus?: number;
  } = {},
) {
  const calls: Call[] = [];
  let uploads = 0;
  const statuses = [
    ...(opts.statuses ?? [{ status: 'completed', video: { url: 'https://cdn.example/v.mp4' } }]),
  ];
  const fetchImpl = (async (url: string, init: RequestInit = {}) => {
    calls.push({ url: String(url), init });
    const u = String(url);
    if (u === `${HIGGSFIELD_API_BASE}/files/generate-upload-url`) {
      uploads += 1;
      return jsonResponse({
        public_url: `https://s3.example/public/${uploads}.jpg`,
        upload_url: `https://s3.example/signed/${uploads}`,
        upload_headers: { 'content-type': 'image/jpeg', 'x-amz-signature': 'sig' },
      });
    }
    if (u.startsWith('https://s3.example/signed/')) {
      return new Response('', { status: opts.putStatus ?? 200 });
    }
    if (u === `${HIGGSFIELD_API_BASE}/${HIGGSFIELD_MODEL}` || u === `${HIGGSFIELD_API_BASE}/${HAPPY_WAN_MODEL}`) {
      if (opts.submitStatus) return jsonResponse({ detail: 'bad request' }, opts.submitStatus);
      return jsonResponse({
        status: 'queued',
        request_id: 'req-1',
        status_url: `${HIGGSFIELD_API_BASE}/requests/req-1/status`,
        cancel_url: `${HIGGSFIELD_API_BASE}/requests/req-1/cancel`,
      });
    }
    if (u === `${HIGGSFIELD_API_BASE}/requests/req-1/status`) {
      const next = statuses.length > 1 ? statuses.shift() : statuses[0];
      return jsonResponse({ request_id: 'req-1', ...(next as object) });
    }
    if (u === 'https://cdn.example/v.mp4') {
      return new Response(Buffer.from([0, 1, 2, 3]), { status: opts.downloadStatus ?? 200 });
    }
    return jsonResponse({ error: `unexpected ${u}` }, 500);
  }) as unknown as typeof fetch;
  return { fetchImpl, calls };
}

function provider(fetchImpl: typeof fetch, env: NodeJS.ProcessEnv = ENV, timeoutMs = 10_000) {
  return new HiggsfieldVideoProvider({
    env,
    fetch: fetchImpl,
    pollIntervalMs: 0,
    timeoutMs,
    // The mocked payloads are not real mp4s; ffprobe availability differs per machine.
    probe: async () => null,
  });
}

describe('resolveHiggsfieldCredentials', () => {
  it('accepts split keys and combined KEY_ID:KEY_SECRET in either var', () => {
    expect(resolveHiggsfieldCredentials(ENV)).toEqual({ keyId: 'key-id', keySecret: 'key-secret' });
    expect(resolveHiggsfieldCredentials({ HIGGSFIELD_API_KEY: 'id:secret' })).toEqual({
      keyId: 'id',
      keySecret: 'secret',
    });
    expect(resolveHiggsfieldCredentials({ HIGGSFIELD_SECRET: 'id:secret' })).toEqual({
      keyId: 'id',
      keySecret: 'secret',
    });
  });

  it('incomplete/malformed -> null (never throws)', () => {
    expect(resolveHiggsfieldCredentials({})).toBeNull();
    expect(resolveHiggsfieldCredentials({ HIGGSFIELD_API_KEY: 'only-id' })).toBeNull();
    expect(resolveHiggsfieldCredentials({ HIGGSFIELD_API_KEY: 'a:b:c' })).toBeNull();
  });
});

describe('HiggsfieldVideoProvider model descriptors', () => {
  it('publishes Wan 3 and Happy Wan complete metadata that validates against the schema', () => {
    const models = provider(backend().fetchImpl).models();
    expect(models.map((m) => m.model)).toEqual([HIGGSFIELD_MODEL, HAPPY_WAN_MODEL]);
    expect(models.every((m) => VideoModelInfoSchema.safeParse(m).success)).toBe(true);
    expect(models[0]).toMatchObject({
      label: 'Wan 3 reference-to-video',
      durations: { min: 2, max: 30 },
      aspectRatios: ['9:16', '16:9'],
      minRefImages: 1,
      maxRefImages: 6,
      prompt: { minChars: null, maxChars: null },
      output: { resolutions: ['480p', '720p', '1080p'], fps: null, maxOutputs: null },
      pricing: { provider: { formula: null, rates: null } },
    });
    expect(models[1]).toMatchObject({
      prompt: { minChars: 1, maxChars: 25_000 },
      durations: { min: 2, max: 45 },
      maxRefImages: 50,
      inputs: { videos: { maxCount: 10, totalMaxDurationSec: 45 } },
      pricing: {
        provider: { formula: '(inputVideoSeconds + outputVideoSeconds) * rateByResolution' },
      },
    });
  });

  it('constructor never throws; isConfigured() follows env', () => {
    expect(() => new HiggsfieldVideoProvider({ env: {} })).not.toThrow();
    expect(new HiggsfieldVideoProvider({ env: {} }).isConfigured()).toBe(false);
    expect(provider(backend().fetchImpl).isConfigured()).toBe(true);
  });
});

describe('HiggsfieldVideoProvider request flow', () => {
  it.each([
    [HIGGSFIELD_MODEL, '720p', undefined],
    [HAPPY_WAN_MODEL, '1080p', 'omni_reference'],
  ] as const)('uploads, submits, polls and downloads %s', async (model, resolution, mode) => {
    const { fetchImpl, calls } = backend({
      statuses: [
        { status: 'in_progress' },
        { status: 'completed', video: { url: 'https://cdn.example/v.mp4' } },
      ],
    });
    const out = await provider(fetchImpl).generate(
      baseInput({
        model,
        referenceImages: [
          { id: 'a', mime: 'image/jpeg', data: PNG_1PX },
          { id: 'b', mime: 'image/png', data: PNG_1PX },
        ],
      }),
    );

    const uploadCalls = calls.filter((c) => c.url === `${HIGGSFIELD_API_BASE}/files/generate-upload-url`);
    expect(uploadCalls).toHaveLength(2);
    expect((uploadCalls[0]?.init.headers as Record<string, string>)['hf-api-key']).toBe('key-id');
    expect((uploadCalls[0]?.init.headers as Record<string, string>)['hf-secret']).toBe('key-secret');

    const submit = calls.find((c) => c.url === `${HIGGSFIELD_API_BASE}/${model}`)!;
    expect((submit.init.headers as Record<string, string>).authorization).toBe(
      'Key key-id:key-secret',
    );
    expect(JSON.parse(String(submit.init.body))).toEqual({
      prompt: 'Image 1: product. Warm UGC scene.',
      duration: 8,
      resolution,
      aspect_ratio: '9:16',
      generate_audio: true,
      ...(mode ? { mode } : {}),
      image_urls: ['https://s3.example/public/1.jpg', 'https://s3.example/public/2.jpg'],
    });
    expect(calls.filter((c) => c.url.endsWith('/status'))).toHaveLength(2);
    expect(out).toMatchObject({ mime: 'video/mp4', providerJobId: 'req-1' });
    expect(out.data).toHaveLength(4);
  });

  it.each([
    [HIGGSFIELD_MODEL, '1080p'],
    [HAPPY_WAN_MODEL, '480p'],
  ] as const)('sends the requested resolution to %s', async (model, resolution) => {
    const { fetchImpl, calls } = backend();
    await provider(fetchImpl).generate(baseInput({ model, resolution }));
    const submit = calls.find((c) => c.url === `${HIGGSFIELD_API_BASE}/${model}`)!;
    expect(JSON.parse(String(submit.init.body)).resolution).toBe(resolution);
  });

  it('rejects an unsupported resolution before any upload or submit', async () => {
    const { fetchImpl, calls } = backend();
    const err = await provider(fetchImpl)
      .generate(baseInput({ resolution: '4k' }))
      .catch((value: unknown) => value);
    expect(isProviderError(err) && err.code === 'INVALID_PARAMS' && !err.retryable).toBe(true);
    expect(calls).toHaveLength(0);
  });

  it('does not report a provider cost (not exposed by the Higgsfield API)', async () => {
    const out = await provider(backend().fetchImpl).generate(baseInput());
    expect(out.providerCost ?? null).toBeNull();
  });

  it('validates before any upload or paid submit', async () => {
    const { fetchImpl, calls } = backend();
    const p = provider(fetchImpl);
    const cases: GenerateVideoInput[] = [
      baseInput({ model: 'other' }),
      baseInput({ model: HIGGSFIELD_MODEL, durationSec: 1 }),
      baseInput({ model: HIGGSFIELD_MODEL, durationSec: 31 }),
      baseInput({ model: HIGGSFIELD_MODEL, durationSec: 4.5 }),
      baseInput({ model: HIGGSFIELD_MODEL, aspectRatio: '1:1' as never }),
      baseInput({ model: HIGGSFIELD_MODEL, referenceImages: [] }),
      baseInput({ model: HIGGSFIELD_MODEL, prompt: '  ' }),
      baseInput({ model: HAPPY_WAN_MODEL, durationSec: 1 }),
      baseInput({ model: HAPPY_WAN_MODEL, durationSec: 46 }),
      baseInput({ model: HAPPY_WAN_MODEL, prompt: 'x'.repeat(25_001) }),
      baseInput({ model: HAPPY_WAN_MODEL, referenceImages: [] }),
    ];
    for (const input of cases) {
      const err = await p.generate(input).catch((value: unknown) => value);
      expect(isProviderError(err) && err.code === 'INVALID_PARAMS' && !err.retryable).toBe(true);
    }
    expect(calls).toHaveLength(0);
  });

  it('not configured -> non-retryable ProviderError', async () => {
    const err = await provider(backend().fetchImpl, {})
      .generate(baseInput())
      .catch((value: unknown) => value);
    expect(isProviderError(err) && !err.retryable).toBe(true);
  });

  it('HTTP 401/400/422 non-retryable, 429/5xx retryable (submit)', async () => {
    for (const [status, retryable] of [
      [400, false],
      [401, false],
      [422, false],
      [429, true],
      [500, true],
    ] as const) {
      const err = await provider(backend({ submitStatus: status }).fetchImpl)
        .generate(baseInput({ model: HAPPY_WAN_MODEL }))
        .catch((value: unknown) => value);
      expect(isProviderError(err) && err.retryable === retryable, `status ${status}`).toBe(true);
    }
  });

  it('429 on the submit is a deferrable rate limit; 429 on the status poll is not (T-921)', async () => {
    const submit = await provider(backend({ submitStatus: 429 }).fetchImpl)
      .generate(baseInput({ model: HAPPY_WAN_MODEL }))
      .catch((value: unknown) => value);
    expect(isProviderError(submit) && submit.retryable && submit.rateLimit !== undefined).toBe(true);
    const other = await provider(backend({ submitStatus: 500 }).fetchImpl)
      .generate(baseInput({ model: HAPPY_WAN_MODEL }))
      .catch((value: unknown) => value);
    expect(isProviderError(other) && other.rateLimit === undefined).toBe(true);
  });

  it('failed/nsfw/canceled are non-retryable; out of credit has a clear message', async () => {
    const failed = await provider(
      backend({ statuses: [{ status: 'failed', error: 'render failed' }] }).fetchImpl,
    )
      .generate(baseInput({ model: HAPPY_WAN_MODEL }))
      .catch((value: unknown) => value);
    expect(
      isProviderError(failed) && !failed.retryable && /render failed/.test(failed.message),
    ).toBe(true);

    const nsfw = await provider(backend({ statuses: [{ status: 'nsfw' }] }).fetchImpl)
      .generate(baseInput())
      .catch((value: unknown) => value);
    expect(isProviderError(nsfw) && !nsfw.retryable && /nsfw/.test(nsfw.message)).toBe(true);

    const canceled = await provider(backend({ statuses: [{ status: 'canceled' }] }).fetchImpl)
      .generate(baseInput())
      .catch((value: unknown) => value);
    expect(isProviderError(canceled) && !canceled.retryable).toBe(true);

    const credit = await provider(
      backend({ statuses: [{ status: 'failed', error: 'Your credit balance is too low' }] })
        .fetchImpl,
    )
      .generate(baseInput())
      .catch((value: unknown) => value);
    expect(isProviderError(credit) && !credit.retryable && /out of credit/.test(credit.message)).toBe(
      true,
    );
  });

  it('upload PUT failure retryable on 5xx, not on 4xx', async () => {
    const err503 = await provider(backend({ putStatus: 503 }).fetchImpl)
      .generate(baseInput())
      .catch((value: unknown) => value);
    expect(isProviderError(err503) && err503.retryable).toBe(true);
    const err403 = await provider(backend({ putStatus: 403 }).fetchImpl)
      .generate(baseInput())
      .catch((value: unknown) => value);
    expect(isProviderError(err403) && !err403.retryable).toBe(true);
  });

  it('poll deadline -> retryable TIMEOUT; missing url / failed download retryable', async () => {
    const timeout = await provider(
      backend({ statuses: [{ status: 'in_progress' }] }).fetchImpl,
      ENV,
      30,
    )
      .generate(baseInput())
      .catch((value: unknown) => value);
    expect(isProviderError(timeout) && timeout.code === 'TIMEOUT' && timeout.retryable).toBe(true);

    const noUrl = await provider(
      backend({ statuses: [{ status: 'completed', video: {} }] }).fetchImpl,
    )
      .generate(baseInput())
      .catch((value: unknown) => value);
    expect(isProviderError(noUrl) && noUrl.retryable).toBe(true);

    const download = await provider(backend({ downloadStatus: 503 }).fetchImpl)
      .generate(baseInput({ model: HAPPY_WAN_MODEL }))
      .catch((value: unknown) => value);
    expect(isProviderError(download) && download.retryable).toBe(true);
  });

  it('respects AbortSignal during polling', async () => {
    const controller = new AbortController();
    let polls = 0;
    const { fetchImpl } = backend({ statuses: [{ status: 'in_progress' }] });
    const wrapped = (async (url: string, init: RequestInit = {}) => {
      if (String(url).endsWith('/status')) {
        polls += 1;
        if (polls >= 2) controller.abort();
      }
      return fetchImpl(url, init);
    }) as unknown as typeof fetch;
    const err = await provider(wrapped)
      .generate(baseInput({ signal: controller.signal }))
      .catch((value: unknown) => value);
    expect(isProviderError(err) && err.code === 'TIMEOUT' && err.retryable).toBe(true);
  });
});

describe('Happy Wan with many reference images (T-944)', () => {
  const images = (n: number) =>
    Array.from({ length: n }, (_, i) => ({ id: `img-${i + 1}`, mime: 'image/jpeg', data: PNG_1PX }));

  it('uploads and sends all 14 images, in order', async () => {
    const { fetchImpl, calls } = backend();
    await provider(fetchImpl).generate(baseInput({ model: HAPPY_WAN_MODEL, referenceImages: images(14) }));
    expect(calls.filter((c) => c.url.endsWith('/files/generate-upload-url'))).toHaveLength(14);
    expect(calls.filter((c) => c.init.method === 'PUT')).toHaveLength(14);
    const submit = calls.find((c) => c.url === `${HIGGSFIELD_API_BASE}/${HAPPY_WAN_MODEL}`)!;
    expect(JSON.parse(String(submit.init.body)).image_urls).toEqual(
      Array.from({ length: 14 }, (_, i) => `https://s3.example/public/${i + 1}.jpg`),
    );
  });

  it('keeps the lower limit of Wan 3', async () => {
    const { fetchImpl, calls } = backend();
    await expect(provider(fetchImpl).generate(baseInput({ referenceImages: images(7) }))).rejects.toThrow('1-6');
    expect(calls).toHaveLength(0);
  });
});
