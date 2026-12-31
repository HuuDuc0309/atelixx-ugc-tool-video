import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { VideoComposeResultSchema, composedVideoKey, voiceClipKey, type VideoComposeJob } from '@ugc/core';
import { UnrecoverableError } from 'bullmq';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ComposeFailure, TransientComposeError } from './ffmpeg/errors.js';
import { HAS_FFMPEG, SAMPLE_MP4, makeVideoWithMusic, makeVoice, streamCounts, tools } from './ffmpeg/media.test-util.js';
import { processComposeJob, type ProcessorDeps } from './processor.js';
import type { ComposeStorage } from './storage.js';
import { createComposeHandler } from './worker.js';

// ffmpeg runs are slow on a loaded machine (CI, parallel agents)
vi.setConfig({ testTimeout: 90_000, hookTimeout: 90_000 });

const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };

/** In-memory MinIO stand-in that mirrors `createComposeStorage` error semantics. */
function fakeStorage(objects: Map<string, Buffer>, opts: { failDownload?: boolean } = {}): ComposeStorage {
  return {
    async download(key, dest) {
      if (opts.failDownload) throw new TransientComposeError('minio down');
      const body = objects.get(key);
      if (!body) throw new ComposeFailure('COMPOSE_INPUT_INVALID', `input object not found: ${key}`);
      await writeFile(dest, body);
    },
    async upload(key, file) {
      objects.set(key, await readFile(file));
    },
  };
}

function makeJob(overrides: Partial<VideoComposeJob> = {}): VideoComposeJob {
  const projectId = randomUUID();
  const generationId = randomUUID();
  return {
    generationId,
    runId: randomUUID(),
    projectId,
    videoKey: `projects/${projectId}/generations/${generationId}/video.mp4`,
    voiceKey: voiceClipKey(projectId, randomUUID()),
    outputKey: composedVideoKey(projectId, generationId),
    mix: { videoVolume: 1, duckedVideoVolume: 0.3, voiceVolume: 1 },
    fit: { mode: 'trim-silence', maxDurationSec: 2 },
    ...overrides,
  };
}

