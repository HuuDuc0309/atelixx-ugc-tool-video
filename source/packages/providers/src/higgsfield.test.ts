// Unit tests for the Higgsfield Wan 3 adapter. All HTTP is mocked (fetch injected); no real calls.
import { Buffer } from 'node:buffer';
import { describe, expect, it } from 'vitest';
import { isProviderError } from './errors.js';
import {
  HIGGSFIELD_API_BASE,
  HIGGSFIELD_MODEL,
  HiggsfieldVideoProvider,
  resolveHiggsfieldCredentials,
} from './higgsfield.js';
import type { GenerateVideoInput } from './types.js';

const ENV = {
  HIGGSFIELD_API_KEY: 'key-id',
  HIGGSFIELD_SECRET: 'key-secret',
} satisfies NodeJS.ProcessEnv;
const SUBMIT_URL = `${HIGGSFIELD_API_BASE}/${HIGGSFIELD_MODEL}`;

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
    prompt: 'Image 1: store counter. A warm UGC scene.',
    referenceImages: [{ id: 'img-1', mime: 'image/jpeg', data: PNG_1PX }],
    durationSec: 8,
    aspectRatio: '9:16',
    ...overrides,
  };
}

/**
 * Fake Higgsfield backend. `uploads` = how many image uploads to serve, `statuses` = poll sequence
 * (default: completed on the first poll). Records every call.
 */
function backend(
  opts: {
    statuses?: unknown[];
    videoBytes?: Buffer;
    uploadUrlFailStatus?: number;
    putFailStatus?: number;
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
      if (opts.uploadUrlFailStatus)
        return jsonResponse({ detail: 'nope' }, opts.uploadUrlFailStatus);
      uploads += 1;
      return jsonResponse({
        public_url: `https://s3.example/public/${uploads}.jpg`,
        upload_url: `https://s3.example/signed?n=${uploads}`,
        upload_headers: { 'content-type': 'image/jpeg', 'x-amz-signature': 'sig' },
      });
    }
    if (u.startsWith('https://s3.example/signed')) {
      return opts.putFailStatus
        ? new Response('', { status: opts.putFailStatus })
        : new Response('', { status: 200 });
    }
    if (u === SUBMIT_URL) {
      return jsonResponse({
        status: 'queued',
        request_id: 'req-1',
        status_url: 'x',
        cancel_url: 'y',
      });
    }
    if (u === `${HIGGSFIELD_API_BASE}/requests/req-1/status`) {
      const next = statuses.length > 1 ? statuses.shift() : statuses[0];
      return jsonResponse({ request_id: 'req-1', ...(next as object) });
    }
    if (u === 'https://cdn.example/v.mp4') {
      return new Response(opts.videoBytes ?? Buffer.from([0, 1, 2, 3]), { status: 200 });
    }
    return jsonResponse({ error: `unexpected url ${u}` }, 500);
  }) as unknown as typeof fetch;
  return { fetchImpl, calls };
}

function newProvider(
  env: NodeJS.ProcessEnv,
  fetchImpl: typeof fetch,
  overrides: Partial<ConstructorParameters<typeof HiggsfieldVideoProvider>[0]> = {},
): HiggsfieldVideoProvider {
  return new HiggsfieldVideoProvider({
    env,
    fetch: fetchImpl,
    pollIntervalMs: 0,
    timeoutMs: 10_000,
    // The mocked payloads are not real mp4s; ffprobe availability differs per machine.
    probe: async () => null,
    ...overrides,
  });
}

describe('resolveHiggsfieldCredentials', () => {
  it('accepts split keys and combined KEY_ID:KEY_SECRET in either var', () => {
    expect(resolveHiggsfieldCredentials(ENV)).toEqual({ keyId: 'key-id', keySecret: 'key-secret' });
    expect(resolveHiggsfieldCredentials({ HIGGSFIELD_API_KEY: 'id:sec' })).toEqual({
      keyId: 'id',
      keySecret: 'sec',
    });
    expect(resolveHiggsfieldCredentials({ HIGGSFIELD_SECRET: 'id:sec' })).toEqual({
      keyId: 'id',
      keySecret: 'sec',
    });
    expect(
      resolveHiggsfieldCredentials({ HIGGSFIELD_API_KEY: 'id:sec', HIGGSFIELD_SECRET: 'x' }),
    ).toEqual({
      keyId: 'id:sec',
      keySecret: 'x',
    });
  });

  it('incomplete/malformed -> null (never throws)', () => {
    expect(resolveHiggsfieldCredentials({})).toBeNull();
    expect(resolveHiggsfieldCredentials({ HIGGSFIELD_API_KEY: 'only-id' })).toBeNull();
    expect(resolveHiggsfieldCredentials({ HIGGSFIELD_API_KEY: 'a:b:c' })).toBeNull();
  });
});

