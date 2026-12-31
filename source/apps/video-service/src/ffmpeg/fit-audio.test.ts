import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildTrimGraph, fitAudio, keptSegments, planGapCuts } from './fit-audio.js';
import { HAS_FFMPEG, makeVoice, tools, type Piece } from './media.test-util.js';
import { probe } from './probe.js';
import { invertIntervals, parseSilence } from './silence.js';

// ffmpeg runs are slow on a loaded machine (CI, parallel agents)
vi.setConfig({ testTimeout: 90_000, hookTimeout: 90_000 });

const gap = (start: number, end: number) => ({ start, end });

describe('planGapCuts (pure)', () => {
  it('splits the excess equally over all gaps', () => {
    const cuts = planGapCuts([gap(1, 1.8), gap(3, 3.8), gap(5, 5.8)], 0.9, 0.12);
    expect(cuts.map((c) => c.cutSec)).toEqual([0.3, 0.3, 0.3].map((n) => expect.closeTo(n, 6)));
  });

  it('a short gap gives what it can (keeps 0.12 s) and the others share the rest equally', () => {
    // capacities: 0.18 and 0.88; excess 0.4 -> equal share 0.2 > 0.18, so gap 1 gives 0.18 and gap 2 gives 0.22
    const cuts = planGapCuts([gap(1, 1.3), gap(2.3, 3.3)], 0.4, 0.12);
    expect(cuts).toHaveLength(2);
    expect(cuts[0]?.cutSec).toBeCloseTo(0.18, 6);
    expect(cuts[1]?.cutSec).toBeCloseTo(0.22, 6);
  });

  it('never cuts a gap below the keep length, even when the excess is larger than all gaps can give', () => {
    const cuts = planGapCuts([gap(0, 0.4), gap(1, 1.4)], 5, 0.12);
    expect(cuts.reduce((s, c) => s + c.cutSec, 0)).toBeCloseTo(0.56, 6);
    for (const c of cuts) expect(c.gap.end - c.gap.start - c.cutSec).toBeGreaterThanOrEqual(0.12 - 1e-9);
  });

  it('ignores gaps that are already at the keep length', () => {
    expect(planGapCuts([gap(0, 0.12), gap(1, 1.1)], 1, 0.12)).toEqual([]);
  });

  it('keptSegments removes the middle of each cut gap and keeps the audio around it', () => {
    const cuts = planGapCuts([gap(1, 1.8)], 0.4, 0.12); // 0.8 gap -> 0.4 left, 0.2 kept each side
    const kept = keptSegments(cuts, 3);
    expect(kept).toHaveLength(2);
    expect(kept[0]?.end).toBeCloseTo(1.2, 6);
    expect(kept[1]?.start).toBeCloseTo(1.6, 6);
    expect(kept[1]?.end).toBe(3);
  });

  it('buildTrimGraph chains atrim segments into one concat', () => {
    const g = buildTrimGraph([gap(0, 1), gap(1.5, 2)]);
    expect(g).toContain('[0:a]atrim=start=0.0000:end=1.0000');
    expect(g).toContain('[s0][s1]concat=n=2:v=0:a=1[out]');
  });
});

describe('silencedetect parsing (pure)', () => {
  const log = [
    '[silencedetect @ 0x1] silence_start: 1.5',
    '[silencedetect @ 0x1] silence_end: 2.3 | silence_duration: 0.8',
    '[silencedetect @ 0x1] silence_start: 5',
  ].join('\n');

  it('closes a trailing open silence at the file end and clamps', () => {
    expect(parseSilence(log, 6)).toEqual([gap(1.5, 2.3), gap(5, 6)]);
  });

  it('invertIntervals gives the audible parts', () => {
    expect(invertIntervals([gap(1.5, 2.3), gap(5, 6)], 6)).toEqual([gap(0, 1.5), gap(2.3, 5)]);
  });
});

