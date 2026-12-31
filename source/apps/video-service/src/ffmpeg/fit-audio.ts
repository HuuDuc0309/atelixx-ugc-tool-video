// fitAudio (contracts/14 "Hàm fitAudio"): make a voice track no longer than the video.
//
// This module is deliberately self-contained and replaceable: the processor only depends on the
// `FitAudio` function type, so the strategy can be swapped without touching compose or the worker.
//
// T-939: first the whole track is played at the template's voice `tempo` (`atempo`, pitch kept), pauses
// included; everything below then works on the sped-up track.
//
// Strategy when the voice is longer than `maxDurationSec` (excess = voice - max):
//   1. `silencedetect` (default -35 dB, >= 0.15 s) finds the gaps.
//   2. The cut is split EQUALLY over all gaps (water-filling): every gap loses the same amount, a gap
//      that cannot give that much (it keeps at least `gapKeepSec` = 0.12 s) gives all it can and the
//      rest is shared by the others. The cut is taken from the MIDDLE of each gap, so the pause
//      keeps its edges and nothing audible is touched.
//   3. Still too long (gaps exhausted): `atempo` just enough, capped at `maxTempo` (1.5).
//   4. Still too long: cut the tail (with a 120 ms fade-out so it does not click).
import path from 'node:path';
import { FIT_AUDIO_DEFAULTS, type FitApplied } from '@ugc/core';
import { runCommand, type Deadline, type FfmpegTools } from './run.js';
import { probe } from './probe.js';
import { detectSilence, type Interval } from './silence.js';

export type FitAudioOptions = {
  silenceThresholdDb?: number;
  silenceMinSec?: number;
  gapKeepSec?: number;
  maxTempo?: number;
};

export type FitAudioInput = {
  /** Voice file (any format ffmpeg reads; normally the api's mp3). */
  voiceFile: string;
  maxDurationSec: number;
  /** T-939: the template's voice tempo, applied before any fitting (absent or 1 = natural speed). */
  tempo?: number;
  /** Per-job temp directory: intermediate files go here and are cleaned by the caller. */
  workDir: string;
  tools: FfmpegTools;
  deadline?: Deadline;
  options?: FitAudioOptions;
};

export type FitAudioResult = FitApplied & {
  /** Voice file to mix (the input itself when nothing had to be done). */
  file: string;
  /** Length of `file` in seconds, measured. */
  durationSec: number;
};

/** The replaceable contract of this module. */
export type FitAudio = (input: FitAudioInput) => Promise<FitAudioResult>;

/** Tolerance below which a voice counts as "fits" (mp3 duration estimates are not sample exact). */
export const FIT_TOLERANCE_SEC = 0.05;

export type GapCut = { gap: Interval; cutSec: number };

/**
 * Split `excessSec` equally over `gaps`, never cutting a gap below `keepSec` (water-filling).
 * Returns one entry per gap that loses something, sorted by time. Pure.
 */
export function planGapCuts(gaps: Interval[], excessSec: number, keepSec: number): GapCut[] {
  const candidates = gaps
    .map((gap) => ({ gap, capacity: Math.max(0, gap.end - gap.start - keepSec) }))
    .filter((c) => c.capacity > 1e-3);
  const byCapacity = [...candidates].sort((a, b) => a.capacity - b.capacity);
  let remaining = Math.max(0, excessSec);
  const cuts = new Map<Interval, number>();
  byCapacity.forEach((c, i) => {
    const share = remaining / (byCapacity.length - i);
    const cut = Math.min(c.capacity, share);
    cuts.set(c.gap, cut);
    remaining -= cut;
  });
  return candidates
    .map((c) => ({ gap: c.gap, cutSec: cuts.get(c.gap) ?? 0 }))
    .filter((c) => c.cutSec > 1e-3)
    .sort((a, b) => a.gap.start - b.gap.start);
}

/** Intervals of the voice that are kept once the middle of each planned gap is removed. */
export function keptSegments(cuts: GapCut[], totalSec: number): Interval[] {
  const kept: Interval[] = [];
  let cursor = 0;
  for (const { gap, cutSec } of cuts) {
    const half = (gap.end - gap.start - cutSec) / 2;
    const removeStart = gap.start + half;
    const removeEnd = gap.end - half;
    if (removeStart > cursor) kept.push({ start: cursor, end: removeStart });
    cursor = Math.max(cursor, removeEnd);
  }
  if (cursor < totalSec) kept.push({ start: cursor, end: totalSec });
  return kept.filter((s) => s.end - s.start > 0.001);
}

const fmt = (n: number): string => n.toFixed(4);

/** `ffmpeg` filter graph that keeps `segments` and joins them (`atrim` + `concat`). Pure. */
export function buildTrimGraph(segments: Interval[]): string {
  const parts = segments.map(
    (s, i) => `[0:a]atrim=start=${fmt(s.start)}:end=${fmt(s.end)},asetpts=PTS-STARTPTS[s${i}]`,
  );
  const labels = segments.map((_, i) => `[s${i}]`).join('');
  return `${parts.join(';')};${labels}concat=n=${segments.length}:v=0:a=1[out]`;
}