describe('HiggsfieldVideoProvider', () => {
  it('models() declares Wan 3 limits and they validate against the zod schema', async () => {
    const { VideoModelInfoSchema } = await import('@ugc/core');
    const models = newProvider(ENV, backend().fetchImpl).models();
    expect(models).toEqual([
      {
        provider: 'higgsfield',
        model: 'alibaba/wan-3.0/reference-to-video',
        label: 'Wan 3 reference-to-video',
        durations: { min: 2, max: 30 },
        aspectRatios: ['9:16', '16:9'],
        maxRefImages: 6,
        minRefImages: 1,
      },
    ]);
    expect(VideoModelInfoSchema.safeParse(models[0]).success).toBe(true);
  });

  it('constructor never throws; isConfigured() follows env', () => {
    expect(() => new HiggsfieldVideoProvider({ env: {} })).not.toThrow();
    expect(new HiggsfieldVideoProvider({ env: {} }).isConfigured()).toBe(false);
    expect(newProvider(ENV, backend().fetchImpl).isConfigured()).toBe(true);
  });

  it('generate: uploads each image, submits image_urls in order, polls, downloads the video', async () => {
    const { fetchImpl, calls } = backend({
      statuses: [
        { status: 'in_progress' },
        { status: 'completed', video: { url: 'https://cdn.example/v.mp4' } },
      ],
    });
    const provider = newProvider(ENV, fetchImpl);
    const out = await provider.generate(
      baseInput({
        referenceImages: [
          { id: 'a', mime: 'image/jpeg', data: PNG_1PX },
          { id: 'b', mime: 'image/png', data: PNG_1PX },
        ],
      }),
    );

    // Two upload-URL requests (parallel, so only count them).
    const uploadUrlCalls = calls.filter(
      (c) => c.url === `${HIGGSFIELD_API_BASE}/files/generate-upload-url`,
    );
    expect(uploadUrlCalls).toHaveLength(2);
    expect((uploadUrlCalls[0]?.init.headers as Record<string, string>)['hf-api-key']).toBe(
      'key-id',
    );
    expect((uploadUrlCalls[0]?.init.headers as Record<string, string>)['hf-secret']).toBe(
      'key-secret',
    );
    expect(JSON.parse(String(uploadUrlCalls[0]?.init.body))).toEqual({
      content_type: 'image/jpeg',
    });

    const puts = calls.filter((c) => c.url.startsWith('https://s3.example/signed'));
    expect(puts).toHaveLength(2);
    expect((puts[0]?.init.headers as Record<string, string>)['x-amz-signature']).toBe('sig');

    const submit = calls.find((c) => c.url === SUBMIT_URL);
    expect((submit?.init.headers as Record<string, string>).authorization).toBe(
      'Key key-id:key-secret',
    );
    const body = JSON.parse(String(submit?.init.body)) as Record<string, unknown>;
    expect(body).toEqual({
      prompt: 'Image 1: store counter. A warm UGC scene.',
      duration: 8,
      resolution: '720p',
      aspect_ratio: '9:16',
      generate_audio: false,
      image_urls: ['https://s3.example/public/1.jpg', 'https://s3.example/public/2.jpg'],
    });

    const polls = calls.filter((c) => c.url === `${HIGGSFIELD_API_BASE}/requests/req-1/status`);
    // First poll runs after the initial `queued` response, second after `in_progress`.
    expect(polls).toHaveLength(2);
    expect(out.mime).toBe('video/mp4');
    expect(out.providerJobId).toBe('req-1');
    expect(out.data.length).toBe(4);
  });

  it('validation: unknown model, duration/aspect/ref count/prompt too long -> non-retryable, no HTTP', async () => {
    const { fetchImpl, calls } = backend();
    const provider = newProvider(ENV, fetchImpl);
    const cases: GenerateVideoInput[] = [
      baseInput({ model: 'other' }),
      baseInput({ durationSec: 1 }),
      baseInput({ durationSec: 31 }),
      baseInput({ durationSec: 4.5 }),
      baseInput({ aspectRatio: '1:1' as never }),
      baseInput({ referenceImages: [] }),
      baseInput({ prompt: 'x'.repeat(20_001) }),
      baseInput({ prompt: '  ' }),
    ];
    for (const input of cases) {
      const err = await provider.generate(input).catch((e: unknown) => e);
      expect(isProviderError(err) && err.code === 'INVALID_PARAMS' && !err.retryable).toBe(true);
    }
    expect(calls).toHaveLength(0);
  });

  it('not configured -> non-retryable ProviderError', async () => {
    const provider = newProvider({}, backend().fetchImpl);
    const err = await provider.generate(baseInput()).catch((e: unknown) => e);
    expect(isProviderError(err) && !err.retryable).toBe(true);
  });

  it('HTTP 401/400 non-retryable, 429/5xx retryable (submit)', async () => {
    for (const [status, retryable] of [
      [401, false],
      [422, false],
      [429, true],
      [500, true],
    ] as const) {
      const fetchImpl = (async (url: string) => {
        if (String(url) === `${HIGGSFIELD_API_BASE}/files/generate-upload-url`) {
          return jsonResponse({
            public_url: 'https://s3.example/public/a.jpg',
            upload_url: 'https://s3.example/signed',
          });
        }
        if (String(url).startsWith('https://s3.example/signed'))
          return new Response('', { status: 200 });
        return jsonResponse({ detail: 'bad key' }, status);
      }) as unknown as typeof fetch;
      const err = await newProvider(ENV, fetchImpl)
        .generate(baseInput())
        .catch((e: unknown) => e);
      expect(isProviderError(err) && err.retryable === retryable, `status ${status}`).toBe(true);
    }
  });

  it('failed status -> non-retryable; nsfw -> non-retryable', async () => {
    const failed = await newProvider(
      ENV,
      backend({ statuses: [{ status: 'failed', error: 'render exploded' }] }).fetchImpl,
    )
      .generate(baseInput())
      .catch((e: unknown) => e);
    expect(
      isProviderError(failed) && !failed.retryable && failed.message.includes('render exploded'),
    ).toBe(true);

    const nsfw = await newProvider(ENV, backend({ statuses: [{ status: 'nsfw' }] }).fetchImpl)
      .generate(baseInput())
      .catch((e: unknown) => e);
    expect(isProviderError(nsfw) && !nsfw.retryable && /nsfw/.test(nsfw.message)).toBe(true);
  });

  it('out of credit -> non-retryable with a clear message', async () => {
    const err = await newProvider(
      ENV,
      backend({ statuses: [{ status: 'failed', error: 'Your credit balance is too low' }] })
        .fetchImpl,
    )
      .generate(baseInput())
      .catch((e: unknown) => e);
    expect(isProviderError(err) && !err.retryable && /out of credit/.test(err.message)).toBe(true);
  });

  it('image upload PUT failure -> retryable (5xx) / non-retryable (4xx)', async () => {
    const err503 = await newProvider(ENV, backend({ putFailStatus: 503 }).fetchImpl)
      .generate(baseInput())
      .catch((e: unknown) => e);
    expect(isProviderError(err503) && err503.retryable).toBe(true);

    const err403 = await newProvider(ENV, backend({ putFailStatus: 403 }).fetchImpl)
      .generate(baseInput())
      .catch((e: unknown) => e);
    expect(isProviderError(err403) && !err403.retryable).toBe(true);
  });

  it('poll deadline exhausted -> retryable TIMEOUT', async () => {
    const err = await newProvider(
      ENV,
      backend({ statuses: [{ status: 'in_progress' }] }).fetchImpl,
      {
        timeoutMs: 30,
      },
    )
      .generate(baseInput())
      .catch((e: unknown) => e);
    expect(isProviderError(err) && err.code === 'TIMEOUT' && err.retryable).toBe(true);
  });

  it('completed without https video url -> retryable', async () => {
    const err = await newProvider(
      ENV,
      backend({ statuses: [{ status: 'completed', video: {} }] }).fetchImpl,
    )
      .generate(baseInput())
      .catch((e: unknown) => e);
    expect(isProviderError(err) && err.retryable).toBe(true);
  });

  it('respects AbortSignal: abort during polling -> retryable TIMEOUT', async () => {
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
    const err = await newProvider(ENV, wrapped, { pollIntervalMs: 0 })
      .generate(baseInput({ signal: controller.signal }))
      .catch((e: unknown) => e);
    expect(isProviderError(err) && err.code === 'TIMEOUT' && err.retryable).toBe(true);
  });

  it('network failure on submit -> retryable ProviderError with cause', async () => {
    const { fetchImpl } = backend();
    const wrapped = (async (url: string, init: RequestInit = {}) => {
      if (String(url) === SUBMIT_URL) throw new Error('ECONNRESET');
      return fetchImpl(url, init);
    }) as unknown as typeof fetch;
    const err = await newProvider(ENV, wrapped)
      .generate(baseInput())
      .catch((e: unknown) => e);
    expect(isProviderError(err) && err.retryable && err.cause instanceof Error).toBe(true);
  });
});
