// Per-run scratch directory (T-918): the ONLY place the agent can write (via `write_scratch`)
// and the cwd of every skill script. Created at run start, deleted at run end.
import {
  closeSync,
  constants as fsConstants,
  lstatSync,
  mkdirSync,
  openSync,
  readdirSync,
  rmSync,
  statSync,
  writeSync,
} from 'node:fs';
import path from 'node:path';
import {
  SCRATCH_ALLOWED_EXTENSIONS,
  SCRATCH_MAX_FILES,
  SCRATCH_MAX_FILE_CHARS,
  SCRATCH_MAX_TOTAL_BYTES,
} from '@ugc/core';
import { isInside, realDirOrNull, resolveReal, UnsafePathError } from './fs-guard.js';

/** A rejected scratch write; `message` is safe to hand back to the model. */
export class ScratchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ScratchError';
  }
}

const RUN_DIR_PREFIX = 'run-';
const SEGMENT_REGEX = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const MAX_DEPTH = 3;
const MAX_PATH_CHARS = 120;

export type ScratchLimits = {
  maxFiles: number;
  maxFileChars: number;
  maxTotalBytes: number;
};

export const DEFAULT_SCRATCH_LIMITS: ScratchLimits = {
  maxFiles: SCRATCH_MAX_FILES,
  maxFileChars: SCRATCH_MAX_FILE_CHARS,
  maxTotalBytes: SCRATCH_MAX_TOTAL_BYTES,
};

export type Scratch = {
  /** Real (symlink-free) absolute path of the run's scratch directory. */
  readonly dir: string;
  /** Write a text file; returns the absolute path and byte size. Throws {@link ScratchError}. */
  write(relativePath: string, content: string): { path: string; bytes: number };
  /** Remove the directory and everything in it. Never throws. */
  dispose(): void;
};

/** Validate a model-supplied relative file name. Returns the normalized segments. */
export function parseScratchPath(input: string): string[] {
  if (typeof input !== 'string' || input.length === 0) throw new ScratchError('path is empty');
  if (input.length > MAX_PATH_CHARS) throw new ScratchError(`path is longer than ${MAX_PATH_CHARS} characters`);
  if (input.includes('\0') || input.includes('\\')) throw new ScratchError('path must use "/" and plain characters only');
  if (input.startsWith('/') || /^[A-Za-z]:/.test(input)) throw new ScratchError('path must be relative (a file name such as "script_v1.md")');
  const segments = input.split('/');
  if (segments.length > MAX_DEPTH) throw new ScratchError(`path has more than ${MAX_DEPTH} segments`);
  for (const segment of segments) {
    if (!SEGMENT_REGEX.test(segment) || segment.includes('..')) {
      throw new ScratchError('each path segment must match [A-Za-z0-9][A-Za-z0-9._-]* (no "..", no spaces)');
    }
  }
  const last = segments[segments.length - 1] ?? '';
  const ext = path.extname(last).toLowerCase();
  if (!(SCRATCH_ALLOWED_EXTENSIONS as readonly string[]).includes(ext)) {
    throw new ScratchError(`file extension must be one of ${SCRATCH_ALLOWED_EXTENSIONS.join(', ')}`);
  }
  return segments;
}

type Usage = { files: number; bytes: number };

function measure(dir: string): Usage {
  let files = 0;
  let bytes = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const sub = measure(full);
      files += sub.files;
      bytes += sub.bytes;
    } else {
      files += 1;
      try {
        bytes += lstatSync(full).size;
      } catch {
        // vanished: ignore
      }
    }
  }
  return { files, bytes };
}

