// Voice adapter tests (T-923). Every HTTP call is a fake `fetch`: ElevenLabs is never contacted.
import { describe, expect, it } from 'vitest';
import { countVoiceCharacters, voiceCostUsd, type VoiceConfig } from '@ugc/core';
import { isProviderError, ProviderError } from '../errors.js';
import { ElevenLabsVoiceProvider, buildTtsBody, groupSegments, verifiedModelsFor, verifiedLanguagesOf } from './elevenlabs.js';
import { parseMp3, parseMp3Header, silenceFrameCount, silentMp3Frames } from './mp3.js';
import { estimateSpeechSec, synthesizeStubVoice } from './stub.js';

const KEY = 'sk_test_super_secret_key';
const HEADER = Buffer.from([0xff, 0xfb, 0x90, 0xc0]); // MPEG-1 L3 128 kbps 44.1 kHz mono
const FRAME_SEC = 1152 / 44100;

const VOICE: VoiceConfig = { provider: 'elevenlabs', voiceId: 'voice_abc-123' };

/** A decodable-shaped mp3: optional ID3v2 tag + Xing frame, `frames` silent frames, optional junk. */
function fakeMp3(frames: number, opts: { id3?: boolean; xing?: boolean; tail?: Buffer } = {}): Buffer {
  const parts: Buffer[] = [];
  if (opts.id3) {
    const id3 = Buffer.alloc(10 + 20);
    id3.write('ID3', 0, 'latin1');
    id3[3] = 4;
    id3[9] = 20; // syncsafe size = 20
    parts.push(id3);
  }
  if (opts.xing) {
    const xing = silentMp3Frames(HEADER, 1);
    xing.write('Info', 4 + 17, 'latin1'); // MPEG-1 mono side info = 17 bytes
    parts.push(xing);
  }
  parts.push(silentMp3Frames(HEADER, frames));
  if (opts.tail) parts.push(opts.tail);
  return Buffer.concat(parts);
}

function audio(frames: number, opts?: Parameters<typeof fakeMp3>[1]): Response {
  return new Response(fakeMp3(frames, opts), { status: 200, headers: { 'content-type': 'audio/mpeg' } });
}

function jsonRes(body: unknown, status: number, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
}

type Call = { url: string; init: RequestInit };

function makeFetch(handlers: Array<(call: Call) => Response | Promise<Response>>) {
  const calls: Call[] = [];
  const fn = (async (input: string | URL | Request, init?: RequestInit) => {
    const call = { url: String(input), init: init ?? {} };
    calls.push(call);
    const handler = handlers[Math.min(calls.length - 1, handlers.length - 1)]!;
    return handler(call);
  }) as typeof fetch;
  return { fn, calls };
}

function provider(
  fetchFn: typeof fetch,
  extra: Partial<ConstructorParameters<typeof ElevenLabsVoiceProvider>[0]> = {},
) {
  const sleeps: number[] = [];
  const p = new ElevenLabsVoiceProvider({
    apiKey: KEY,
    fetch: fetchFn,
    sleep: async (ms) => {
      sleeps.push(ms);
    },
    random: () => 0,
    ...extra,
  });
  return { p, sleeps };
}

