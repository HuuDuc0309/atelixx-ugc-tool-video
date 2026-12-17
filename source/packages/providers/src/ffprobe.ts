// ffprobe helper: check a video buffer has a video stream and measure its duration.
// Returns null when ffprobe is not installed (contract: durationSec measured "if available").
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export type VideoProbe = {
  hasVideo: boolean;
  durationSec: number | null;
  width: number | null;
  height: number | null;
};

type FfprobeJson = {
  streams?: { codec_type?: string; width?: number; height?: number; duration?: string }[];
  format?: { duration?: string };
};

function runFfprobe(file: string, bin: string): Promise<string | null> {
  return new Promise((resolve, reject) => {
    execFile(
      bin,
      [
        '-v',
        'error',
        '-show_entries',
        'format=duration:stream=codec_type,width,height,duration',
        '-of',
        'json',
        file,
      ],
      { timeout: 30_000, maxBuffer: 1024 * 1024 },
      (err, stdout) => {
        if (err) {
          if ((err as NodeJS.ErrnoException).code === 'ENOENT') resolve(null);
          else reject(err);
          return;
        }
        resolve(stdout);
      },
    );
  });
}

function toNum(v: string | number | undefined): number | null {
  const n = typeof v === 'number' ? v : v !== undefined ? Number.parseFloat(v) : Number.NaN;
  return Number.isFinite(n) ? n : null;
}

/**
 * Probe a video buffer (written to a temp file so non-faststart mp4 works).
 * Returns null if ffprobe is missing; `{ hasVideo: false, ... }` if the data is not a readable video.
 */
export async function probeVideo(
  data: Uint8Array,
  opts: { ffprobePath?: string } = {},
): Promise<VideoProbe | null> {
  const file = join(tmpdir(), `ugc-probe-${randomUUID()}.mp4`);
  await writeFile(file, data);
  try {
    let stdout: string | null;
    try {
      stdout = await runFfprobe(file, opts.ffprobePath ?? 'ffprobe');
    } catch {
      return { hasVideo: false, durationSec: null, width: null, height: null };
    }
    if (stdout === null) return null;
    const json = JSON.parse(stdout) as FfprobeJson;
    const video = json.streams?.find((s) => s.codec_type === 'video');
    if (!video) return { hasVideo: false, durationSec: null, width: null, height: null };
    return {
      hasVideo: true,
      durationSec: toNum(json.format?.duration) ?? toNum(video.duration),
      width: video.width ?? null,
      height: video.height ?? null,
    };
  } finally {
    await rm(file, { force: true });
  }
}
