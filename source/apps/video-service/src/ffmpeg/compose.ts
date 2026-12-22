// compose: mux a (fitted) voice track into a video. The video stream is copied untouched
// (`-c:v copy`); only the audio is rebuilt:
//   - the video's own audio (the music) plays at `videoVolume` and is DUCKED to `duckedVideoVolume`
//     while the voice speaks, with smooth ramps (volume envelope, see `buildGainExpression`);
//   - the voice plays at `voiceVolume`;
//   - a video without an audio stream just gets the voice;
//   - output = mp4 (AAC 48 kHz stereo), `+faststart`, exactly the video's length.
//
// Ducking = volume envelope computed from the voice itself (silencedetect), not `sidechaincompress`:
// the music level while the voice speaks is exactly `duckedVideoVolume` (a compressor only
// approximates it and pumps on breaths), and the result does not depend on the ffmpeg version.
import type { ComposeMix } from '@ugc/core';
import { runCommand, type Deadline, type FfmpegTools } from './run.js';
import { detectSilence, invertIntervals, type Interval } from './silence.js';

export type DuckingOptions = {
  /** Seconds the music takes to go down, finishing right when the voice starts. */
  attackSec: number;
  /** Seconds the music takes to come back after the voice stops. */
  releaseSec: number;
  /** Pauses in the voice shorter than this keep the music ducked (no pumping between words). */
  holdPauseSec: number;
  /** Silence threshold of the voice (dB) used to find where it speaks. */
  thresholdDb: number;
};

export const DEFAULT_DUCKING: DuckingOptions = {
  attackSec: 0.25,
  releaseSec: 0.5,
  holdPauseSec: 0.6,
  thresholdDb: -38,
};

/** Merge speech intervals separated by less than `holdPauseSec` and drop blips. Pure. */
export function mergeSpeech(speech: Interval[], holdPauseSec: number): Interval[] {
  const sorted = [...speech].sort((a, b) => a.start - b.start);
  const merged: Interval[] = [];
  for (const s of sorted) {
    const last = merged[merged.length - 1];
    if (last && s.start - last.end < holdPauseSec) last.end = Math.max(last.end, s.end);
    else merged.push({ ...s });
  }
  return merged;
}

const n3 = (x: number): string => x.toFixed(3);

/**
 * ffmpeg `volume` expression (use with `eval=frame`) giving the music gain over time `t`:
 * `video` normally, `ducked` while speaking, linear ramps in between. Pure.
 */
export function buildGainExpression(
  speech: Interval[],
  mix: Pick<ComposeMix, 'videoVolume' | 'duckedVideoVolume'>,
  ducking: Pick<DuckingOptions, 'attackSec' | 'releaseSec'> = DEFAULT_DUCKING,
): string {
  const base = n3(mix.videoVolume);
  if (speech.length === 0 || mix.duckedVideoVolume === mix.videoVolume) return base;
  const { attackSec: ra, releaseSec: rr } = ducking;
  // 0 outside, 1 while speaking, linear ramps [start-ra, start] and [end, end+rr]
  const envelopes = speech.map(
    (s) => `clip(min((t-(${n3(s.start - ra)}))/${n3(ra)},((${n3(s.end + rr)})-t)/${n3(rr)}),0,1)`,
  );
  const env = envelopes.reduce((acc, e) => `max(${acc},${e})`);
  return `${base}-(${base}-${n3(mix.duckedVideoVolume)})*${env}`;
}

export type ComposeInput = {
  videoFile: string;
  /** Voice to lay over the video (already fitted so it is not longer than the video). */
  voiceFile: string;
  voiceDurationSec: number;
  videoDurationSec: number;
  /** Does the video have an audio stream (the model's music)? */
  videoHasAudio: boolean;
  outputFile: string;
  mix: ComposeMix;
  tools: FfmpegTools;
  deadline?: Deadline;
  ducking?: Partial<DuckingOptions>;
};

/** Filter graph for `-filter_complex`. Pure. */
export function buildMixGraph(args: {
  videoHasAudio: boolean;
  gainExpression: string;
  voiceVolume: number;
  videoDurationSec: number;
}): string {
  const fmt = 'aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo';
  const voice = `[1:a]${fmt},volume=${n3(args.voiceVolume)}[vo]`;
  // apad keeps the audio at least as long as the video; `-t` then cuts at exactly the video length.
  const tail = `apad=whole_dur=${n3(args.videoDurationSec)}`;
  if (!args.videoHasAudio) return `${voice};[vo]${tail}[out]`;
  const music = `[0:a]${fmt},volume='${args.gainExpression}':eval=frame[bg]`;
  // normalize=0 keeps each gain as set; the limiter only catches the rare peak above full scale.
  const mixer = `[bg][vo]amix=inputs=2:duration=longest:normalize=0:dropout_transition=0,alimiter=limit=0.97,${tail}[out]`;
  return `${music};${voice};${mixer}`;
}

export async function composeVideo(input: ComposeInput): Promise<void> {
  const { tools, deadline } = input;
  const ducking: DuckingOptions = { ...DEFAULT_DUCKING, ...input.ducking };

  let gainExpression = n3(input.mix.videoVolume);
  if (input.videoHasAudio) {
    const silences = await detectSilence(
      input.voiceFile,
      input.voiceDurationSec,
      { thresholdDb: ducking.thresholdDb, minSec: 0.15 },
      tools,
      deadline,
    );
    const speech = mergeSpeech(invertIntervals(silences, input.voiceDurationSec), ducking.holdPauseSec);
    gainExpression = buildGainExpression(speech, input.mix, ducking);
  }

  // Inline graph (spawn has no shell, so no quoting issues); `-filter_complex_script` is gone in new ffmpeg.
  const graph = buildMixGraph({
    videoHasAudio: input.videoHasAudio,
    gainExpression,
    voiceVolume: input.mix.voiceVolume,
    videoDurationSec: input.videoDurationSec,
  });

  const args = [
    '-hide_banner',
    '-nostdin',
    '-y',
    '-i',
    input.videoFile,
    '-i',
    input.voiceFile,
    '-filter_complex',
    graph,
    '-map',
    '0:v:0',
    '-map',
    '[out]',
    '-c:v',
    'copy',
    '-c:a',
    'aac',
    '-b:a',
    '160k',
    '-ar',
    '48000',
    '-ac',
    '2',
    '-t',
    n3(input.videoDurationSec),
    '-movflags',
    '+faststart',
    input.outputFile,
  ];
  await runCommand(tools.ffmpegBin, args, deadline ? { deadline } : { timeoutMs: 180_000 });
}