describe('mp3 tools', () => {
  it('counts frames, measures the duration and strips ID3 + Info frame', () => {
    const parsed = parseMp3(fakeMp3(40, { id3: true, xing: true }))!;
    expect(parsed.frameCount).toBe(40);
    expect(parsed.durationSec).toBeCloseTo(40 * FRAME_SEC, 6);
    expect(parsed.format).toMatchObject({ version: 1, sampleRate: 44100, channels: 1, samplesPerFrame: 1152 });
    expect(parsed.data.length).toBe(40 * 417);
    // output of a parse is a clean frame stream: parsing it again is stable
    expect(parseMp3(parsed.data)!.frameCount).toBe(40);
  });

  it('cuts a trailing ID3v1 tag / truncated frame and rejects non-mp3 data', () => {
    const tail = Buffer.concat([Buffer.from('TAG'), Buffer.alloc(125)]);
    expect(parseMp3(fakeMp3(10, { tail }))!.frameCount).toBe(10);
    const truncated = fakeMp3(10).subarray(0, 10 * 417 - 100);
    expect(parseMp3(truncated)!.frameCount).toBe(9);
    expect(parseMp3(Buffer.from('<html>nope</html>'))).toBeNull();
    expect(parseMp3(Buffer.alloc(0))).toBeNull();
  });

  it('builds silence in the clip format', () => {
    const parsed = parseMp3(fakeMp3(5))!;
    const frames = silenceFrameCount(parsed.format, 1);
    expect(frames).toBe(Math.round(44100 / 1152));
    const silence = silentMp3Frames(parsed.format.headerBytes, frames);
    const reparsed = parseMp3(silence)!;
    expect(reparsed.frameCount).toBe(frames);
    expect(reparsed.durationSec).toBeCloseTo(1, 1);
    expect(silentMp3Frames(parsed.format.headerBytes, 0).length).toBe(0);
  });

  it('clears the CRC and padding bits of silent frames', () => {
    const withPadding = Buffer.from([0xff, 0xfa, 0x92, 0xc0]); // CRC on + padding on
    expect(parseMp3Header(withPadding, 0)!.hasCrc).toBe(true);
    const silence = silentMp3Frames(withPadding, 2);
    expect(parseMp3Header(silence, 0)).toMatchObject({ hasCrc: false, frameBytes: 417 });
  });
});

describe('groupSegments', () => {
  it('merges no-pause segments and closes a group on a pause', () => {
    expect(
      groupSegments([
        { text: 'A', pauseAfterSec: 0.5 },
        { text: 'B' },
        { text: 'C', pauseAfterSec: 1 },
        { text: 'D' },
      ]),
    ).toEqual([
      { text: 'A', pauseAfterSec: 0.5 },
      { text: 'B C', pauseAfterSec: 1 },
      { text: 'D', pauseAfterSec: 0 },
    ]);
  });
});

