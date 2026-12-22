// Test helpers: synthetic media made with ffmpeg `lavfi`, and level measurement. Not part of the build.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DEFAULT_TOOLS } from './run.js';

export const tools = DEFAULT_TOOLS;

export const SAMPLE_MP4 = fileURLToPath(new URL('../../../../packages/providers/assets/sample.mp4', import.meta.url));

function available(bin: string): boolean {
  try {
    return spawnSync(bin, ['-version'], { stdio: 'ignore', timeout: 10_000 }).status === 0;
  } catch {
    return false;
  }
}

/** Tests that need ffmpeg are skipped (not failed) on a machine without it; the Docker image has it. */
export const HAS_FFMPEG = available(tools.ffmpegBin) && available(tools.ffprobeBin);

export function ff(args: string[]): string {
  const r = spawnSync(tools.ffmpegBin, ['-hide_banner', '-nostdin', '-y', ...args], { encoding: 'utf8', timeout: 60_000 });
  if (r.status !== 0) throw new Error(`ffmpeg failed: ${r.stderr.slice(-400)}`);
  return r.stderr;
}

export type Piece = ['tone' | 'silence', number];

/** Voice-like track: 440 Hz tone bursts separated by digital silence. Output format by extension. */
export function makeVoice(file: string, pieces: Piece[]): void {
  const parts = pieces.map(([kind, sec], i) =>
    kind === 'tone'
      ? `sine=frequency=440:sample_rate=44100:duration=${sec},volume=4[p${i}]`
      : `anullsrc=r=44100:cl=mono:d=${sec}[p${i}]`,
  );
  const labels = pieces.map((_, i) => `[p${i}]`).join('');
  const codec = file.endsWith('.mp3') ? ['-c:a', 'libmp3lame', '-b:a', '128k'] : ['-c:a', 'pcm_s16le'];
  ff(['-filter_complex', `${parts.join(';')};${labels}concat=n=${pieces.length}:v=0:a=1[out]`, '-map', '[out]', '-ac', '1', ...codec, file]);
}

/** Video with a steady 220 Hz "music" track, `sec` long (tiny, fast to encode). */
export function makeVideoWithMusic(file: string, sec: number): void {
  ff([
    '-f', 'lavfi', '-i', `testsrc=size=180x320:rate=24:duration=${sec}`,
    '-f', 'lavfi', '-i', `sine=frequency=220:sample_rate=48000:duration=${sec},volume=4`,
    '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', file,
  ]);
}

/** Mean level (dB) of the `centerHz` band over [startSec, startSec + durSec] of `file`. */
export function bandLevelDb(file: string, centerHz: number, startSec: number, durSec: number): number {
  const stderr = ff(['-ss', String(startSec), '-t', String(durSec), '-i', file, '-vn', '-af', `bandpass=f=${centerHz}:width_type=h:w=60,volumedetect`, '-f', 'null', '-']);
  const m = /mean_volume:\s*(-?[\d.]+|-inf) dB/.exec(stderr);
  if (!m) throw new Error('no mean_volume in volumedetect output');
  return m[1] === '-inf' ? -120 : Number(m[1]);
}

export function streamCounts(file: string): { video: number; audio: number; duration: number } {
  const r = spawnSync(tools.ffprobeBin, ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file], { encoding: 'utf8' });
  const j = JSON.parse(r.stdout) as { streams: { codec_type: string }[]; format: { duration: string } };
  return {
    video: j.streams.filter((s) => s.codec_type === 'video').length,
    audio: j.streams.filter((s) => s.codec_type === 'audio').length,
    duration: Number(j.format.duration),
  };
}
