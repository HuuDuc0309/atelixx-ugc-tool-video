// All provider HTTP, downloads and video probing are mocked. No real credentials or media leave the test.
import { EventEmitter } from 'node:events';
import { Readable } from 'node:stream';
import { effectiveMaxRefImages, effectivePromptMaxChars } from '@ugc/core';
import sharp from 'sharp';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { prepareReferenceImage } from './image-prep.js';
import {
  downloadRapidStoryVideo,
  mediaUrl,
  publicAddress,
  readVideo,
} from './rapidstory-download.js';
import {
  RAPIDSTORY_API_BASE,
  RAPIDSTORY_MODEL,
  RAPIDSTORY_MODEL_INFO,
  RapidStoryVideoProvider,
  type RapidStoryVideoProviderOptions,
} from './rapidstory.js';
import type { GenerateVideoInput } from './types.js';
import { sleep } from './util.js';

const get = vi.hoisted(() => vi.fn());
vi.mock('node:https', () => ({ get }));
vi.mock('./util.js', () => ({ sleep: vi.fn(async () => {}) }));
beforeEach(() => vi.clearAllMocks());

const env = { RAPIDSTORY_API_TOKEN: 'fake-test-token' };
const first = await sharp({ create: { width: 3, height: 2, channels: 3, background: 'red' } })
  .png()
  .toBuffer();
const second = await sharp({ create: { width: 3, height: 2, channels: 3, background: 'blue' } })
  .png()
  .toBuffer();
const input: GenerateVideoInput = {
  model: RAPIDSTORY_MODEL,
  prompt: 'Image 1, then Image 2',
  referenceImages: [{ id: 'first', mime: 'image/png', data: first }],
  durationSec: 15,
  aspectRatio: '9:16',
};
const resultUrl = 'https://media.example/result.mp4?signature=secret';
const upload = (n = 1) =>
  Response.json(
    {
      object: 'upload',
      kind: 'image',
      bytes: 300,
      url: `https://media.example/photo-${n}.jpg?signed=private`,
      expires_at: '2030-01-01T00:00:00Z',
    },
    { status: 201 },
  );
const submit = () =>
  Response.json(
    {
      id: 'video_1',
      object: 'video',
      model: RAPIDSTORY_MODEL,
      status: 'queued',
      tokens_charged: 900,
    },
    { status: 202 },
  );
const success = () => Response.json({ id: 'video_1', status: 'succeeded', video_url: resultUrl });
const throttled = () =>
  Response.json(
    { code: 'too_many_inflight', error: 'busy' },
    { status: 429, headers: { 'retry-after': '9' } },
  );
const leaked = `${resultUrl} fake-test-token private-prompt`;

function adapter(responses: (Response | Error)[], options: RapidStoryVideoProviderOptions = {}) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetchImpl: typeof fetch = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    const response = responses.shift();
    if (!response || response instanceof Error) throw response ?? new Error('Unexpected HTTP call');
    return response;
  };
  const download = vi.fn(async (_url: string, _signal: AbortSignal) => Buffer.from('mock MP4'));
  const provider = new RapidStoryVideoProvider({
    env,
    fetch: fetchImpl,
    download,
    probe: async () => ({ hasVideo: true, durationSec: 14.95, width: 1080, height: 1920 }),
    ...options,
  });
  return { calls, provider, download };
}