describe('ElevenLabsVoiceProvider.synthesize', () => {
  it('sends one request with the template voice settings and measures the duration', async () => {
    const { fn, calls } = makeFetch([() => audio(100, { id3: true, xing: true })]);
    const { p } = provider(fn);
    const voice: VoiceConfig = { ...VOICE, modelId: 'eleven_turbo_v2_5', stability: 0.4, similarityBoost: 0.8, style: 0.1, speed: 1.1 };
    const out = await p.synthesize({ voice, segments: [{ text: '  Xin chào các mẹ  ' }] });

    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe('https://api.elevenlabs.io/v1/text-to-speech/voice_abc-123?output_format=mp3_44100_128');
    expect(calls[0]!.init.method).toBe('POST');
    expect((calls[0]!.init.headers as Record<string, string>)['xi-api-key']).toBe(KEY);
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({
      text: 'Xin chào các mẹ',
      model_id: 'eleven_turbo_v2_5',
      voice_settings: { stability: 0.4, similarity_boost: 0.8, style: 0.1, speed: 1.1 },
    });
    expect(out.mime).toBe('audio/mpeg');
    expect(out.characters).toBe(15);
    expect(out.durationSec).toBeCloseTo(100 * FRAME_SEC, 2);
    expect(parseMp3(out.data)!.frameCount).toBe(100);
  });

  it('uses the default model and omits voice_settings when the template sets none', async () => {
    const { fn, calls } = makeFetch([() => audio(10)]);
    const { p } = provider(fn, { defaultModelId: 'eleven_flash_v2_5' });
    await p.synthesize({ voice: VOICE, segments: [{ text: 'a' }] });
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({ text: 'a', model_id: 'eleven_flash_v2_5' });
    const dflt = makeFetch([() => audio(10)]);
    await provider(dflt.fn).p.synthesize({ voice: VOICE, segments: [{ text: 'a' }] });
    expect(JSON.parse(String(dflt.calls[0]!.init.body)).model_id).toBe('eleven_v4');
  });

  it('builds ONE mp3 from several segments with frame-exact pauses and drops the trailing pause', async () => {
    const frames: Record<string, number> = { 'Một': 50, 'Hai Ba': 30, 'Bốn': 20 };
    const { fn, calls } = makeFetch([(c) => audio(frames[JSON.parse(String(c.init.body)).text as string]!)]);
    const { p } = provider(fn);
    const out = await p.synthesize({
      voice: VOICE,
      segments: [
        { text: 'Một', pauseAfterSec: 0.5 },
        { text: 'Hai' },
        { text: 'Ba', pauseAfterSec: 1 },
        { text: 'Bốn', pauseAfterSec: 3 }, // last: the pause is dropped
      ],
    });
    expect(calls).toHaveLength(3);
    expect(calls.map((c) => JSON.parse(String(c.init.body)).text).sort()).toEqual(['Bốn', 'Hai Ba', 'Một']);
    const parsed = parseMp3(out.data)!;
    const pauseFrames = Math.round((0.5 * 44100) / 1152) + Math.round((1 * 44100) / 1152);
    expect(parsed.frameCount).toBe(50 + 30 + 20 + pauseFrames);
    expect(out.durationSec).toBeCloseTo(parsed.durationSec, 2);
    expect(out.characters).toBe(countVoiceCharacters([{ text: 'Một' }, { text: 'Hai' }, { text: 'Ba' }, { text: 'Bốn' }]));
  });

  it('prices from characters: characters x USD per 1K chars / 1000', async () => {
    const { fn } = makeFetch([() => audio(5)]);
    const { p } = provider(fn);
    const out = await p.synthesize({ voice: VOICE, segments: [{ text: 'x'.repeat(500) }, { text: 'y'.repeat(500) }] });
    expect(out.characters).toBe(1000);
    expect(voiceCostUsd(out.characters, 0.22)).toBe(0.22);
    expect(voiceCostUsd(1234, 0.22)).toBeCloseTo(0.27148, 6);
  });

  it('retries a 429 (honouring Retry-After) and then succeeds', async () => {
    const { fn, calls } = makeFetch([
      () => jsonRes({ detail: { status: 'too_many_concurrent_requests', message: 'slow down' } }, 429, { 'retry-after': '2' }),
      () => jsonRes({ detail: 'busy' }, 503),
      () => audio(10),
    ]);
    const { p, sleeps } = provider(fn);
    const out = await p.synthesize({ voice: VOICE, segments: [{ text: 'a' }] });
    expect(calls).toHaveLength(3);
    expect(sleeps).toEqual([2000, 1000]); // Retry-After wins over 500 ms; then 500 * 2
    expect(out.durationSec).toBeGreaterThan(0);
  });

  it('gives up after ELEVENLABS_MAX_RETRIES retries (3) on a persistent 5xx', async () => {
    const { fn, calls } = makeFetch([() => jsonRes({ detail: 'down' }, 500)]);
    const { p, sleeps } = provider(fn, { maxRetries: 3 });
    const err = await p.synthesize({ voice: VOICE, segments: [{ text: 'a' }] }).catch((e: unknown) => e);
    expect(isProviderError(err)).toBe(true);
    expect(err).toMatchObject({ code: 'PROVIDER_ERROR', retryable: true });
    expect(calls).toHaveLength(4); // 1 attempt + 3 retries
    expect(sleeps).toEqual([500, 1000, 2000]);
    expect(String((err as Error).message)).toContain('500');
  });

  it('honours maxRetries = 0 (no retry)', async () => {
    const { fn, calls } = makeFetch([() => jsonRes({ detail: 'down' }, 500)]);
    const { p } = provider(fn, { maxRetries: 0 });
    await expect(p.synthesize({ voice: VOICE, segments: [{ text: 'a' }] })).rejects.toBeInstanceOf(ProviderError);
    expect(calls).toHaveLength(1);
  });

  it('does not retry an auth/validation 4xx and never leaks the key', async () => {
    const { fn, calls } = makeFetch([
      () => jsonRes({ detail: { status: 'invalid_api_key', message: `bad key ${KEY}` } }, 401),
    ]);
    const { p, sleeps } = provider(fn);
    const err = (await p.synthesize({ voice: VOICE, segments: [{ text: 'a' }] }).catch((e: unknown) => e)) as ProviderError;
    expect(calls).toHaveLength(1);
    expect(sleeps).toEqual([]);
    expect(err).toMatchObject({ code: 'PROVIDER_ERROR', retryable: false });
    expect(err.message).toContain('401');
    expect(err.message).not.toContain(KEY);
    expect(JSON.stringify(err)).not.toContain(KEY);
  });

  it('does not retry a 422 validation error', async () => {
    const { fn, calls } = makeFetch([() => jsonRes({ detail: [{ msg: 'speed out of range', loc: ['body'] }] }, 422)]);
    const { p } = provider(fn);
    const err = (await p.synthesize({ voice: VOICE, segments: [{ text: 'a' }] }).catch((e: unknown) => e)) as ProviderError;
    expect(calls).toHaveLength(1);
    expect(err.retryable).toBe(false);
    expect(err.message).toContain('speed out of range');
  });

  it('retries a timeout / network error, then reports TIMEOUT', async () => {
    const timeout = Object.assign(new Error('timed out'), { name: 'TimeoutError' });
    const { fn, calls } = makeFetch([() => Promise.reject(timeout)]);
    const { p, sleeps } = provider(fn, { maxRetries: 2 });
    const err = (await p.synthesize({ voice: VOICE, segments: [{ text: 'a' }] }).catch((e: unknown) => e)) as ProviderError;
    expect(calls).toHaveLength(3);
    expect(sleeps).toHaveLength(2);
    expect(err).toMatchObject({ code: 'TIMEOUT', retryable: true });

    const net = makeFetch([() => Promise.reject(new TypeError('fetch failed')), () => audio(4)]);
    const ok = await provider(net.fn).p.synthesize({ voice: VOICE, segments: [{ text: 'a' }] });
    expect(net.calls).toHaveLength(2);
    expect(ok.durationSec).toBeGreaterThan(0);
  });

  it('treats an unreadable 200 body as transient', async () => {
    const { fn, calls } = makeFetch([() => new Response('<html>oops</html>', { status: 200 }), () => audio(6)]);
    const { p } = provider(fn);
    const out = await p.synthesize({ voice: VOICE, segments: [{ text: 'a' }] });
    expect(calls).toHaveLength(2);
    expect(out.durationSec).toBeGreaterThan(0);
  });

  it('stops promptly when the caller aborts', async () => {
    const controller = new AbortController();
    controller.abort();
    const { fn, calls } = makeFetch([() => audio(5)]);
    const err = await provider(fn).p
      .synthesize({ voice: VOICE, segments: [{ text: 'a' }], signal: controller.signal })
      .catch((e: unknown) => e);
    expect(err).toMatchObject({ code: 'TIMEOUT' });
    expect(calls).toHaveLength(0);
  });

  it('fails fast (no request) when not configured or the input is blank', async () => {
    const { fn, calls } = makeFetch([() => audio(5)]);
    const off = new ElevenLabsVoiceProvider({ apiKey: '  ', fetch: fn });
    expect(off.isConfigured()).toBe(false);
    await expect(off.synthesize({ voice: VOICE, segments: [{ text: 'a' }] })).rejects.toMatchObject({
      code: 'PROVIDER_ERROR',
      retryable: false,
    });
    await expect(off.listVoices()).rejects.toMatchObject({ code: 'PROVIDER_ERROR' });
    const on = provider(fn).p;
    expect(on.isConfigured()).toBe(true);
    await expect(on.synthesize({ voice: VOICE, segments: [{ text: '   ' }] })).rejects.toMatchObject({ code: 'INVALID_PARAMS' });
    expect(calls).toHaveLength(0);
  });

  it('one failing group fails the whole clip', async () => {
    const { fn } = makeFetch([() => audio(5), () => jsonRes({ detail: 'nope' }, 401)]);
    const { p } = provider(fn, { maxParallel: 1 });
    await expect(
      p.synthesize({ voice: VOICE, segments: [{ text: 'a', pauseAfterSec: 1 }, { text: 'b' }] }),
    ).rejects.toMatchObject({ retryable: false });
  });
});

