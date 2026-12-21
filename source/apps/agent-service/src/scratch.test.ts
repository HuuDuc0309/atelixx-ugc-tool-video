import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { createScratch, parseScratchPath, ScratchError, sweepStaleScratch } from './scratch.js';

const tmp = mkdtempSync(path.join(os.tmpdir(), 't918-scratch-'));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

let canSymlink = false;
try {
  symlinkSync(tmp, path.join(tmp, 'probe-link'), 'dir');
  canSymlink = true;
  rmSync(path.join(tmp, 'probe-link'), { force: true });
} catch {
  canSymlink = false;
}

let n = 0;
const fresh = (limits?: Parameters<typeof createScratch>[2]) => createScratch(path.join(tmp, 'root'), `r${++n}`, limits);

describe('parseScratchPath', () => {
  it('accepts plain names and short sub-paths', () => {
    expect(parseScratchPath('script_v1.md')).toEqual(['script_v1.md']);
    expect(parseScratchPath('a/b/c.json')).toEqual(['a', 'b', 'c.json']);
    expect(parseScratchPath('Notes.TXT')).toEqual(['Notes.TXT']);
  });

  it.each([
    ['empty', ''],
    ['absolute posix', '/etc/passwd.md'],
    ['absolute windows', 'C:\\x.md'],
    ['drive relative', 'C:x.md'],
    ['dot-dot', '../x.md'],
    ['dot-dot inside', 'a/../x.md'],
    ['dots in name', 'a..b.md'],
    ['backslash', 'a\\b.md'],
    ['too deep', 'a/b/c/d.md'],
    ['hidden', '.hidden.md'],
    ['space', 'my file.md'],
    ['NUL', 'a\0.md'],
    ['shell chars', 'a;b.md'],
    ['python file', 'evil.py'],
    ['shell file', 'run.sh'],
    ['no extension', 'README'],
    ['too long', `${'a'.repeat(130)}.md`],
    ['unicode name', 'kịchbản.md'],
  ])('rejects %s', (_label, input) => {
    expect(() => parseScratchPath(input)).toThrow(ScratchError);
  });
});

describe('createScratch', () => {
  it('creates a private dir and writes files inside it', () => {
    const s = fresh();
    const written = s.write('script_v1.md', 'nội dung kịch bản');
    expect(written.path).toBe(path.join(s.dir, 'script_v1.md'));
    expect(readFileSync(written.path, 'utf8')).toBe('nội dung kịch bản');
    expect(written.bytes).toBe(Buffer.byteLength('nội dung kịch bản'));
    s.write('sub/dir/x.json', '{}');
    expect(existsSync(path.join(s.dir, 'sub', 'dir', 'x.json'))).toBe(true);
  });

  it('overwrites an existing file', () => {
    const s = fresh();
    s.write('a.md', 'one');
    s.write('a.md', 'two');
    expect(readFileSync(path.join(s.dir, 'a.md'), 'utf8')).toBe('two');
  });

  it('refuses paths that would leave the dir (nothing is created outside)', () => {
    const s = fresh();
    for (const bad of ['../escape.md', '/tmp/escape.md', 'a/../../escape.md']) {
      expect(() => s.write(bad, 'x')).toThrow(ScratchError);
    }
    expect(existsSync(path.join(path.dirname(s.dir), 'escape.md'))).toBe(false);
  });

  it('refuses to write through a symlinked file or directory', () => {
    if (!canSymlink) return;
    const s = fresh();
    const outside = path.join(tmp, 'outside');
    mkdirSync(outside, { recursive: true });
    writeFileSync(path.join(outside, 'victim.md'), 'ORIGINAL');
    symlinkSync(path.join(outside, 'victim.md'), path.join(s.dir, 'link.md'), 'file');
    symlinkSync(outside, path.join(s.dir, 'dirlink'), 'dir');
    expect(() => s.write('link.md', 'PWNED')).toThrow(ScratchError);
    expect(() => s.write('dirlink/new.md', 'PWNED')).toThrow(ScratchError);
    expect(readFileSync(path.join(outside, 'victim.md'), 'utf8')).toBe('ORIGINAL');
    expect(existsSync(path.join(outside, 'new.md'))).toBe(false);
  });

  it('refuses a directory where a file is expected', () => {
    const s = fresh();
    mkdirSync(path.join(s.dir, 'x.md'));
    expect(() => s.write('x.md', 'hi')).toThrow(ScratchError);
  });

  it('enforces size, file-count and total-byte limits', () => {
    const s = fresh({ maxFiles: 2, maxFileChars: 10, maxTotalBytes: 15 });
    expect(() => s.write('big.md', 'x'.repeat(11))).toThrow(/longer than/);
    s.write('a.md', '1234567890');
    expect(() => s.write('b.md', '123456')).toThrow(/bytes per run/);
    s.write('b.md', '12345');
    expect(() => s.write('c.md', '1')).toThrow(/files per run/);
    // overwriting an existing file stays allowed within the quota
    s.write('a.md', 'abc');
  });

  it('dispose removes everything, and a recreated run starts empty', () => {
    const s = fresh();
    s.write('a.md', 'x');
    s.dispose();
    expect(existsSync(s.dir)).toBe(false);
    s.dispose(); // idempotent
    const again = createScratch(path.join(tmp, 'root'), `r${n}`);
    expect(existsSync(path.join(again.dir, 'a.md'))).toBe(false);
  });

  it('sanitises the run id used in the dir name', () => {
    const s = createScratch(path.join(tmp, 'root'), '../../evil id');
    expect(path.dirname(s.dir)).toBe(path.join(tmp, 'root'));
  });
});

describe('sweepStaleScratch', () => {
  it('removes only old run-* dirs', () => {
    const root = path.join(tmp, 'sweep');
    mkdirSync(path.join(root, 'run-old'), { recursive: true });
    mkdirSync(path.join(root, 'run-new'), { recursive: true });
    mkdirSync(path.join(root, 'keep-me'), { recursive: true });
    const old = new Date(Date.now() - 3 * 3600_000);
    utimesSync(path.join(root, 'run-old'), old, old);
    expect(sweepStaleScratch(root, 3600_000)).toBe(1);
    expect(existsSync(path.join(root, 'run-old'))).toBe(false);
    expect(existsSync(path.join(root, 'run-new'))).toBe(true);
    expect(existsSync(path.join(root, 'keep-me'))).toBe(true);
    expect(sweepStaleScratch(path.join(tmp, 'missing'), 1)).toBe(0);
  });
});