describe('RapidStory HappyWan', () => {
  it('reports only the ordinary model and the API token requirement; metadata is isolated', () => {
    const { provider } = adapter([]);
    expect(provider.isConfigured()).toBe(true);
    expect(adapter([], { env: { RAPIDSTORY_API_TOKEN: '  ' } }).provider.isConfigured()).toBe(
      false,
    );
    expect(provider.models()).toMatchObject([
      {
        provider: 'rapidstory',
        model: 'happywan/video',
        minRefImages: 1,
        maxRefImages: 50,
        prompt: { maxChars: 50_000 },
        limits: { concurrency: 5, perMin: 10, scope: 'unknown' },
        durations: [3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 45],
        requiredEnv: [['RAPIDSTORY_API_TOKEN']],
      },
    ]);
    provider.models()[0]?.output.resolutions?.pop();
    expect(provider.models()[0]?.output.resolutions).toEqual(['480p', '720p', '1080p']);
  });

  it('uploads raw JPEGs in order, creates once, polls at 5 seconds and downloads without API headers', async () => {
    const { provider, calls, download } = adapter([
      upload(1),
      upload(2),
      submit(),
      Response.json({ status: 'queued' }),
      Response.json({ status: 'processing' }),
      success(),
    ]);
    const result = await provider.generate({
      ...input,
      referenceImages: [
        ...input.referenceImages,
        { id: 'fixed:second', mime: 'image/png', data: second },
      ],
    });
    expect(calls.map(({ url, init }) => [url, init.method])).toEqual([
      [`${RAPIDSTORY_API_BASE}/uploads`, 'POST'],
      [`${RAPIDSTORY_API_BASE}/uploads`, 'POST'],
      [`${RAPIDSTORY_API_BASE}/videos`, 'POST'],
      ...Array(3).fill([`${RAPIDSTORY_API_BASE}/videos/video_1`, 'GET']),
    ]);
    for (const { init } of calls) {
      const headers = new Headers(init.headers);
      expect(headers.get('authorization')).toBe('Bearer fake-test-token');
      expect(headers.get('x-language')).toBe('en');
      expect(init.redirect).toBe('error');
    }
    for (const [i, data] of [first, second].entries()) {
      const call = calls[i]?.init;
      expect(new Headers(call?.headers).get('content-type')).toBe('image/jpeg');
      expect(call?.body).toEqual(new Uint8Array((await prepareReferenceImage(data)).data));
    }
    expect(JSON.parse(String(calls[2]?.init.body))).toEqual({
      model: 'happywan/video',
      prompt: input.prompt,
      duration: 15,
      resolution: '1080p',
      aspect_ratio: '9:16',
      generate_audio: true,
      reference_images: [
        'https://media.example/photo-1.jpg?signed=private',
        'https://media.example/photo-2.jpg?signed=private',
      ],
    });
    expect(vi.mocked(sleep).mock.calls.map(([ms]) => ms)).toEqual([5000, 5000, 5000]);
    expect(download).toHaveBeenCalledWith(resultUrl, expect.any(AbortSignal));
    expect(result).toEqual({
      data: Buffer.from('mock MP4'),
      mime: 'video/mp4',
      durationSec: 14.95,
      providerJobId: 'video_1',
      providerCost: { amount: 900 / 26_000, currency: 'USD' },
    });
  });

  it('converts tokens_charged with the configured CREDIT_PER_USD', async () => {
    const { provider } = adapter([upload(1), submit(), success()], { env: { ...env, CREDIT_PER_USD: '25000' } });
    const result = await provider.generate(input);
    expect(result.providerCost).toEqual({ amount: 900 / 25_000, currency: 'USD' });
  });

  it('uses app limits and explicit template parameters at the boundary', async () => {
    const refs = Array(effectiveMaxRefImages(RAPIDSTORY_MODEL_INFO)).fill(input.referenceImages[0]);
    const { provider, calls } = adapter([...refs.map((_, i) => upload(i)), submit(), success()]);
    await provider.generate({
      ...input,
      resolution: '480p',
      durationSec: 45,
      aspectRatio: '16:9',
      referenceImages: refs,
      prompt: 'x'.repeat(effectivePromptMaxChars(RAPIDSTORY_MODEL_INFO)),
    });
    expect(JSON.parse(String(calls.at(-2)?.init.body))).toMatchObject({
      resolution: '480p',
      duration: 45,
      aspect_ratio: '16:9',
    });
  });

  it('rejects invalid input or missing auth before sending any bytes', async () => {
    const { provider, calls } = adapter([]);
    for (const patch of [
      { model: 'happywan/video-prime' },
      { prompt: ' ' },
      { durationSec: 7 },
      { resolution: '4k' },
      { prompt: 'x'.repeat(effectivePromptMaxChars(RAPIDSTORY_MODEL_INFO) + 1) },
      { referenceImages: [] },
      {
        referenceImages: Array(effectiveMaxRefImages(RAPIDSTORY_MODEL_INFO) + 1).fill(
          input.referenceImages[0],
        ),
      },
    ]) {
      await expect(provider.generate({ ...input, ...patch })).rejects.toMatchObject({
        code: 'INVALID_PARAMS',
        retryable: false,
      });
    }
    expect(calls).toHaveLength(0);
    const missing = adapter([], { env: {} });
    await expect(missing.provider.generate(input)).rejects.toMatchObject({ retryable: false });
    expect(missing.calls).toHaveLength(0);
  });

  it('defers only pre-accept 429s, honoring Retry-After on upload and submit', async () => {
    for (const responses of [[throttled()], [upload(), throttled()]]) {
      await expect(adapter(responses).provider.generate(input)).rejects.toMatchObject({
        retryable: true,
        rateLimit: { retryAfterMs: 9000 },
      });
    }
  });

  it('retries 429, status_unavailable and transport errors only on the original job', async () => {
    const { provider, calls } = adapter([
      upload(),
      submit(),
      throttled(),
      Response.json({ code: 'status_unavailable', error: leaked }, { status: 503 }),
      new Error(leaked),
      success(),
    ]);
    await provider.generate(input);
    expect(vi.mocked(sleep).mock.calls.map(([ms]) => ms)).toEqual([5000, 9000, 5000, 5000]);
    expect(calls.filter(({ init }) => init.method === 'POST')).toHaveLength(2);
    expect(calls.slice(2).every(({ url }) => url.endsWith('/videos/video_1'))).toBe(true);
  });

  it.each([400, 401, 402, 403, 404, 502, 503])(
    'does not replay or leak a submit HTTP %i',
    async (status) => {
      const { provider, calls } = adapter([
        upload(),
        Response.json({ code: leaked, error: leaked }, { status }),
      ]);
      await expect(provider.generate(input)).rejects.toMatchObject({
        retryable: false,
        message: `RapidStory submit failed (${status})`,
      });
      expect(calls).toHaveLength(2);
    },
  );

  it('never retries an ambiguous submit or terminal job, and redacts untrusted error details', async () => {
    for (const responses of [
      [upload(), new Error(leaked)],
      [upload(), Response.json({}, { status: 202 })],
      [
        upload(),
        submit(),
        Response.json({ status: 'failed', error: { code: 'content_blocked', message: leaked } }),
      ],
      [
        upload(),
        submit(),
        Response.json({ status: 'succeeded', video_url: 'http://media.example/signed' }),
      ],
      [upload(), submit(), Response.json({ status: 'unexpected' })],
      [upload(), submit(), Response.json({ code: 'not_found', error: leaked }, { status: 404 })],
      [Response.json({ object: 'upload', kind: 'audio', url: resultUrl })],
    ]) {
      const { provider, calls } = adapter(responses);
      const error: unknown = await provider.generate(input).catch((e: unknown) => e);
      expect(error).toMatchObject({ name: 'ProviderError', retryable: false });
      expect(error).toHaveProperty('rateLimit', undefined);
      expect(error).not.toHaveProperty('cause');
      expect(String(error)).not.toMatch(/signature|fake-test-token|private-prompt/);
      expect(calls.filter(({ url }) => url.endsWith('/videos')).length).toBeLessThanOrEqual(1);
    }
  });

  it('keeps timeout and cancellation terminal, including a large poll Retry-After', async () => {
    const { provider, calls } = adapter([upload(), submit(), throttled()], { timeoutMs: 7000 });
    await expect(provider.generate(input)).rejects.toMatchObject({
      code: 'TIMEOUT',
      retryable: false,
    });
    expect(calls).toHaveLength(3);
    const canceled = adapter([]);
    await expect(
      canceled.provider.generate({ ...input, signal: AbortSignal.abort(leaked) }),
    ).rejects.toMatchObject({ code: 'TIMEOUT', retryable: false });
    expect(canceled.calls).toHaveLength(0);
  });

  it('never retries a paid job when media download or validation fails', async () => {
    for (const options of [
      {
        download: async () => {
          throw new Error(leaked);
        },
      },
      { probe: async () => ({ hasVideo: false, durationSec: null, width: null, height: null }) },
    ]) {
      const { provider, calls } = adapter([upload(), submit(), success()], options);
      await expect(provider.generate(input)).rejects.toMatchObject({
        retryable: false,
        message: expect.not.stringContaining(leaked),
      });
      expect(calls).toHaveLength(3);
    }
  });
});