describe('ElevenLabsVoiceProvider.listVoices', () => {
  it('maps voices to VoiceDto and skips unusable ids', async () => {
    const { fn, calls } = makeFetch([
      () =>
        jsonRes(
          {
            voices: [
              { voice_id: 'v1', name: 'Linh', labels: { gender: 'female', accent: 'vietnamese', n: 3 }, preview_url: 'https://x/p.mp3' },
              { voice_id: 'v2', name: '', labels: {}, preview_url: null },
              { voice_id: 'bad id!', name: 'Nope' },
              { name: 'no id' },
            ],
          },
          200,
        ),
    ]);
    const voices = await provider(fn).p.listVoices();
    expect(calls[0]!.url).toBe('https://api.elevenlabs.io/v1/voices');
    expect(calls[0]!.init.method).toBe('GET');
    expect((calls[0]!.init.headers as Record<string, string>)['xi-api-key']).toBe(KEY);
    expect(voices).toEqual([
      { voiceId: 'v1', name: 'Linh', labels: { gender: 'female', accent: 'vietnamese' }, previewUrl: 'https://x/p.mp3' },
      { voiceId: 'v2', name: 'v2', previewUrl: null },
    ]);
  });

  it('retries a transient failure', async () => {
    const { fn, calls } = makeFetch([() => jsonRes({}, 502), () => jsonRes({ voices: [] }, 200)]);
    await expect(provider(fn).p.listVoices()).resolves.toEqual([]);
    expect(calls).toHaveLength(2);
  });
});