describe.skipIf(!HAS_FFMPEG)('fitAudio (ffmpeg)', () => {
  let dir: string;
  beforeAll(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'fit-test-'));
  });
  afterAll(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  const run = async (name: string, pieces: Piece[], maxDurationSec: number) => {
    const voiceFile = path.join(dir, `${name}.mp3`);
    makeVoice(voiceFile, pieces);
    const result = await fitAudio({ voiceFile, maxDurationSec, workDir: dir, tools });
    return { voiceFile, result };
  };

  it('keeps a voice that is not longer than the video untouched', async () => {
    const { voiceFile, result } = await run('short', [['tone', 1], ['silence', 0.5], ['tone', 1]], 5);
    expect(result.file).toBe(voiceFile);
    expect(result.removedSec).toBe(0);
    expect(result.gaps).toBe(0);
    expect(result.tempoApplied).toBeUndefined();
    expect(result.hardTrimmedSec).toBeUndefined();
  });

  it('cuts the excess out of the silent gaps, equally, when that is enough', async () => {
    // 4 x 1.5 s tone + 3 x 0.8 s gaps = 8.4 s; max 7.5 -> 0.9 s excess -> 0.3 s from each of 3 gaps
    const pieces: Piece[] = [['tone', 1.5], ['silence', 0.8], ['tone', 1.5], ['silence', 0.8], ['tone', 1.5], ['silence', 0.8], ['tone', 1.5]];
    const { result } = await run('trim', pieces, 7.5);
    expect(result.gaps).toBe(3);
    expect(result.removedSec).toBeCloseTo(0.9, 1);
    expect(result.tempoApplied).toBeUndefined();
    expect(result.hardTrimmedSec).toBeUndefined();
    const measured = await probe(result.file, tools);
    expect(measured.durationSec).toBeLessThanOrEqual(7.5 + 0.06);
    expect(measured.durationSec).toBeGreaterThan(7.3);
  });

  it('adds just enough atempo (<= 1.5) when the gaps cannot give enough', async () => {
    // 3 s of tone + 2 x 0.4 s gaps = 3.8 s; gaps can give 2 x 0.28 = 0.56 -> 3.24 s; max 2.5 -> tempo 1.3 (above the old 1.1 cap)
    const pieces: Piece[] = [['tone', 1], ['silence', 0.4], ['tone', 1], ['silence', 0.4], ['tone', 1]];
    const { result } = await run('tempo', pieces, 2.5);
    expect(result.gaps).toBe(2);
    expect(result.removedSec).toBeCloseTo(0.56, 1);
    expect(result.tempoApplied).toBeGreaterThan(1.25);
    expect(result.tempoApplied).toBeLessThan(1.35);
    expect(result.hardTrimmedSec).toBeUndefined();
    expect((await probe(result.file, tools)).durationSec).toBeLessThanOrEqual(2.56);
  });

  it('hard-trims the tail after tempo 1.5 when even that is not enough', async () => {
    const pieces: Piece[] = [['tone', 1], ['silence', 0.4], ['tone', 1], ['silence', 0.4], ['tone', 1]];
    const { result } = await run('hard', pieces, 1.8); // 3.24 s / 1.5 = 2.16 s
    expect(result.tempoApplied).toBeCloseTo(1.5, 3);
    expect(result.hardTrimmedSec).toBeGreaterThan(0.3);
    expect(result.hardTrimmedSec).toBeLessThan(0.6);
    const measured = await probe(result.file, tools);
    expect(measured.durationSec).toBeLessThanOrEqual(1.8 + 0.06);
    expect(measured.durationSec).toBeGreaterThan(1.6);
  });

  it('handles a voice with no silent gap at all (tempo, then trim)', async () => {
    const { result } = await run('nogap', [['tone', 4]], 2);
    expect(result.gaps).toBe(0);
    expect(result.removedSec).toBe(0);
    expect(result.tempoApplied).toBeCloseTo(1.5, 3);
    expect(result.hardTrimmedSec).toBeGreaterThan(0);
  });

  // T-939: the template's voice speed is applied to the whole track before any fitting
  const runTempo = async (name: string, pieces: Piece[], maxDurationSec: number, tempo: number) => {
    const voiceFile = path.join(dir, `${name}.mp3`);
    makeVoice(voiceFile, pieces);
    const result = await fitAudio({ voiceFile, maxDurationSec, workDir: dir, tools, tempo });
    return { voiceFile, result, measured: (await probe(result.file, tools)).durationSec };
  };

  it('speeds a voice that already fits (pauses shrink with it), and tempo 1 leaves the file alone', async () => {
    const pieces: Piece[] = [['tone', 1.5], ['silence', 0.6], ['tone', 1.8]]; // 3.9 s
    const fast = await runTempo('tempo-fits', pieces, 8, 1.3);
    expect(fast.result.voiceTempo).toBe(1.3);
    expect(fast.result.file).not.toBe(fast.voiceFile);
    expect(fast.measured).toBeCloseTo(3.9 / 1.3, 1);
    expect(fast.result.durationSec).toBeCloseTo(fast.measured, 3);
    expect(fast.result).toMatchObject({ removedSec: 0, gaps: 0 });
    expect(fast.result.tempoApplied).toBeUndefined();

    const natural = await runTempo('tempo-one', pieces, 8, 1);
    expect(natural.result.file).toBe(natural.voiceFile);
    expect(natural.result.voiceTempo).toBeUndefined();
  });

  it('fits the sped-up track: a voice too long at natural speed needs no cut at all after 1.3x', async () => {
    const pieces: Piece[] = [['tone', 2], ['silence', 0.5], ['tone', 2], ['silence', 0.5], ['tone', 2]]; // 7 s
    const { result, measured } = await runTempo('tempo-saves', pieces, 6, 1.3);
    expect(result).toMatchObject({ removedSec: 0, gaps: 0, voiceTempo: 1.3 });
    expect(result.hardTrimmedSec).toBeUndefined();
    expect(measured).toBeLessThanOrEqual(6);
    expect(measured).toBeCloseTo(7 / 1.3, 1);
  });

  it('still trims gaps (and only then more atempo) when the sped-up track is too long', async () => {
    const pieces: Piece[] = [['tone', 2], ['silence', 1], ['tone', 2], ['silence', 1], ['tone', 2]]; // 8 s -> 6.15 s at 1.3x
    const { result, measured } = await runTempo('tempo-trim', pieces, 5.5, 1.3);
    expect(result.voiceTempo).toBe(1.3);
    expect(result.gaps).toBe(2);
    expect(result.removedSec).toBeGreaterThan(0.5);
    expect(result.tempoApplied).toBeUndefined();
    expect(measured).toBeLessThanOrEqual(5.5 + 0.06);
  });
});