describe('RapidStory signed media transport', () => {
  it('rejects non-HTTPS, credentials, internal names, ports and IP literals before connecting', () => {
    for (const url of [
      'http://media.example/s',
      'https://user:pass@media.example/s',
      'https://localhost/s',
      'https://service.internal/video',
      'https://media.example:8080/s',
      'https://[::1]/s',
      'https://127.1/s',
      'https://[::ffff:127.0.0.1]/s',
      'https://0x7f000001/s',
    ]) {
      expect(() => mediaUrl(url)).toThrow('Invalid RapidStory media');
    }
    expect(mediaUrl(resultUrl)).toBe(resultUrl);
  });

  it('allows only routable addresses during socket lookup', () => {
    for (const ip of [
      '127.0.0.1',
      '169.254.169.254',
      '10.0.0.1',
      '192.168.1.1',
      '172.17.0.1',
      '100.64.0.1',
      '224.0.0.1',
      '::1',
      '::ffff:10.0.0.1',
      'fd00::1',
      'fe80::1',
      '2001:db8::1',
      '2002::1',
    ]) {
      expect(publicAddress(ip)).toBe(false);
    }
    expect(publicAddress('1.1.1.1')).toBe(true);
    expect(publicAddress('2606:4700:4700::1111')).toBe(true);
  });

  it('uses an unauthenticated GET and refuses to follow a redirect', async () => {
    const signal = AbortSignal.timeout(10_000);
    const response = Object.assign(Readable.from([]), {
      statusCode: 302,
      headers: { location: 'http://localhost/' },
    });
    get.mockImplementationOnce((_url, _options, onResponse) => {
      onResponse(response);
      return new EventEmitter();
    });
    await expect(downloadRapidStoryVideo(resultUrl, signal)).rejects.toThrow(
      'Invalid RapidStory media',
    );
    expect(response.destroyed).toBe(true);
    expect(get).toHaveBeenCalledExactlyOnceWith(
      resultUrl,
      {
        agent: false,
        lookup: expect.any(Function),
        signal,
      },
      expect.any(Function),
    );
  });

  it('checks declared and streamed sizes, empty files and media type', async () => {
    const chunk = Buffer.alloc(1024 * 1024);
    await expect(
      readVideo(Readable.from([]), { 'content-length': '9999999999' }),
    ).rejects.toThrow();
    await expect(readVideo(Readable.from(Array(257).fill(chunk)), {})).rejects.toThrow();
    await expect(readVideo(Readable.from([]), {})).rejects.toThrow();
    await expect(
      readVideo(Readable.from([chunk]), { 'content-type': 'text/html' }),
    ).rejects.toThrow();
    await expect(
      readVideo(Readable.from([Buffer.from('a'), Buffer.from('b')]), {
        'content-type': 'video/mp4',
      }),
    ).resolves.toEqual(Buffer.from('ab'));
  });
});