async function renderWav(
  input: string,
  output: string,
  args: { filterComplex?: string; audioFilter?: string; maxSec?: number },
  tools: FfmpegTools,
  deadline?: Deadline,
): Promise<void> {
  const ff = ['-hide_banner', '-nostdin', '-y', '-i', input, '-vn'];
  if (args.filterComplex) ff.push('-filter_complex', args.filterComplex, '-map', '[out]');
  if (args.audioFilter) ff.push('-af', args.audioFilter);
  if (args.maxSec !== undefined) ff.push('-t', fmt(args.maxSec));
  // Lossless intermediate: the final AAC encode is the only lossy step after the api's mp3.
  ff.push('-c:a', 'pcm_s16le', output);
  await runCommand(tools.ffmpegBin, ff, deadline ? { deadline } : { timeoutMs: 120_000 });
}

export const fitAudio: FitAudio = async (input) => {
  const { voiceFile, maxDurationSec, workDir, tools, deadline } = input;
  const opts = {
    silenceThresholdDb: input.options?.silenceThresholdDb ?? FIT_AUDIO_DEFAULTS.silenceThresholdDb,
    silenceMinSec: input.options?.silenceMinSec ?? FIT_AUDIO_DEFAULTS.silenceMinSec,
    gapKeepSec: input.options?.gapKeepSec ?? FIT_AUDIO_DEFAULTS.gapKeepSec,
    maxTempo: input.options?.maxTempo ?? FIT_AUDIO_DEFAULTS.maxTempo,
  };

  const original = await probe(voiceFile, tools, deadline);
  let file = voiceFile;
  let duration = original.durationSec;

  // 0) T-939: the template's voice speed, for the whole track (also when it already fits)
  const baseTempo = input.tempo ?? 1;
  const applied: Pick<FitApplied, 'voiceTempo'> = {};
  if (Math.abs(baseTempo - 1) > 0.001) {
    const based = path.join(workDir, 'voice-base-tempo.wav');
    await renderWav(voiceFile, based, { audioFilter: `atempo=${baseTempo.toFixed(5)}` }, tools, deadline);
    file = based;
    duration = (await probe(based, tools, deadline)).durationSec;
    applied.voiceTempo = baseTempo;
  }
  if (duration <= maxDurationSec + FIT_TOLERANCE_SEC) {
    return { file, durationSec: duration, removedSec: 0, gaps: 0, ...applied };
  }

  const source = file;
  const sourceSec = duration;
  let removedSec = 0;
  let gapsCut = 0;

  // 1) trim silence, equally over every gap
  const silences = await detectSilence(
    source,
    sourceSec,
    { thresholdDb: opts.silenceThresholdDb, minSec: opts.silenceMinSec },
    tools,
    deadline,
  );
  const cuts = planGapCuts(silences, duration - maxDurationSec, opts.gapKeepSec);
  if (cuts.length > 0) {
    const kept = keptSegments(cuts, sourceSec);
    const trimmed = path.join(workDir, 'voice-trimmed.wav');
    await renderWav(source, trimmed, { filterComplex: buildTrimGraph(kept) }, tools, deadline);
    file = trimmed;
    duration = (await probe(trimmed, tools, deadline)).durationSec;
    removedSec = cuts.reduce((sum, c) => sum + c.cutSec, 0);
    gapsCut = cuts.length;
  }

  const result: FitAudioResult = { file, durationSec: duration, removedSec: round3(removedSec), gaps: gapsCut, ...applied };
  if (duration <= maxDurationSec + FIT_TOLERANCE_SEC) return result;

  // 2) speed-up, just enough, never above maxTempo
  const tempo = Math.min(opts.maxTempo, duration / maxDurationSec);
  const sped = path.join(workDir, 'voice-tempo.wav');
  await renderWav(file, sped, { audioFilter: `atempo=${tempo.toFixed(5)}` }, tools, deadline);
  file = sped;
  duration = (await probe(sped, tools, deadline)).durationSec;
  result.file = file;
  result.durationSec = duration;
  result.tempoApplied = round3(tempo, 1000);
  if (duration <= maxDurationSec + FIT_TOLERANCE_SEC) return result;

  // 3) last resort: cut the tail
  const hard = duration - maxDurationSec;
  const cut = path.join(workDir, 'voice-cut.wav');
  const fadeSec = Math.min(0.12, maxDurationSec / 4);
  await renderWav(
    file,
    cut,
    { audioFilter: `afade=t=out:st=${fmt(maxDurationSec - fadeSec)}:d=${fmt(fadeSec)}`, maxSec: maxDurationSec },
    tools,
    deadline,
  );
  result.file = cut;
  result.durationSec = Math.min(maxDurationSec, (await probe(cut, tools, deadline)).durationSec);
  result.hardTrimmedSec = round3(hard);
  return result;
};

function round3(n: number, factor = 1000): number {
  return Math.round(n * factor) / factor;
}
