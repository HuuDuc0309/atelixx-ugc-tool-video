// `silencedetect` helpers shared by fitAudio (find gaps to trim) and compose (find where the voice speaks).
import { runCommand, type Deadline, type FfmpegTools } from './run.js';

export type Interval = { start: number; end: number };

export type SilenceOptions = {
  /** Noise floor in dB (e.g. -35). */
  thresholdDb: number;
  /** Minimum silence length in seconds. */
  minSec: number;
};

/**
 * Parse `silencedetect` stderr into silent intervals clamped to [0, totalSec].
 * A silence that is still open at the end of the file (no `silence_end`) lasts until `totalSec`.
 */
export function parseSilence(stderr: string, totalSec: number): Interval[] {
  const out: Interval[] = [];
  let open: number | null = null;
  for (const line of stderr.split(/\r?\n/)) {
    const start = /silence_start:\s*(-?[\d.]+(?:e-?\d+)?)/.exec(line);
    if (start) {
      open = Math.max(0, Number(start[1]));
      continue;
    }
    const end = /silence_end:\s*(-?[\d.]+(?:e-?\d+)?)/.exec(line);
    if (end && open !== null) {
      const e = Math.min(totalSec, Number(end[1]));
      if (Number.isFinite(open) && Number.isFinite(e) && e > open) out.push({ start: open, end: e });
      open = null;
    }
  }
  if (open !== null && totalSec > open) out.push({ start: open, end: totalSec });
  return out;
}

export async function detectSilence(
  file: string,
  totalSec: number,
  options: SilenceOptions,
  tools: FfmpegTools,
  deadline?: Deadline,
): Promise<Interval[]> {
  const filter = `silencedetect=noise=${options.thresholdDb}dB:d=${options.minSec}`;
  const { stderr } = await runCommand(
    tools.ffmpegBin,
    ['-hide_banner', '-nostats', '-nostdin', '-i', file, '-vn', '-af', filter, '-f', 'null', '-'],
    deadline ? { deadline } : { timeoutMs: 60_000 },
  );
  return parseSilence(stderr, totalSec);
}

/** Complement of `silences` inside [0, totalSec]: the parts where something is audible. */
export function invertIntervals(silences: Interval[], totalSec: number): Interval[] {
  const out: Interval[] = [];
  let cursor = 0;
  for (const s of [...silences].sort((a, b) => a.start - b.start)) {
    if (s.start > cursor) out.push({ start: cursor, end: s.start });
    cursor = Math.max(cursor, s.end);
  }
  if (cursor < totalSec) out.push({ start: cursor, end: totalSec });
  return out.filter((i) => i.end - i.start > 0.001);
}
