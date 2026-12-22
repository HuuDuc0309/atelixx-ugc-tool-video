// Runs ffmpeg / ffprobe with `spawn` (no shell: arguments are never interpreted), a hard deadline and a
// bounded stderr buffer. Throws `ComposeFailure` (`COMPOSE_TIMEOUT` on deadline, `COMPOSE_FAILED` otherwise).
import { spawn } from 'node:child_process';
import { ComposeFailure } from './errors.js';

export type FfmpegTools = {
  ffmpegBin: string;
  ffprobeBin: string;
};

export const DEFAULT_TOOLS: FfmpegTools = { ffmpegBin: 'ffmpeg', ffprobeBin: 'ffprobe' };

/** Shared wall-clock budget of all ffmpeg work of one job. */
export type Deadline = { readonly at: number };

export function createDeadline(timeoutMs: number, now: () => number = Date.now): Deadline {
  return { at: now() + timeoutMs };
}

export type RunResult = { stdout: string; stderr: string };

export type RunOptions = {
  deadline?: Deadline;
  /** Used when there is no `deadline`. Default 120 s. */
  timeoutMs?: number;
  /** Max bytes kept per stream (the tail is kept). Default 256 KiB. */
  maxBuffer?: number;
  /** Treat a non-zero exit as success (e.g. `silencedetect` never needs it, but callers may). */
  allowFailure?: boolean;
};

const DEFAULT_TIMEOUT_MS = 120_000;
const DEFAULT_MAX_BUFFER = 256 * 1024;

function tail(text: string, max: number): string {
  return text.length > max ? text.slice(text.length - max) : text;
}

/** Last meaningful stderr line, for short error messages (never the whole command line). */
export function lastLine(stderr: string, max = 300): string {
  const lines = stderr
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const line = lines[lines.length - 1] ?? '';
  return line.length > max ? `${line.slice(0, max)}…` : line;
}

export function runCommand(bin: string, args: readonly string[], options: RunOptions = {}): Promise<RunResult> {
  const maxBuffer = options.maxBuffer ?? DEFAULT_MAX_BUFFER;
  const budget = options.deadline ? options.deadline.at - Date.now() : (options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  const name = bin.split(/[\\/]/).pop() ?? bin;
  if (budget <= 0) {
    return Promise.reject(new ComposeFailure('COMPOSE_TIMEOUT', `${name}: time budget exhausted`));
  }

  return new Promise<RunResult>((resolve, reject) => {
    let stdout = '';
    let stderr = '';
    let settled = false;
    let timedOut = false;

    const child = spawn(bin, [...args], { shell: false, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, budget);

    const finish = (fn: () => void): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn();
    };

    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      stdout = tail(stdout + chunk, maxBuffer);
    });
    child.stderr.on('data', (chunk: string) => {
      stderr = tail(stderr + chunk, maxBuffer);
    });
    child.on('error', (err) => {
      finish(() => reject(new ComposeFailure('COMPOSE_FAILED', `${name}: cannot start (${err.message})`, { cause: err })));
    });
    child.on('close', (code, signal) => {
      finish(() => {
        if (timedOut) {
          reject(new ComposeFailure('COMPOSE_TIMEOUT', `${name}: timed out after ${Math.round(budget)} ms`));
        } else if (code === 0 || options.allowFailure) {
          resolve({ stdout, stderr });
        } else {
          const why = signal ? `killed by ${signal}` : `exit code ${code}`;
          reject(new ComposeFailure('COMPOSE_FAILED', `${name}: ${why}: ${lastLine(stderr)}`));
        }
      });
    });
  });
}