/** Create `<root>/run-<runId>` (mode 0700). A leftover dir with the same name is wiped first. */
export function createScratch(
  rootDir: string,
  runId: string,
  limits: ScratchLimits = DEFAULT_SCRATCH_LIMITS,
): Scratch {
  const safeId = runId.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 64) || 'run';
  mkdirSync(rootDir, { recursive: true, mode: 0o700 });
  const dirPath = path.join(rootDir, `${RUN_DIR_PREFIX}${safeId}`);
  rmSync(dirPath, { recursive: true, force: true });
  mkdirSync(dirPath, { mode: 0o700 });
  const dir = realDirOrNull(dirPath);
  if (!dir) throw new Error('scratch dir cannot be resolved');

  return {
    dir,
    write(relativePath: string, content: string) {
      const segments = parseScratchPath(relativePath);
      if (typeof content !== 'string' || content.length > limits.maxFileChars) {
        throw new ScratchError(`content is longer than ${limits.maxFileChars} characters`);
      }
      const data = Buffer.from(content, 'utf8');
      const target = path.join(dir, ...segments);

      // The parent chain must be real directories that stay inside the scratch dir.
      try {
        // Create the directories one level at a time; an existing level must be a real directory.
        let level = dir;
        for (const segment of segments.slice(0, -1)) {
          level = path.join(level, segment);
          let st;
          try {
            st = lstatSync(level);
          } catch {
            mkdirSync(level, { mode: 0o700 });
            continue;
          }
          if (!st.isDirectory()) throw new ScratchError('a path segment exists and is not a directory');
        }
        if (!isInside(resolveReal(path.dirname(target)), dir)) throw new ScratchError('path escapes the scratch directory');
        // An existing target must be a plain file (never a symlink / directory).
        let existingBytes = 0;
        let exists = false;
        try {
          const st = lstatSync(target);
          if (!st.isFile()) throw new ScratchError('target exists and is not a regular file');
          existingBytes = st.size;
          exists = true;
        } catch (err) {
          if (err instanceof ScratchError) throw err;
          // ENOENT: new file
        }
        const usage = measure(dir);
        if (!exists && usage.files >= limits.maxFiles) {
          throw new ScratchError(`scratch is full: at most ${limits.maxFiles} files per run`);
        }
        if (usage.bytes - existingBytes + data.length > limits.maxTotalBytes) {
          throw new ScratchError(`scratch is full: at most ${limits.maxTotalBytes} bytes per run`);
        }
        const flags =
          fsConstants.O_WRONLY | fsConstants.O_CREAT | fsConstants.O_TRUNC | (fsConstants.O_NOFOLLOW ?? 0);
        const fd = openSync(target, flags, 0o600);
        try {
          writeSync(fd, data);
        } finally {
          closeSync(fd);
        }
        const finalReal = resolveReal(target);
        if (!isInside(finalReal, dir) || !statSync(finalReal).isFile()) {
          rmSync(target, { force: true });
          throw new ScratchError('path escapes the scratch directory');
        }
      } catch (err) {
        if (err instanceof ScratchError) throw err;
        if (err instanceof UnsafePathError) throw new ScratchError('path escapes the scratch directory');
        throw new ScratchError(`cannot write file (${(err as NodeJS.ErrnoException).code ?? 'io error'})`);
      }
      return { path: target, bytes: data.length };
    },
    dispose() {
      try {
        rmSync(dir, { recursive: true, force: true });
      } catch {
        // best effort: a leftover is swept at the next boot
      }
    },
  };
}

/** Delete `run-*` dirs under `rootDir` older than `maxAgeMs` (crash leftovers). Never throws. */
export function sweepStaleScratch(rootDir: string, maxAgeMs: number, now: number = Date.now()): number {
  let removed = 0;
  try {
    for (const entry of readdirSync(rootDir, { withFileTypes: true })) {
      if (!entry.isDirectory() || !entry.name.startsWith(RUN_DIR_PREFIX)) continue;
      const full = path.join(rootDir, entry.name);
      try {
        if (now - lstatSync(full).mtimeMs > maxAgeMs) {
          rmSync(full, { recursive: true, force: true });
          removed += 1;
        }
      } catch {
        // ignore
      }
    }
  } catch {
    // root missing: nothing to sweep
  }
  return removed;
}
