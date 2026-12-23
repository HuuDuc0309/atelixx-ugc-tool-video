// End-to-end of the voice-over tail (T-927, async voice T-928), with the real pieces wherever they are cheap:
//   agent tool `generate_voice` → real voice service accepts + queues `voice.generate`; the worker body
//   (`processJob`) runs the real ElevenLabs adapter (fake `fetch`, a real mp3)
//   media worker (`runMediaVideoJob`) → a "provider" returning a real mp4 with background music, real ffprobe
//   join → `video.compose` job → the REAL video-service processor (built dist) with real ffmpeg
//   result → compose service → run closed, costs, credit
// Mongo/Redis/MinIO are in-memory stand-ins. Skipped when ffmpeg or the video-service build is missing.
// (video-service is loaded dynamically from its build output: apps never import each other statically.)
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Readable } from 'node:stream';
import {
  RUN_COMPLETED_MESSAGE,
  type Generation,
  type GenerationOutput,
  type VideoComposeJob,
  type VideoComposeResult,
  type VoiceGenerateJob,
} from '@ugc/core';
import { ElevenLabsVoiceProvider, probeVideo, type VideoProvider } from '@ugc/providers';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { runMediaVideoJob, type Deps as MediaDeps } from '../workers/media-video.js';
import { createWorld } from './compose-harness.test-util.js';
import { createVoiceService } from './voice.js';

const VIDEO_SERVICE_DIST = new URL('../../../video-service/dist/', import.meta.url);

function binOk(bin: string): boolean {
  try {
    return spawnSync(bin, ['-version'], { stdio: 'ignore', timeout: 10_000 }).status === 0;
  } catch {
    return false;
  }
}
const READY = binOk('ffmpeg') && binOk('ffprobe') && existsSync(new URL('processor.js', VIDEO_SERVICE_DIST));

