// ffprobe wrapper: duration + stream layout of a media file.
import { ComposeFailure } from './errors.js';
import { runCommand, type Deadline, type FfmpegTools } from './run.js';

export type ProbeResult = {
  /** Container duration in seconds (falls back to the longest stream); 0 when unknown. */
  durationSec: number;
  hasVideo: boolean;
  hasAudio: boolean;
  /** Duration of the first audio stream when the container reports one. */
  audioDurationSec: number | null;
  formatName: string;
};

type FfprobeJson = {
  format?: { duration?: string; format_name?: string };
  streams?: { codec_type?: string; duration?: string; disposition?: { attached_pic?: number } }[];
};

function num(value: string | undefined): number | null {
  if (value === undefined) return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/** Pure parser of `ffprobe -print_format json` output (exported for tests). */
export function parseProbe(json: string): ProbeResult {
  let data: FfprobeJson;
  try {
    data = JSON.parse(json) as FfprobeJson;
  } catch (err) {
    throw new ComposeFailure('COMPOSE_INPUT_INVALID', 'ffprobe returned unreadable output', { cause: err });
  }
  const streams = data.streams ?? [];
  // Cover art in an mp3 shows up as a (single frame) video stream: it is not a real video track.
  const videoStreams = streams.filter((s) => s.codec_type === 'video' && !s.disposition?.attached_pic);
  const audioStreams = streams.filter((s) => s.codec_type === 'audio');
  const streamDurations = streams.map((s) => num(s.duration)).filter((d): d is number => d !== null);
  const durationSec = num(data.format?.duration) ?? (streamDurations.length ? Math.max(...streamDurations) : 0);
  return {
    durationSec,
    hasVideo: videoStreams.length > 0,
    hasAudio: audioStreams.length > 0,
    audioDurationSec: num(audioStreams[0]?.duration),
    formatName: data.format?.format_name ?? '',
  };
}

/** Probe a file. An unreadable / non-media file is `COMPOSE_INPUT_INVALID`. */
export async function probe(file: string, tools: FfmpegTools, deadline?: Deadline): Promise<ProbeResult> {
  let stdout: string;
  try {
    ({ stdout } = await runCommand(
      tools.ffprobeBin,
      ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file],
      deadline ? { deadline } : { timeoutMs: 30_000 },
    ));
  } catch (err) {
    // ffprobe exits non-zero on "Invalid data found when processing input": that is a broken input.
    if (err instanceof ComposeFailure && err.code === 'COMPOSE_FAILED' && /exit code/.test(err.message)) {
      throw new ComposeFailure('COMPOSE_INPUT_INVALID', `input is not a readable media file (${err.message})`, { cause: err });
    }
    throw err;
  }
  return parseProbe(stdout);
}