describe.skipIf(!HAS_FFMPEG)('processComposeJob (ffmpeg, fake storage)', () => {
  let dir: string;
  let workRoot: string;
  let sampleBytes: Buffer;
  let musicBytes: Buffer;
  let voiceMp3: Buffer;
  let longVoiceMp3: Buffer;

  beforeAll(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'proc-test-'));
    sampleBytes = await readFile(SAMPLE_MP4);
    const music = path.join(dir, 'music.mp4');
    makeVideoWithMusic(music, 4);
    musicBytes = await readFile(music);
    const vo = path.join(dir, 'vo.mp3');
    makeVoice(vo, [['silence', 0.2], ['tone', 1], ['silence', 0.2]]);
    voiceMp3 = await readFile(vo);
    // 4 x 1.2 s tone + 3 x 0.9 s gaps = 7.5 s for a 4 s video: needs tempo and a tail cut
    const longVo = path.join(dir, 'vo-long.mp3');
    makeVoice(longVo, [['tone', 1.2], ['silence', 0.9], ['tone', 1.2], ['silence', 0.9], ['tone', 1.2], ['silence', 0.9], ['tone', 1.2]]);
    longVoiceMp3 = await readFile(longVo);
  });
  afterAll(async () => {
    await rm(dir, { recursive: true, force: true });
  });
  beforeEach(async () => {
    workRoot = await mkdtemp(path.join(dir, 'work-'));
    vi.clearAllMocks();
  });

  const deps = (objects: Map<string, Buffer>, extra: Partial<ProcessorDeps> = {}): ProcessorDeps => ({
    storage: fakeStorage(objects),
    tools,
    timeoutMs: 60_000,
    logger,
    workRoot,
    ...extra,
  });

  it('composes the voice into the video, uploads the mp4 and returns a valid succeeded result', async () => {
    const job = makeJob();
    const objects = new Map([[job.videoKey, sampleBytes], [job.voiceKey, voiceMp3]]);

    const { result } = await processComposeJob(job, deps(objects));

    expect(result).toMatchObject({ generationId: job.generationId, runId: job.runId, status: 'succeeded', outputKey: job.outputKey });
    expect(VideoComposeResultSchema.safeParse(result).success).toBe(true);
    if (result?.status !== 'succeeded') throw new Error('expected success');
    expect(result.durationSec).toBeGreaterThan(1.8);
    expect(result.durationSec).toBeLessThan(2.2);
    expect(result.fitApplied).toMatchObject({ removedSec: 0, gaps: 0 });

    const out = path.join(dir, 'result.mp4');
    await writeFile(out, objects.get(job.outputKey) ?? Buffer.alloc(0));
    expect(streamCounts(out)).toMatchObject({ video: 1, audio: 1 });
  });

  it('fits a voice that is longer than the video (gaps, then tempo, then tail) and reports it', async () => {
    const job = makeJob({ videoKey: 'v/long.mp4', fit: { mode: 'trim-silence', maxDurationSec: 4 } });
    const objects = new Map([[job.videoKey, musicBytes], [job.voiceKey, longVoiceMp3]]);

    const { result } = await processComposeJob(job, deps(objects));

    if (result?.status !== 'succeeded') throw new Error(`expected success, got ${JSON.stringify(result)}`);
    expect(result.fitApplied?.gaps).toBe(3);
    expect(result.fitApplied?.removedSec).toBeGreaterThan(1.5);
    expect(result.fitApplied?.tempoApplied).toBeGreaterThan(1);
    expect(result.durationSec).toBeLessThan(4.2);
  });

  it('uses the injected fitAudio (replaceable module)', async () => {
    const job = makeJob();
    const objects = new Map([[job.videoKey, sampleBytes], [job.voiceKey, voiceMp3]]);
    const fitAudio = vi.fn(async (i: { voiceFile: string }) => ({ file: i.voiceFile, durationSec: 1.4, removedSec: 0.25, gaps: 2 }));

    const { result } = await processComposeJob(job, deps(objects, { fitAudio }));

    expect(fitAudio).toHaveBeenCalledOnce();
    if (result?.status !== 'succeeded') throw new Error('expected success');
    expect(result.fitApplied).toEqual({ removedSec: 0.25, gaps: 2 });
  });

  it('passes the job voiceTempo to fitAudio and reports it in fitApplied (T-939)', async () => {
    const job = makeJob({ voiceTempo: 1.3 });
    const objects = new Map([[job.videoKey, sampleBytes], [job.voiceKey, voiceMp3]]);
    const seen: (number | undefined)[] = [];
    const fitAudio = vi.fn(async (i: { voiceFile: string; tempo?: number }) => {
      seen.push(i.tempo);
      return { file: i.voiceFile, durationSec: 1.4, removedSec: 0, gaps: 0, voiceTempo: 1.3 };
    });

    const { result } = await processComposeJob(job, deps(objects, { fitAudio }));

    expect(seen).toEqual([1.3]);
    if (result?.status !== 'succeeded') throw new Error('expected success');
    expect(result.fitApplied).toEqual({ removedSec: 0, gaps: 0, voiceTempo: 1.3 });
  });

  it('removes its temp directory after success and after every kind of failure', async () => {
    const ok = makeJob();
    await processComposeJob(ok, deps(new Map([[ok.videoKey, sampleBytes], [ok.voiceKey, voiceMp3]])));
    const bad = makeJob();
    await processComposeJob(bad, deps(new Map([[bad.videoKey, Buffer.from('not a video')], [bad.voiceKey, voiceMp3]])));
    const missing = makeJob();
    await processComposeJob(missing, deps(new Map()));
    expect(await readdir(workRoot)).toEqual([]);
  });

  it('a corrupt video is a failed result COMPOSE_INPUT_INVALID, not a throw', async () => {
    const job = makeJob();
    const objects = new Map([[job.videoKey, Buffer.from('this is not an mp4 file')], [job.voiceKey, voiceMp3]]);
    const { result } = await processComposeJob(job, deps(objects), { canRetry: true });
    expect(result).toMatchObject({ status: 'failed', error: { code: 'COMPOSE_INPUT_INVALID' } });
    expect(VideoComposeResultSchema.safeParse(result).success).toBe(true);
    expect(objects.has(job.outputKey)).toBe(false);
  });

  it('a corrupt voice is a failed result COMPOSE_INPUT_INVALID', async () => {
    const job = makeJob();
    const objects = new Map([[job.videoKey, sampleBytes], [job.voiceKey, Buffer.from('definitely not an mp3')]]);
    const { result } = await processComposeJob(job, deps(objects), { canRetry: true });
    expect(result).toMatchObject({ status: 'failed', error: { code: 'COMPOSE_INPUT_INVALID' } });
  });

  it('a missing input object is COMPOSE_INPUT_INVALID (no retry)', async () => {
    const job = makeJob();
    const { result } = await processComposeJob(job, deps(new Map([[job.videoKey, sampleBytes]])), { canRetry: true });
    expect(result).toMatchObject({ status: 'failed', error: { code: 'COMPOSE_INPUT_INVALID' } });
  });

  it('a transient storage error is rethrown while BullMQ can retry, reported on the last attempt', async () => {
    const job = makeJob();
    const d = { ...deps(new Map()), storage: fakeStorage(new Map(), { failDownload: true }) };
    await expect(processComposeJob(job, d, { canRetry: true })).rejects.toBeInstanceOf(TransientComposeError);
    const last = await processComposeJob(job, d, { canRetry: false });
    expect(last.result).toMatchObject({ status: 'failed', error: { code: 'COMPOSE_FAILED' } });
  });

  it('ffmpeg exceeding the time budget gives COMPOSE_TIMEOUT', async () => {
    const job = makeJob();
    const objects = new Map([[job.videoKey, sampleBytes], [job.voiceKey, voiceMp3]]);
    const { result } = await processComposeJob(job, deps(objects, { timeoutMs: 1 }));
    expect(result).toMatchObject({ status: 'failed', error: { code: 'COMPOSE_TIMEOUT' } });
  });

  it('a broken ffmpeg install gives COMPOSE_FAILED', async () => {
    const job = makeJob();
    const objects = new Map([[job.videoKey, sampleBytes], [job.voiceKey, voiceMp3]]);
    const { result } = await processComposeJob(job, deps(objects, { tools: { ffmpegBin: 'ffmpeg-missing', ffprobeBin: 'ffprobe-missing' } }));
    expect(result).toMatchObject({ status: 'failed', error: { code: 'COMPOSE_FAILED' } });
  });

  it('handler: publishes the result; retry budget comes from the job attempts', async () => {
    const job = makeJob();
    const objects = new Map([[job.videoKey, sampleBytes], [job.voiceKey, voiceMp3]]);
    const publish = vi.fn(async () => undefined);
    const handle = createComposeHandler(deps(objects), publish);
    await handle({ data: job, attemptsMade: 0, opts: { attempts: 2 } });
    expect(publish).toHaveBeenCalledOnce();
    expect(publish).toHaveBeenCalledWith(expect.objectContaining({ status: 'succeeded', generationId: job.generationId }));

    // transient error: attempt 1 of 2 throws (retry), attempt 2 of 2 publishes a failure
    const flaky = createComposeHandler({ ...deps(new Map()), storage: fakeStorage(new Map(), { failDownload: true }) }, publish);
    await expect(flaky({ data: job, attemptsMade: 0, opts: { attempts: 2 } })).rejects.toBeInstanceOf(TransientComposeError);
    publish.mockClear();
    await flaky({ data: job, attemptsMade: 1, opts: { attempts: 2 } });
    expect(publish).toHaveBeenCalledWith(expect.objectContaining({ status: 'failed', error: expect.objectContaining({ code: 'COMPOSE_FAILED' }) }));
  });
});

describe('processComposeJob payload validation (no ffmpeg needed)', () => {
  const d = (): ProcessorDeps => ({ storage: fakeStorage(new Map()), tools, timeoutMs: 1000, logger });

  it('an invalid payload with usable ids still gets a failed result', async () => {
    const generationId = randomUUID();
    const runId = randomUUID();
    const { result } = await processComposeJob({ generationId, runId, videoKey: '' }, d());
    expect(result).toMatchObject({ generationId, runId, status: 'failed', error: { code: 'COMPOSE_INPUT_INVALID' } });
  });

  it('a payload with no usable ids returns null and the handler marks it unrecoverable (no retry, no result)', async () => {
    const outcome = await processComposeJob({ nonsense: true }, d());
    expect(outcome.result).toBeNull();
    const publish = vi.fn();
    const handle = createComposeHandler(d(), publish);
    await expect(handle({ data: 'garbage', attemptsMade: 0, opts: { attempts: 2 } })).rejects.toBeInstanceOf(UnrecoverableError);
    expect(publish).not.toHaveBeenCalled();
  });
});
