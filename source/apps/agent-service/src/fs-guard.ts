// Path confinement helpers shared by the tool policy, the scratch dir and the script runner
// (T-918). Everything is decided on REAL paths (symlinks resolved), never on the raw string.
import { lstatSync, realpathSync } from 'node:fs';
import path from 'node:path';

/** A path that cannot be proven safe (dangling symlink, unreadable ancestor, NUL byte...). */
export class UnsafePathError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UnsafePathError';
  }
}

/**
 * Resolve `target` to a real path even when it does not exist yet: the deepest existing
 * ancestor is `realpath`ed and the missing tail is appended. A dangling symlink anywhere on
 * the way is refused, because its (non-existent) target could later be created outside.
 */
export function resolveReal(target: string): string {
  if (target.includes('\0')) throw new UnsafePathError('path contains a NUL byte');
  const absolute = path.resolve(target);
  const tail: string[] = [];
  let current = absolute;
  for (;;) {
    try {
      const real = realpathSync.native(current);
      return tail.length > 0 ? path.join(real, ...tail.reverse()) : real;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code !== 'ENOENT' && code !== 'ENOTDIR') {
        throw new UnsafePathError(`cannot resolve path (${code ?? 'error'})`);
      }
      let isLink = false;
      try {
        isLink = lstatSync(current).isSymbolicLink();
      } catch {
        // current itself does not exist: keep walking up
      }
      if (isLink) throw new UnsafePathError('path goes through a dangling symlink');
      const parent = path.dirname(current);
      if (parent === current) throw new UnsafePathError('no existing ancestor');
      tail.push(path.basename(current));
      current = parent;
    }
  }
}

/** True when `child` equals `root` or lies below it. Both must already be resolved (real). */
export function isInside(child: string, root: string): boolean {
  const rel = path.relative(root, child);
  if (rel === '') return true;
  if (path.isAbsolute(rel)) return false;
  return rel !== '..' && !rel.startsWith(`..${path.sep}`);
}

export function isInsideAny(child: string, roots: readonly string[]): boolean {
  return roots.some((root) => isInside(child, root));
}

/** realpath of an existing directory, or null when it is missing / not resolvable. */
export function realDirOrNull(dir: string | undefined): string | null {
  if (!dir) return null;
  try {
    return realpathSync.native(dir);
  } catch {
    return null;
  }
}
