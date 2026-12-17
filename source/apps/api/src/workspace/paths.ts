// Safe work_space path resolution (contracts/01-template.md):
// reject absolute paths, `..` segments, backslashes, NUL bytes, non-whitelisted extensions
// and any symlink on the way. Lexical rules come from `@ugc/core` (shared with the admin
// validation); containment + symlink checks need the filesystem and live here.
import { lstat, realpath } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { AppError, isSafeWorkspacePath } from '@ugc/core';

const UNSAFE_PATH_MESSAGE = 'Đường dẫn tệp không hợp lệ.';
const PATH_RULE = 'path must be relative, stay inside work_space and end with .json/.md/.jpg/.png/.webp';

function unsafe(reason: string): AppError {
  return new AppError('INVALID_PARAMS', UNSAFE_PATH_MESSAGE, {
    errors: [`${reason} (${PATH_RULE})`],
  });
}

function contains(root: string, target: string): boolean {
  const rel = relative(root, target);
  return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel) && !rel.split(sep).includes('..');
}

/**
 * Lexical check only (no I/O): returns the absolute path of `rel` inside `root`.
 * Use `resolveSafePath` for reads/writes — it also rejects symlinks.
 * @throws AppError INVALID_PARAMS
 */
export function safePath(root: string, rel: string): string {
  if (typeof rel !== 'string' || !isSafeWorkspacePath(rel)) throw unsafe('unsafe path');
  const rootAbs = resolve(root);
  const abs = resolve(rootAbs, ...rel.split('/'));
  if (!contains(rootAbs, abs)) throw unsafe('path escapes work_space');
  return abs;
}

/**
 * Resolve `rel` inside `root` and verify that neither it nor any parent directory is a
 * symlink (a symlink could point outside work_space). The real root is used for the
 * containment check so a symlinked WORK_SPACE_DIR (bind mount) still works.
 * Missing trailing components are fine (used by write paths).
 * @throws AppError INVALID_PARAMS
 */
export async function resolveSafePath(root: string, rel: string): Promise<string> {
  const abs = safePath(root, rel);
  const rootAbs = resolve(root);

  let realRoot: string;
  try {
    realRoot = await realpath(rootAbs);
  } catch {
    throw unsafe('work_space root does not exist');
  }

  const parts = relative(rootAbs, abs).split(sep);
  let current = rootAbs;
  for (const part of parts) {
    current = join(current, part);
    let stat;
    try {
      stat = await lstat(current);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return abs; // rest does not exist yet
      throw err;
    }
    if (stat.isSymbolicLink()) throw unsafe(`"${relative(rootAbs, current)}" is a symlink`);
  }

  // Defense in depth: the real target must still live under the real root.
  let realTarget: string;
  try {
    realTarget = await realpath(abs);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return abs;
    throw err;
  }
  if (realTarget !== realRoot && !contains(realRoot, realTarget)) {
    throw unsafe('path resolves outside work_space');
  }
  return abs;
}
