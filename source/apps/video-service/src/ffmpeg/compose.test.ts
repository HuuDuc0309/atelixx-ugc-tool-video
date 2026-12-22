import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildGainExpression, buildMixGraph, composeVideo, mergeSpeech } from './compose.js';
import { ComposeFailure } from './errors.js';
import { HAS_FFMPEG, SAMPLE_MP4, bandLevelDb, makeVideoWithMusic, makeVoice, streamCounts, tools } from './media.test-util.js';
import { probe } from './probe.js';
import { runCommand } from './run.js';

// ffmpeg runs are slow on a loaded machine (CI, parallel agents)
vi.setConfig({ testTimeout: 90_000, hookTimeout: 90_000 });

const mix = { videoVolume: 1, duckedVideoVolume: 0.3, voiceVolume: 1 };

describe('ducking expression (pure)', () => {
  it('is a constant gain without speech', () => {
    expect(buildGainExpression([], mix)).toBe('1.000');
  });

  it('ramps down before the voice and up after it, one envelope per speech interval', () => {
    const expr = buildGainExpression([{ start: 1, end: 2 }, { start: 5, end: 6 }], mix, { attackSec: 0.25, releaseSec: 0.5 });
    expect(expr).toContain('1.000-(1.000-0.300)*max(');
    expect(expr).toContain('(t-(0.750))/0.250'); // starts going down 0.25 s before the voice
    expect(expr).toContain('((2.500)-t)/0.500'); // back up 0.5 s after it
  });

  it('merges speech separated by a short pause so the music does not pump', () => {
    const merged = mergeSpeech([{ start: 0, end: 1 }, { start: 1.3, end: 2 }, { start: 4, end: 5 }], 0.6);
    expect(merged).toEqual([{ start: 0, end: 2 }, { start: 4, end: 5 }]);
  });

  it('the graph copes with a video that has no audio', () => {
    const g = buildMixGraph({ videoHasAudio: false, gainExpression: '1.000', voiceVolume: 1, videoDurationSec: 2 });
    expect(g).not.toContain('[0:a]');
    expect(g).toContain('apad=whole_dur=2.000[out]');
  });
});

describe('runCommand', () => {
  it('kills a process that exceeds the budget with COMPOSE_TIMEOUT', async () => {
    const err = await runCommand(process.execPath, ['-e', 'setTimeout(()=>{}, 10000)'], { timeoutMs: 300 }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ComposeFailure);
    expect((err as ComposeFailure).code).toBe('COMPOSE_TIMEOUT');
  });

  it('reports a failing exit as COMPOSE_FAILED with the last stderr line', async () => {
    const err = await runCommand(process.execPath, ['-e', 'console.error("boom line"); process.exit(3)']).catch((e: unknown) => e);
    expect((err as ComposeFailure).code).toBe('COMPOSE_FAILED');
    expect((err as ComposeFailure).message).toContain('exit code 3');
    expect((err as ComposeFailure).message).toContain('boom line');
  });

  it('reports a missing binary as COMPOSE_FAILED', async () => {
    const err = await runCommand('definitely-not-a-binary-xyz', []).catch((e: unknown) => e);
    expect((err as ComposeFailure).code).toBe('COMPOSE_FAILED');
  });
});

describe.skipIf(!HAS_FFMPEG)('composeVideo (ffmpeg)', () => {
  let dir: string;
  beforeAll(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'compose-test-'));
  });
  afterAll(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('puts the voice on a video that has no audio (sample.mp4): 1 video + 1 audio, same length', async () => {
    const voice = path.join(dir, 'vo-short.wav');
    makeVoice(voice, [['silence', 0.3], ['tone', 1], ['silence', 0.2]]);
    const out = path.join(dir, 'out-noaudio.mp4');
    const video = await probe(SAMPLE_MP4, tools);
    expect(video.hasAudio).toBe(false);

    await composeVideo({
      videoFile: SAMPLE_MP4, voiceFile: voice, voiceDurationSec: 1.5, videoDurationSec: video.durationSec,
      videoHasAudio: false, outputFile: out, mix, tools,
    });

    const counts = streamCounts(out);
    expect(counts.video).toBe(1);
    expect(counts.audio).toBe(1);
    expect(Math.abs(counts.duration - video.durationSec)).toBeLessThan(0.15);
    // the voice is audible where it speaks and absent where it does not
    expect(bandLevelDb(out, 440, 0.45, 0.7)).toBeGreaterThan(-25);
    expect(bandLevelDb(out, 440, 1.7, 0.25)).toBeLessThan(-45);
  });

  it('keeps the music, ducks it while the voice speaks and brings it back after', async () => {
    const videoFile = path.join(dir, 'music.mp4');
    makeVideoWithMusic(videoFile, 4);
    const voice = path.join(dir, 'vo-mid.wav');
    makeVoice(voice, [['silence', 0.5], ['tone', 1], ['silence', 0.5]]); // speaks 0.5..1.5 s
    const out = path.join(dir, 'out-music.mp4');
    const video = await probe(videoFile, tools);
    expect(video.hasAudio).toBe(true);

    await composeVideo({
      videoFile, voiceFile: voice, voiceDurationSec: 2, videoDurationSec: video.durationSec,
      videoHasAudio: true, outputFile: out, mix, tools,
    });

    const counts = streamCounts(out);
    expect(counts.video).toBe(1);
    expect(counts.audio).toBe(1);
    expect(Math.abs(counts.duration - video.durationSec)).toBeLessThan(0.15);

    const musicDucked = bandLevelDb(out, 220, 0.75, 0.5); // inside the voice
    const musicFree = bandLevelDb(out, 220, 3.0, 0.8); // long after it
    const voiceLevel = bandLevelDb(out, 440, 0.75, 0.5);
    // 0.3 linear = -10.5 dB
    expect(musicFree - musicDucked).toBeGreaterThan(8);
    expect(musicFree - musicDucked).toBeLessThan(13);
    // the voice is clearly louder than the (ducked) music, and the music is back to full later
    expect(voiceLevel - musicDucked).toBeGreaterThan(6);
    // ...and no voice is left after it (440 Hz band is only filter leakage of the 220 Hz music)
    expect(musicFree - bandLevelDb(out, 440, 3.0, 0.8)).toBeGreaterThan(20);
  });

  it('never makes the output longer than the video, even with a voice that is longer', async () => {
    const videoFile = path.join(dir, 'music2.mp4');
    makeVideoWithMusic(videoFile, 2);
    const voice = path.join(dir, 'vo-long.wav');
    makeVoice(voice, [['tone', 3]]);
    const out = path.join(dir, 'out-long.mp4');
    await composeVideo({
      videoFile, voiceFile: voice, voiceDurationSec: 3, videoDurationSec: 2,
      videoHasAudio: true, outputFile: out, mix, tools,
    });
    expect(streamCounts(out).duration).toBeLessThan(2.15);
  });
});
