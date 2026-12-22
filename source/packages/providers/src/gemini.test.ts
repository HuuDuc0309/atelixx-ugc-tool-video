// Unit tests for the Gemini Omni adapter. All HTTP is mocked (fetch injected); no real API calls.
import { Buffer } from 'node:buffer';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isProviderError } from './errors.js';
import { GEMINI_MODEL, GeminiVideoProvider, resolveGeminiAuth } from './gemini.js';
import type { GenerateVideoInput } from './types.js';

const ENV_API_KEY = { GEMINI_API_KEY: 'test-key' } satisfies NodeJS.ProcessEnv;
const ENV_VERTEX = {
  GOOGLE_APPLICATION_CREDENTIALS: 'C:/creds/sa.json',
  VERTEX_PROJECT: 'proj-1',
  VERTEX_LOCATION: 'us-central1',
} satisfies NodeJS.ProcessEnv;

type Part = { type?: string; text?: string; data?: string; mime_type?: string; uri?: string };
type Handler = (url: string, init: RequestInit) => Response | Promise<Response>;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function completedInteraction(
  video: Part = { type: 'video', mime_type: 'video/mp4', data: 'AAECAw==' },
) {
  return {
    id: 'v1_abc123',
    status: 'completed',
    steps: [{ type: 'model_output', content: [video] }],
  };
}

const PNG_1PX = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

function baseInput(overrides: Partial<GenerateVideoInput> = {}): GenerateVideoInput {
  return {
    model: GEMINI_MODEL,
    prompt: 'A cozy pharmacy counter scene',
    referenceImages: [{ id: 'img-1', mime: 'image/jpeg', data: PNG_1PX }],
    durationSec: 5,
    aspectRatio: '9:16',
    ...overrides,
  };
}