describe('stub voice', () => {
  it('returns a valid silent mp3 with the real character count and no network', () => {
    const out = synthesizeStubVoice({ segments: [{ text: 'Xin chào các mẹ', pauseAfterSec: 1 }, { text: 'Hôm nay mình review sữa' }] });
    const parsed = parseMp3(out.data)!;
    expect(parsed.frameCount).toBeGreaterThan(0);
    expect(out.durationSec).toBeCloseTo(parsed.durationSec, 2);
    expect(out.characters).toBe(countVoiceCharacters([{ text: 'Xin chào các mẹ' }, { text: 'Hôm nay mình review sữa' }]));
    expect(out.mime).toBe('audio/mpeg');
  });

  it('sizes the fake clip from the text and clamps it', () => {
    expect(estimateSpeechSec([{ text: 'a' }])).toBe(0.5);
    expect(estimateSpeechSec([{ text: 'x'.repeat(140), pauseAfterSec: 2 }, { text: 'y'.repeat(14) }])).toBeCloseTo(13, 5);
    expect(estimateSpeechSec(Array.from({ length: 20 }, () => ({ text: 'x'.repeat(500) })))).toBe(30);
  });
});

// --- T-928: exact voice fidelity (payload, voice detail, models) ---------------------------------

const CUONG = 'oDwTDN34TJi6YiaJ8uzb';