function ff(args: string[]): string {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-nostdin', '-y', ...args], { encoding: 'utf8', timeout: 60_000 });
  if (r.status !== 0) throw new Error(`ffmpeg failed: ${r.stderr.slice(-300)}`);
  return r.stderr;
}
const bandDb = (file: string, hz: number, start: number, dur: number): number => {
  const stderr = ff(['-ss', String(start), '-t', String(dur), '-i', file, '-vn', '-af', `bandpass=f=${hz}:width_type=h:w=60,volumedetect`, '-f', 'null', '-']);
  const m = /mean_volume:\s*(-?[\d.]+|-inf) dB/.exec(stderr);
  return m && m[1] !== '-inf' ? Number(m[1]) : -120;
};
function streams(file: string): { video: number; audio: number; duration: number } {
  const r = spawnSync('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file], { encoding: 'utf8' });
  const j = JSON.parse(r.stdout) as { streams: { codec_type: string }[]; format: { duration: string } };
  return { video: j.streams.filter((s) => s.codec_type === 'video').length, audio: j.streams.filter((s) => s.codec_type === 'audio').length, duration: Number(j.format.duration) };
}

describe.skipIf(!READY)('voice-over run end to end (fake ElevenLabs + fake video provider + real ffmpeg)', () => {
  vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });
  let dir: string;
  let videoBytes: Buffer;
  let toneMp3: Buffer; // what the fake ElevenLabs answers for every request: 1.2 s of 440 Hz tone
  let processComposeJob: (data: unknown, deps: Record<string, unknown>, ctx?: { canRetry: boolean }) => Promise<{ result: VideoComposeResult | null }>;

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'ugc-e2e-voice-'));
    const video = join(dir, 'video.mp4');
    ff([
      '-f', 'lavfi', '-i', 'testsrc=size=180x320:rate=24:duration=4',
      '-f', 'lavfi', '-i', 'sine=frequency=220:sample_rate=48000:duration=4,volume=0.5',
      '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', video,
    ]);
    videoBytes = await readFile(video);
    const tone = join(dir, 'tone.mp3');
    ff(['-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=44100:duration=1.2,volume=0.8', '-ac', '1', '-c:a', 'libmp3lame', '-b:a', '128k', tone]);
    toneMp3 = await readFile(tone);
    ({ processComposeJob } = (await import(pathToFileURL(join(VIDEO_SERVICE_DIST.pathname.replace(/^\/([A-Za-z]:)/, '$1'), 'processor.js')).href)) as never);
  });
  afterAll(async () => {
    vi.unstubAllGlobals();
    await rm(dir, { recursive: true, force: true });
  });

  /** One run of the whole flow. `order` = which of voice / video finishes first. */
  async function setup(opts: { segments: number; pauseSec?: number; order: 'voice-first' | 'video-first'; corruptVoice?: boolean }) {
    const w = createWorld({ debug: true, templateHasVoice: true, runAgentFinished: false });
    w.project.stub = false;
    const objects = new Map<string, Buffer>();
    const svc = w.service();
    // storage seen by the api (voice service, media worker, compose service)
    const storage = {
      async putObject(key: string, body: Buffer | string) {
        objects.set(key, Buffer.isBuffer(body) ? body : Buffer.from(body));
        w.objects.set(key, objects.get(key)!.length);
      },
      async getObject(key: string) {
        return Readable.from(objects.get(key) ?? Buffer.alloc(0));
      },
      async statObject(key: string) {
        const body = objects.get(key);
        if (!body) throw new Error(`missing ${key}`);
        return { size: body.length };
      },
    };
    w.deps.storage = storage as never;

    // --- ElevenLabs: a fake `fetch` answering with a real tone mp3 -----------------------------
    const ttsBodies: Record<string, unknown>[] = [];
    vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/text-to-speech/')) {
        ttsBodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
        return new Response(opts.corruptVoice ? Buffer.from('not an mp3 at all') : toneMp3, { status: 200, headers: { 'content-type': 'audio/mpeg' } });
      }
      if (url.endsWith('/v1/models')) {
        return Response.json([{ model_id: 'eleven_v4', name: 'v4', can_do_text_to_speech: true, character_cost_multiplier: 1, languages: [{ language_id: 'vi' }] }]);
      }
      return Response.json({ voice_id: 'voice_real', name: 'Giọng', settings: null, verified_languages: [{ language: 'vi', model_id: 'eleven_v4' }] });
    });
    const queued: VoiceGenerateJob[] = [];
    const voice = createVoiceService({
      repos: {
        projects: { ...w.repos.projects, getOrThrow: async (id: string) => w.repos.projects.get(id) as never } as never,
        runs: w.repos.runs as never,
        voiceClips: {
          getByRunId: async (rid: string) => w.repos.voiceClips.getByRunId(rid),
          get: async (id: string) => (w.clip?._id === id ? w.clip : null),
          settle: w.repos.voiceClips.settle,
          insert: async (input: Record<string, unknown>) => {
            w.clip = { ...input, createdAt: new Date(w.now.t) } as never;
            return w.clip as never;
          },
        } as never,
      },
      workspace: { getTemplate: async () => ({ slug: 'ugc-v2', voice: { provider: 'elevenlabs', voiceId: 'voice_real' } }) as never },
      storage: storage as never,
      provider: new ElevenLabsVoiceProvider({ apiKey: 'xi-test-key', maxRetries: 0, defaultModelId: 'eleven_v4' }),
      usdPer1kChars: 0.22,
      defaultModelId: 'eleven_v4',
      languageCode: 'vi',
      enqueueVoice: async (job) => {
        queued.push(job);
      },
      debugStep: w.deps.debugStep!,
      onClipSettled: (runId) => svc.onVoiceSettled(runId),
      logger: { warn: vi.fn(), error: vi.fn() },
    });
    /** The agent tool: accepted at once, nothing synthesized yet (the clip is `pending`). */
    const callVoice = () =>
      voice.generateVoice({
        projectId: w.project._id,
        runId: w.run._id,
        segments: Array.from({ length: opts.segments }, (_, i) => ({ text: `Câu số ${i + 1} của lời đọc`, ...(opts.pauseSec ? { pauseAfterSec: opts.pauseSec } : {}) })),
      });
    /** The `voice.generate` worker takes the queued job. */
    const runVoiceWorker = () => voice.processJob(queued.at(-1));

    // --- media worker with a provider returning the real mp4 ---------------------------------------
    const provider: VideoProvider = {
      id: 'gemini',
      models: () => [],
      isConfigured: () => true,
      generate: async () => ({ data: videoBytes, mime: 'video/mp4', durationSec: 4, providerJobId: 'fake-1', providerCost: { amount: 0.2, currency: 'USD' } }),
    };
    w.generation.status = 'queued';
    w.generation.startedAt = null;
    w.generation.referenceImageIds = ['img1'];
    w.project.referenceImages = [{ id: 'img1', slot: 'product', mime: 'image/png', size: 3, key: `projects/${w.project._id}/inputs/img1.png`, createdAt: new Date() }];
    const ledger: string[] = [];
    const mediaDeps: MediaDeps = {
      repos: {
        projects: { get: async () => w.project } as never,
        generations: {
          claim: async () => {
            if (w.generation.status !== 'queued') return null;
            w.generation.status = 'running';
            w.generation.startedAt = new Date();
            return { ...w.generation };
          },
          requeue: async () => false,
          markSucceeded: async (_id: string, result: { output: GenerationOutput; actualCost: number; providerJobId?: string | null; providerCost?: Generation['providerCost'] }) => {
            Object.assign(w.generation, result, { status: 'succeeded', finishedAt: new Date() });
            w.objects.set(result.output.key, result.output.sizeBytes);
            return { ...w.generation };
          },
          markFailed: async () => null,
        },
        events: w.repos.events,
      },
      storage: storage as never,
      getVideoProvider: () => provider,
      probe: probeVideo,
      credit: {
        reserve: vi.fn(),
        finalize: vi.fn(async (estimated: number, actual: number) => {
          ledger.push(`deduct(${estimated},${actual})`);
          return { balance: 0, deduct: {} as never, refund: null };
        }),
        refund: vi.fn(async (amount: number) => {
          ledger.push(`refund(${amount})`);
          return null;
        }),
      },
      creditPerUsd: 1000,
      publisher: w.deps.publisher,
      finalizeRun: w.deps.finalizeRun,
      debugStep: w.deps.debugStep!,
      compose: svc,
      logger: { warn: vi.fn(), error: vi.fn() },
    };
    const runVideo = () => runMediaVideoJob({ generationId: w.generation._id }, mediaDeps);

    /** Play the video-service: take the queued job, run the real processor over our in-memory objects. */
    const runVideoService = async (): Promise<VideoComposeResult> => {
      const job = w.jobs.at(-1) as VideoComposeJob;
      const outcome = await processComposeJob(job, {
        storage: {
          download: async (key: string, dest: string) => {
            const body = objects.get(key);
            if (!body) throw new Error(`input object not found: ${key}`);
            await writeFile(dest, body);
          },
          upload: async (key: string, file: string) => {
            await storage.putObject(key, await readFile(file));
          },
        },
        tools: { ffmpegBin: 'ffmpeg', ffprobeBin: 'ffprobe' },
        timeoutMs: 90_000,
        logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
        workRoot: dir,
      });
      return outcome.result!;
    };
    return { w, svc, objects, callVoice, runVoiceWorker, ttsBodies, queued, runVideo, runVideoService, ledger };
  }

  async function dump(objects: Map<string, Buffer>, key: string): Promise<string> {
    const file = join(dir, `out-${randomUUID()}.mp4`);
    await writeFile(file, objects.get(key)!);
    return file;
  }

  it('voice first, then video: mixed video delivered, raw kept, USD costs and voice credit exact', async () => {
    const t = await setup({ segments: 2, pauseSec: 0.3, order: 'voice-first' });
    const { w } = t;

    const accepted = await t.callVoice();
    expect(accepted).toEqual({ audioId: expect.any(String), accepted: true }); // no audio facts for the agent
    expect(w.clip?.status).toBe('pending');
    expect(t.ttsBodies).toHaveLength(0); // nothing synthesized inside the tool call
    expect((await t.runVoiceWorker()).status).toBe('succeeded');
    const voiceRes = { characters: w.clip!.characters, costUsd: w.clip!.costUsd };
    expect(voiceRes.characters).toBe('Câu số 1 của lời đọc'.length * 2);
    expect(voiceRes.costUsd).toBeCloseTo((voiceRes.characters * 0.22) / 1000, 6);
    // the exact request: the resolved model + language, and NO voice_settings (the voice's saved ones apply)
    expect(t.ttsBodies[0]).toMatchObject({ model_id: 'eleven_v4', language_code: 'vi' });
    expect(t.ttsBodies[0]).not.toHaveProperty('voice_settings');
    expect(w.clip?.modelId).toBe('eleven_v4');
    expect(w.jobs).toHaveLength(0); // video not ready: join waits

    await t.runVideo();
    expect(w.generation.status).toBe('succeeded');
    expect(w.generation.compose?.status).toBe('pending');
    expect(w.jobs).toHaveLength(1);
    expect(w.finalized).toHaveLength(0); // the run is NOT closed before the compose result
    expect(w.published).toHaveLength(0);

    const result = await t.runVideoService();
    expect(result.status).toBe('succeeded');
    expect(await t.svc.handleResult(result)).toEqual({ handled: 'succeeded' });

    // run closed once, in the contract order
    expect(w.finalized).toEqual([{ runId: w.run._id, status: 'completed', error: null, assistantMessage: RUN_COMPLETED_MESSAGE }]);
    expect(w.published.map((e) => e.type)).toEqual(['status', 'artifact.created']);
    // output = composed mp4, rawOutput = the original
    expect(w.generation.output?.key).toBe(w.composedKey);
    expect(w.generation.rawOutput?.key).toBe(`projects/${w.project._id}/generations/${w.generation._id}/video.mp4`);
    expect(w.generation.compose).toMatchObject({ status: 'succeeded', outputKey: w.composedKey });
    expect(w.generation.warnings).toBeUndefined();
    // the delivered file really carries the voice on top of the music, and keeps the video length
    const composed = await dump(t.objects, w.composedKey);
    const raw = await dump(t.objects, w.generation.rawOutput!.key);
    const info = streams(composed);
    expect(info.video).toBe(1);
    expect(info.audio).toBe(1);
    expect(info.duration).toBeCloseTo(4, 0);
    // the voice (440 Hz) is in the delivered video and not in the original (music is 220 Hz)
    expect(bandDb(composed, 440, 0.2, 1)).toBeGreaterThan(bandDb(raw, 440, 0.2, 1) + 15);
    expect(bandDb(composed, 220, 3.2, 0.6)).toBeGreaterThan(-35); // music is still there where nobody speaks
    // USD costs and credit: video 0.2 USD (deduct at the media worker), voice charged on top
    expect(w.generation.costs).toEqual({ videoUsd: 0.2, voiceUsd: voiceRes.costUsd, totalUsd: Math.round((0.2 + voiceRes.costUsd) * 1e6) / 1e6 });
    expect(t.ledger).toEqual(['deduct(800,200)']);
    expect(w.charges).toEqual([{ amount: Math.round(voiceRes.costUsd * 1000 * 1e6) / 1e6, note: 'voice-over' }]);
    // debug timeline the admin console reads
    expect(w.names()).toEqual([
      'voice_queued', 'voice_started', 'voice_generated', 'media_job_status', 'media_job_status', 'compose_started', 'compose_succeeded', 'voice_charged', 'run_finished',
    ]);
  });

  it('video first, then voice: same result (the clip completes the join)', async () => {
    const t = await setup({ segments: 2, order: 'video-first' });
    const { w } = t;
    await t.runVideo();
    expect(w.jobs).toHaveLength(0);
    expect(w.finalized).toHaveLength(0); // still waiting for the voice (agent has not finished)
    expect(w.names()).toContain('compose_waiting_voice');

    await t.callVoice();
    expect(w.jobs).toHaveLength(0); // accepted but still `pending`: the join keeps waiting for the worker
    expect(w.finalized).toHaveLength(0);
    expect((await t.runVoiceWorker()).status).toBe('succeeded');
    expect(w.jobs).toHaveLength(1); // the worker settling the clip wakes the join
    expect(w.generation.compose?.status).toBe('pending');

    expect(await t.svc.handleResult(await t.runVideoService())).toEqual({ handled: 'succeeded' });
    expect(w.finalized).toHaveLength(1);
    expect(w.generation.output?.key).toBe(w.composedKey);
  });

  it('video done while the clip is pending: waits, never delivers the raw video early; deadline -> raw video + VOICE_FAILED', async () => {
    const t = await setup({ segments: 1, order: 'video-first' });
    const { w } = t;
    await t.callVoice();
    await t.runVideo();
    expect(w.finalized).toHaveLength(0);
    expect(w.names()).toContain('compose_waiting_voice');
    // The worker never answers: the watchdog tick past the deadline fails the clip and delivers the video.
    w.now.t += 181_000;
    await t.svc.reconcile();
    expect(w.clip?.status).toBe('failed');
    expect(w.generation.compose?.status).toBe('skipped');
    expect(w.generation.warnings?.map((x) => x.code)).toEqual(['VOICE_FAILED']);
    expect(w.finalized).toHaveLength(1);
    expect(w.generation.output?.key).toContain('/video.mp4');
    // a worker that wakes up later changes nothing
    expect((await t.runVoiceWorker()).status).toBe('skipped');
    expect(t.ttsBodies).toHaveLength(0);
  });

  it('a voice longer than the video is fitted by the real fitAudio; the result keeps the video length', async () => {
    // 5 x 1.2 s tone + 5 x 0.4 s pauses = 8 s of voice for a 4 s video
    const t = await setup({ segments: 5, pauseSec: 0.4, order: 'voice-first' });
    const { w } = t;
    await t.callVoice();
    await t.runVoiceWorker();
    await t.runVideo();
    expect(w.jobs[0]!.fit.maxDurationSec).toBeCloseTo(4, 0);
    const result = await t.runVideoService();
    expect(result.status).toBe('succeeded');
    await t.svc.handleResult(result);
    const fit = w.generation.compose?.fitApplied;
    expect(fit).toBeDefined();
    expect((fit?.removedSec ?? 0) + (fit?.hardTrimmedSec ?? 0) + (fit?.tempoApplied ? 1 : 0)).toBeGreaterThan(0);
    const composed = await dump(t.objects, w.composedKey);
    expect(streams(composed).duration).toBeLessThanOrEqual(4.3);
    expect(w.debug.find((d) => d.name === 'compose_succeeded')?.output).toMatchObject({ fitApplied: expect.any(Object) });
  });

  it('compose fails (unusable voice file) → the ORIGINAL video is delivered with COMPOSE_FAILED, run still completed', async () => {
    const t = await setup({ segments: 1, order: 'voice-first' });
    const { w } = t;
    await t.callVoice();
    await t.runVoiceWorker();
    // the stored clip turned out unreadable by ffmpeg (storage corruption)
    t.objects.set(w.clip!.key!, Buffer.from('definitely not audio'));
    await t.runVideo();
    const result = await t.runVideoService();
    expect(result.status).toBe('failed');
    expect(await t.svc.handleResult(result)).toEqual({ handled: 'failed' });

    expect(w.generation.output?.key).toBe(`projects/${w.project._id}/generations/${w.generation._id}/video.mp4`);
    expect(w.generation.compose?.status).toBe('failed');
    expect(w.generation.warnings?.map((x) => x.code)).toEqual(['COMPOSE_FAILED']);
    expect(w.finalized).toEqual([{ runId: w.run._id, status: 'completed', error: null, assistantMessage: RUN_COMPLETED_MESSAGE }]);
    expect(w.charges).toHaveLength(0); // the voice never reached the customer
    expect(w.generation.costs?.voiceUsd).toBeGreaterThan(0); // but it was really spent: recorded
    expect(w.debug.find((d) => d.name === 'compose_failed')?.output).toMatchObject({ error: { code: expect.any(String) } });
  });

  it('voice synthesis fails (ElevenLabs down) → raw video delivered at once with VOICE_FAILED, no compose job', async () => {
    const t = await setup({ segments: 1, order: 'voice-first' });
    const { w } = t;
    vi.stubGlobal('fetch', async () => new Response('upstream error', { status: 500 }));
    await t.callVoice(); // accepted: the failure happens in the worker, the agent never hears about it
    expect((await t.runVoiceWorker()).status).toBe('failed');
    expect(w.clip).toMatchObject({ status: 'failed', error: { code: 'PROVIDER_ERROR' } });
    await t.runVideo();
    expect(w.jobs).toHaveLength(0);
    expect(w.generation.compose?.status).toBe('skipped');
    expect(w.generation.warnings?.map((x) => x.code)).toEqual(['VOICE_FAILED']);
    expect(w.generation.output?.key).toContain('/video.mp4');
    expect(w.finalized).toHaveLength(1);
    expect(w.generation.costs).toEqual({ videoUsd: 0.2, voiceUsd: 0, totalUsd: 0.2 });
    expect(w.charges).toHaveLength(0);
    expect(t.ledger).toEqual(['deduct(800,200)']);
  });
});