function newProvider(
  env: NodeJS.ProcessEnv,
  handler: Handler,
  overrides: Partial<ConstructorParameters<typeof GeminiVideoProvider>[0]> = {},
): GeminiVideoProvider {
  return new GeminiVideoProvider({
    env,
    fetch: (async (url, init) => handler(String(url), init ?? {})) as typeof fetch,
    pollIntervalMs: 0,
    timeoutMs: 10_000,
    // The mocked payloads are not real mp4s; ffprobe availability differs per machine.
    probe: async () => null,
    ...overrides,
  });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('resolveGeminiAuth', () => {
  it('api key wins over vertex credentials', () => {
    expect(resolveGeminiAuth({ ...ENV_VERTEX, GEMINI_API_KEY: 'k' })).toEqual({
      kind: 'api-key',
      apiKey: 'k',
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    });
  });

  it('vertex needs all three vars', () => {
    expect(resolveGeminiAuth(ENV_VERTEX)?.kind).toBe('vertex');
    expect(resolveGeminiAuth({ GOOGLE_APPLICATION_CREDENTIALS: 'c' })).toBeNull();
    expect(resolveGeminiAuth({})).toBeNull();
  });
});

describe('GeminiVideoProvider', () => {
  it('models() declares Omni limits and they validate against the zod schema', async () => {
    const { VideoModelInfoSchema } = await import('@ugc/core');
    const models = newProvider(ENV_API_KEY, () => jsonResponse({})).models();
    expect(models).toHaveLength(1);
    expect(models[0]).toMatchObject({
      provider: 'gemini',
      model: 'gemini-omni-1.1-flash',
      label: 'Gemini Omni 1.1 Flash',
      inputMode: 'reference-to-video',
      durations: { min: 3, max: 10 },
      aspectRatios: ['9:16', '16:9'],
      maxRefImages: 6,
      minRefImages: 1,
      available: true,
    });
    expect(VideoModelInfoSchema.safeParse(models[0]).success).toBe(true);
  });

  it('constructor never throws and isConfigured() follows env', () => {
    expect(() => new GeminiVideoProvider({ env: {} })).not.toThrow();
    expect(new GeminiVideoProvider({ env: {} }).isConfigured()).toBe(false);
    expect(newProvider(ENV_API_KEY, () => jsonResponse({})).isConfigured()).toBe(true);
    expect(newProvider(ENV_VERTEX, () => jsonResponse({})).isConfigured()).toBe(true);
  });

  it('generate: POSTs the Interactions request with inline images and polls until completed', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    let polls = 0;
    const provider = newProvider(ENV_API_KEY, async (url, init) => {
      calls.push({ url, init });
      if (init.method === 'POST') {
        return jsonResponse({ id: 'v1_abc', status: 'processing' });
      }
      polls += 1;
      return polls === 1
        ? jsonResponse({ id: 'v1_abc', status: 'processing' })
        : jsonResponse(completedInteraction());
    });

    const out = await provider.generate(baseInput());
    expect(calls[0]?.url).toBe('https://generativelanguage.googleapis.com/v1beta/interactions');
    const body = JSON.parse(String(calls[0]?.init.body)) as {
      model: string;
      input: Part[];
      response_format: Array<Record<string, unknown>>;
      generation_config: { video_config: { task: string } };
    };
    expect(body.model).toBe(GEMINI_MODEL);
    expect(body.generation_config).toEqual({ video_config: { task: 'reference_to_video' } });
    expect(body.response_format).toEqual([
      { type: 'video', aspect_ratio: '9:16', resolution: '720p', duration: '5s' },
    ]);
    expect(body.input[0]).toEqual({ type: 'text', text: 'A cozy pharmacy counter scene' });
    expect(body.input[1]).toMatchObject({ type: 'image', mime_type: 'image/jpeg' });
    expect((body.input[1]?.data ?? '').length).toBeGreaterThan(10);
    expect(calls[1]?.url).toBe(
      'https://generativelanguage.googleapis.com/v1beta/interactions/v1_abc',
    );
    expect((calls[1]?.init.headers as Record<string, string>)['x-goog-api-key']).toBe('test-key');
    expect(out.mime).toBe('video/mp4');
    expect(out.providerJobId).toBe('v1_abc123');
    expect(out.data.length).toBeGreaterThan(0);
  });

  it('generate: uses Vertex project-scoped URL with a bearer token and background flags', async () => {
    const seen: { url: string; auth: string }[] = [];
    const provider = newProvider(
      ENV_VERTEX,
      async (url, init) => {
        seen.push({ url, auth: (init.headers as Record<string, string>)?.authorization ?? '' });
        const body = JSON.parse(String(init.body)) as Record<string, unknown>;
        expect(body.background).toBe(true);
        expect(body.store).toBe(true);
        return init.method === 'POST'
          ? jsonResponse(completedInteraction())
          : jsonResponse({ status: 'completed' });
      },
      { getVertexToken: async () => 'tok-1' },
    );

    const out = await provider.generate(baseInput());
    expect(seen[0]?.auth).toBe('Bearer tok-1');
    expect(seen[0]?.url).toBe(
      'https://aiplatform.googleapis.com/v1beta1/projects/proj-1/locations/us-central1/interactions',
    );
    expect(out.providerJobId).toBe('v1_abc123');
  });

  it('generate: prefers interaction.output_video when present', async () => {
    const provider = newProvider(ENV_API_KEY, () =>
      jsonResponse({
        id: 'v1_x',
        status: 'completed',
        output_video: { type: 'video', mime_type: 'video/mp4', data: 'AAECAw==' },
      }),
    );
    const out = await provider.generate(baseInput());
    expect(out.data.length).toBeGreaterThan(0);
  });

  it('generate: downloads https uri outputs', async () => {
    const provider = newProvider(ENV_API_KEY, (url, init) => {
      if (String(url).endsWith('/interactions')) {
        return jsonResponse({
          id: 'v1_uri',
          status: 'completed',
          output_video: {
            type: 'video',
            mime_type: 'video/mp4',
            uri: 'https://files.example/v.mp4',
          },
        });
      }
      expect(init.method).toBeUndefined();
      return new Response(Buffer.from([1, 2, 3, 4, 5]), { status: 200 });
    });
    const out = await provider.generate(baseInput());
    expect(out.data.length).toBe(5);
  });

  it('validation: unknown model, bad duration/aspect/ref count/empty prompt -> non-retryable, no HTTP call', async () => {
    let httpCalled = false;
    const provider = newProvider(ENV_API_KEY, () => {
      httpCalled = true;
      return jsonResponse({});
    });
    const cases: GenerateVideoInput[] = [
      baseInput({ model: 'other-model' }),
      baseInput({ durationSec: 2 }),
      baseInput({ durationSec: 11 }),
      baseInput({ durationSec: 5.5 }),
      baseInput({ aspectRatio: '1:1' as never }),
      baseInput({ referenceImages: [] }),
      baseInput({
        referenceImages: Array.from({ length: 7 }, (_, i) => ({
          id: `r${i}`,
          mime: 'image/jpeg',
          data: PNG_1PX,
        })),
      }),
      baseInput({ prompt: '   ' }),
    ];
    for (const input of cases) {
      const err = await provider.generate(input).catch((e: unknown) => e);
      expect(
        isProviderError(err) && err.code === 'INVALID_PARAMS' && !err.retryable,
        JSON.stringify(input.model ?? ''),
      ).toBe(true);
    }
    expect(httpCalled).toBe(false);
  });

  it('not configured -> non-retryable ProviderError', async () => {
    const provider = newProvider({}, () => jsonResponse({}));
    const err = await provider.generate(baseInput()).catch((e: unknown) => e);
    expect(isProviderError(err) && !err.retryable && err.code === 'PROVIDER_ERROR').toBe(true);
  });

  it('HTTP 429/500 -> retryable; 400 -> non-retryable with provider message', async () => {
    for (const [status, retryable] of [
      [429, true],
      [500, true],
      [503, true],
      [400, false],
      [403, false],
    ] as const) {
      const provider = newProvider(ENV_API_KEY, () =>
        jsonResponse({ error: { message: 'boom' } }, status),
      );
      const err = await provider.generate(baseInput()).catch((e: unknown) => e);
      expect(isProviderError(err) && err.retryable === retryable, `status ${status}`).toBe(true);
      expect(isProviderError(err) && err.message.includes('boom'), `status ${status}`).toBe(true);
    }
  });

  it('429 on the submit defers (Retry-After honoured); 429 on a poll does not (T-921)', async () => {
    const submit = newProvider(ENV_API_KEY, () =>
      new Response(JSON.stringify({ error: { message: 'quota' } }), {
        status: 429,
        headers: { 'content-type': 'application/json', 'retry-after': '90' },
      }),
    );
    const err = await submit.generate(baseInput()).catch((e: unknown) => e);
    expect(isProviderError(err) && err.rateLimit?.retryAfterMs === 90_000).toBe(true);

    let calls = 0;
    const poll = newProvider(ENV_API_KEY, (_url, init) => {
      calls += 1;
      if (init.method === 'POST') return jsonResponse({ id: 'v1_a', status: 'in_progress' });
      return jsonResponse({ error: { message: 'slow down' } }, 429);
    });
    const pollErr = await poll.generate(baseInput()).catch((e: unknown) => e);
    expect(isProviderError(pollErr) && pollErr.retryable && pollErr.rateLimit === undefined).toBe(true);
    expect(calls).toBe(2);
  });

  it('failed interaction -> non-retryable with the provider reason', async () => {
    const provider = newProvider(ENV_API_KEY, () =>
      jsonResponse({ id: 'v1_f', status: 'failed', error: { message: 'safety blocked' } }),
    );
    const err = await provider.generate(baseInput()).catch((e: unknown) => e);
    expect(isProviderError(err) && !err.retryable && err.message.includes('safety blocked')).toBe(
      true,
    );
  });

  it('completed without video output -> non-retryable', async () => {
    const provider = newProvider(ENV_API_KEY, () =>
      jsonResponse({
        id: 'v1_e',
        status: 'completed',
        steps: [{ content: [{ type: 'text', text: 'no video' }] }],
      }),
    );
    const err = await provider.generate(baseInput()).catch((e: unknown) => e);
    expect(isProviderError(err) && !err.retryable).toBe(true);
  });

  it('poll deadline exhausted -> retryable TIMEOUT', async () => {
    const provider = newProvider(
      ENV_API_KEY,
      () => jsonResponse({ id: 'v1_s', status: 'processing' }),
      {
        timeoutMs: 30,
        pollIntervalMs: 0,
      },
    );
    const err = await provider.generate(baseInput()).catch((e: unknown) => e);
    expect(isProviderError(err) && err.code === 'TIMEOUT' && err.retryable).toBe(true);
  });

  it('respects AbortSignal: immediate abort -> retryable TIMEOUT, no HTTP call', async () => {
    let httpCalled = false;
    const provider = newProvider(ENV_API_KEY, () => {
      httpCalled = true;
      return jsonResponse({});
    });
    const controller = new AbortController();
    controller.abort();
    const err = await provider
      .generate(baseInput({ signal: controller.signal }))
      .catch((e: unknown) => e);
    expect(isProviderError(err) && err.code === 'TIMEOUT' && err.retryable).toBe(true);
    expect(httpCalled).toBe(false);
  });

  it('abort during polling -> retryable TIMEOUT', async () => {
    const controller = new AbortController();
    let polls = 0;
    const provider = newProvider(
      ENV_API_KEY,
      async () => {
        polls += 1;
        if (polls >= 2) controller.abort();
        return jsonResponse({ id: 'v1_a', status: 'processing' });
      },
      { pollIntervalMs: 0 },
    );
    const err = await provider
      .generate(baseInput({ signal: controller.signal }))
      .catch((e: unknown) => e);
    expect(isProviderError(err) && err.code === 'TIMEOUT' && err.retryable).toBe(true);
  });

  it('network failure -> retryable ProviderError with cause', async () => {
    const provider = newProvider(ENV_API_KEY, () => {
      throw new Error('ECONNRESET');
    });
    const err = await provider.generate(baseInput()).catch((e: unknown) => e);
    expect(isProviderError(err) && err.retryable && err.cause instanceof Error).toBe(true);
  });

  it('prepares reference images before sending (long edge capped, JPEG out)', async () => {
    let sawMime = '';
    const provider = newProvider(ENV_API_KEY, (url, init) => {
      const body = JSON.parse(String(init.body)) as { input: Part[] };
      sawMime = String(body.input[1]?.mime_type);
      return jsonResponse(completedInteraction());
    });
    await provider.generate(
      baseInput({ referenceImages: [{ id: 'r', mime: 'image/png', data: PNG_1PX }] }),
    );
    expect(sawMime).toBe('image/jpeg');
  });
});