describe('T-928: TTS payload', () => {
  it('sends language_code only when given, and voice_settings only with the overridden fields', async () => {
    const { fn, calls } = makeFetch([() => audio(10)]);
    const { p } = provider(fn);
    await p.synthesize({ voice: { ...VOICE, voiceId: CUONG, modelId: 'eleven_v4' }, languageCode: 'vi', segments: [{ text: 'Xin chào' }] });
    // No override at all: voice_settings is absent (ElevenLabs uses the voice's saved settings).
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({ text: 'Xin chào', model_id: 'eleven_v4', language_code: 'vi' });
    expect(Object.keys(JSON.parse(String(calls[0]!.init.body)))).not.toContain('voice_settings');
  });

  it('a partial override sends only the overridden fields', async () => {
    const { fn, calls } = makeFetch([() => audio(10)]);
    const { p } = provider(fn);
    await p.synthesize({ voice: { ...VOICE, modelId: 'eleven_v4', speed: 1.1 }, languageCode: 'vi', segments: [{ text: 'a' }] });
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({
      text: 'a',
      model_id: 'eleven_v4',
      language_code: 'vi',
      voice_settings: { speed: 1.1 },
    });
    const both = makeFetch([() => audio(10)]);
    await provider(both.fn).p.synthesize({ voice: { ...VOICE, modelId: 'eleven_v4', stability: 0.3, style: 0 }, segments: [{ text: 'a' }] });
    expect(JSON.parse(String(both.calls[0]!.init.body))).toEqual({
      text: 'a',
      model_id: 'eleven_v4',
      voice_settings: { stability: 0.3, style: 0 },
    });
  });

  it('buildTtsBody keeps a falsy override (0) and omits language_code when absent', () => {
    expect(buildTtsBody('x', { style: 0 }, 'eleven_v4')).toEqual({ text: 'x', model_id: 'eleven_v4', voice_settings: { style: 0 } });
    expect(buildTtsBody('x', {}, 'eleven_v4', '')).toEqual({ text: 'x', model_id: 'eleven_v4' });
  });

  it('every request of a multi-group clip carries the same model and language', async () => {
    const { fn, calls } = makeFetch([() => audio(10)]);
    const { p } = provider(fn);
    await p.synthesize({
      voice: { ...VOICE, modelId: 'eleven_v4' },
      languageCode: 'vi',
      segments: [{ text: 'a', pauseAfterSec: 0.5 }, { text: 'b' }],
    });
    expect(calls).toHaveLength(2);
    for (const call of calls) {
      const body = JSON.parse(String(call.init.body));
      expect(body.model_id).toBe('eleven_v4');
      expect(body.language_code).toBe('vi');
    }
  });
});

const VOICE_DETAIL = {
  voice_id: CUONG,
  name: 'Cuong - Southern Vietnamese Cinematic',
  settings: { stability: 0.5, similarity_boost: 0.75, style: 0, speed: 1, use_speaker_boost: true },
  verified_languages: [
    { language: 'vi', model_id: 'eleven_v4', preview_url: 'https://x/v4.mp3' },
    { language: 'vi', model_id: 'eleven_v4_eval' },
    { language: 'vi', model_id: 'eleven_v4_turbo' },
    { language: 'vi', model_id: 'eleven_v4_exp' },
    { language: 'en', model_id: 'eleven_multilingual_v2' },
    { language: 'vi', model_id: 'eleven_v4' },
  ],
};

