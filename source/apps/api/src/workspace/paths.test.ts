import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AppError } from '@ugc/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { resolveSafePath, safePath } from './paths.js';

let root: string;
let outside: string;

/**
 * Windows without Developer Mode / admin rights refuses `symlink()` with EPERM; directory
 * junctions still work, file symlinks do not. Probe once so the file-symlink case can skip
 * with a reason instead of failing on the dev machine (CI on Linux runs both).
 */
const symlinkSupport = { file: true, dir: true };

async function probeSymlinkSupport(): Promise<void> {
  const base = await mkdtemp(join(tmpdir(), 'ugc-symlink-probe-'));
  try {
    const target = join(base, 'target');
    await mkdir(target, { recursive: true });
    await writeFile(join(target, 'f.md'), '#');
    try {
      await symlink(target, join(base, 'dir-link'), 'junction');
    } catch {
      symlinkSupport.dir = false;
    }
    try {
      await symlink(join(target, 'f.md'), join(base, 'file-link'));
    } catch {
      symlinkSupport.file = false;
    }
  } finally {
    await rm(base, { recursive: true, force: true });
  }
}

const probe = probeSymlinkSupport();

beforeEach(async () => {
  await probe;
  const base = await mkdtemp(join(tmpdir(), 'ugc-paths-'));
  root = join(base, 'work_space');
  outside = join(base, 'outside');
  await mkdir(join(root, 'templates', 'demo'), { recursive: true });
  await mkdir(outside, { recursive: true });
  await writeFile(join(root, 'templates', 'demo', 'template.json'), '{}');
  await writeFile(join(outside, 'secret.md'), '# secret');
});

afterEach(async () => {
  await rm(join(root, '..'), { recursive: true, force: true });
});

function expectInvalidParams(fn: () => unknown): AppError {
  try {
    fn();
  } catch (err) {
    expect(err).toBeInstanceOf(AppError);
    const appErr = err as AppError;
    expect(appErr.code).toBe('INVALID_PARAMS');
    expect(appErr.httpStatus).toBe(400);
    return appErr;
  }
  throw new Error('expected safePath to throw');
}

describe('safePath (lexical)', () => {
  it('resolves a valid relative path inside the root', () => {
    expect(safePath(root, 'templates/demo/template.json')).toBe(
      join(root, 'templates', 'demo', 'template.json'),
    );
  });

  it('rejects parent traversal', () => {
    expectInvalidParams(() => safePath(root, '../outside/secret.md'));
    expectInvalidParams(() => safePath(root, 'templates/../../outside/secret.md'));
    expectInvalidParams(() => safePath(root, 'templates/./demo/template.json'));
  });

  it('rejects absolute paths and backslashes', () => {
    expectInvalidParams(() => safePath(root, '/etc/passwd.md'));
    expectInvalidParams(() => safePath(root, 'C:/Windows/win.ini'));
    expectInvalidParams(() => safePath(root, 'templates\\demo\\template.json'));
  });

  it('rejects non-whitelisted extensions and NUL bytes', () => {
    expectInvalidParams(() => safePath(root, 'templates/demo/template.exe'));
    expectInvalidParams(() => safePath(root, 'templates/demo/template.json\0'));
    expectInvalidParams(() => safePath(root, ''));
  });
});

describe('resolveSafePath (symlinks)', () => {
  it('resolves existing files and not-yet-created files', async () => {
    await expect(resolveSafePath(root, 'templates/demo/template.json')).resolves.toBe(
      join(root, 'templates', 'demo', 'template.json'),
    );
    await expect(resolveSafePath(root, 'templates/demo/new-file.md')).resolves.toBe(
      join(root, 'templates', 'demo', 'new-file.md'),
    );
  });

  it.skipIf(() => !symlinkSupport.file)(
    'rejects a symlinked file pointing outside the work_space (skipped: OS denies file symlinks)',
    async () => {
      await symlink(join(outside, 'secret.md'), join(root, 'templates', 'demo', 'link.md'));
      await expect(resolveSafePath(root, 'templates/demo/link.md')).rejects.toMatchObject({
        code: 'INVALID_PARAMS',
      });
    },
  );

  it('rejects a symlinked directory on the way', async () => {
    // `junction` works on Windows without Developer Mode; POSIX ignores the type.
    await symlink(outside, join(root, 'linked-dir'), 'junction');
    await expect(resolveSafePath(root, 'linked-dir/secret.md')).rejects.toMatchObject({
      code: 'INVALID_PARAMS',
    });
  });

  it('rejects a missing work_space root', async () => {
    await rm(root, { recursive: true, force: true });
    await expect(resolveSafePath(root, 'templates/demo/template.json')).rejects.toMatchObject({
      code: 'INVALID_PARAMS',
    });
  });
});