describe('T-928: voice detail and models', () => {
  it('getVoiceDetail reads the saved settings and the verified languages', async () => {
    const { fn, calls } = makeFetch([() => jsonRes(VOICE_DETAIL, 200)]);
    const detail = await provider(fn).p.getVoiceDetail(CUONG);
    expect(calls[0]!.url).toBe(`https://api.elevenlabs.io/v1/voices/${CUONG}?with_settings=true`);
    expect(calls[0]!.init.method).toBe('GET');
    expect(detail.name).toBe('Cuong - Southern Vietnamese Cinematic');
    expect(detail.settings).toEqual({ stability: 0.5, similarityBoost: 0.75, style: 0, speed: 1, useSpeakerBoost: true });
    expect(verifiedModelsFor(detail.verifiedLanguages)).toEqual(['eleven_v4', 'eleven_v4_eval', 'eleven_v4_turbo', 'eleven_v4_exp']);
    expect(verifiedModelsFor(detail.verifiedLanguages, 'en')).toEqual(['eleven_multilingual_v2']);
  });

  it('getVoiceDetail: unknown voice (404) is not retried; bad id is refused without a request', async () => {
    const notFound = makeFetch([() => jsonRes({ detail: { status: 'voice_not_found', message: 'nope' } }, 404)]);
    await expect(provider(notFound.fn).p.getVoiceDetail(CUONG)).rejects.toMatchObject({ retryable: false });
    expect(notFound.calls).toHaveLength(1);
    const none = makeFetch([() => jsonRes({}, 200)]);
    await expect(provider(none.fn).p.getVoiceDetail('bad id/../x')).rejects.toMatchObject({ code: 'INVALID_PARAMS' });
    expect(none.calls).toHaveLength(0);
  });

  it('getVoiceDetail tolerates a voice without settings or verified languages', async () => {
    const { fn } = makeFetch([() => jsonRes({ voice_id: 'v1', name: '' }, 200)]);
    expect(await provider(fn).p.getVoiceDetail('v1')).toEqual({ voiceId: 'v1', name: 'v1', settings: null, verifiedLanguages: [] });
    expect(verifiedLanguagesOf(null)).toEqual([]);
  });

  it('listModels keeps TTS models, their languages and character_cost_multiplier', async () => {
    const { fn, calls } = makeFetch([
      () =>
        jsonRes(
          [
            { model_id: 'eleven_v4', name: 'Eleven v4', can_do_text_to_speech: true, character_cost_multiplier: 1, maximum_text_length_per_request: 100000, languages: [{ language_id: 'vi', name: 'Vietnamese' }, { language_id: 'en', name: 'English' }] },
            { model_id: 'eleven_v4_turbo', name: 'Eleven v4 Turbo', can_do_text_to_speech: true, character_cost_multiplier: 0.5, languages: [{ language_id: 'vi' }] },
            { model_id: 'eleven_multilingual_v2', name: 'Multilingual v2', can_do_text_to_speech: true, character_cost_multiplier: 1, languages: [{ language_id: 'en' }] },
            { model_id: 'eleven_multilingual_sts_v2', name: 'STS', can_do_text_to_speech: false, languages: [] },
            { name: 'broken' },
          ],
          200,
        ),
    ]);
    const models = await provider(fn).p.listModels();
    expect(calls[0]!.url).toBe('https://api.elevenlabs.io/v1/models');
    expect(models.map((m) => m.modelId)).toEqual(['eleven_v4', 'eleven_v4_turbo', 'eleven_multilingual_v2']);
    expect(models[0]).toEqual({ modelId: 'eleven_v4', name: 'Eleven v4', languages: ['vi', 'en'], costMultiplier: 1, maxChars: 100000 });
    expect(models[1]!.costMultiplier).toBe(0.5);
    expect(models[2]!.languages).toEqual(['en']);
  });

  it('listVoices carries the Vietnamese verified models of each voice', async () => {
    const { fn } = makeFetch([() => jsonRes({ voices: [VOICE_DETAIL, { voice_id: 'v2', name: 'x' }] }, 200)]);
    const voices = await provider(fn).p.listVoices();
    expect(voices[0]).toMatchObject({ voiceId: CUONG, verifiedModels: ['eleven_v4', 'eleven_v4_eval', 'eleven_v4_turbo', 'eleven_v4_exp'] });
    expect(voices[1]).not.toHaveProperty('verifiedModels');
  });

  it('detail/models need a key', async () => {
    const { fn, calls } = makeFetch([() => jsonRes({}, 200)]);
    const p = new ElevenLabsVoiceProvider({ fetch: fn });
    await expect(p.getVoiceDetail(CUONG)).rejects.toMatchObject({ code: 'PROVIDER_ERROR' });
    await expect(p.listModels()).rejects.toMatchObject({ code: 'PROVIDER_ERROR' });
    expect(calls).toHaveLength(0);
  });
});
