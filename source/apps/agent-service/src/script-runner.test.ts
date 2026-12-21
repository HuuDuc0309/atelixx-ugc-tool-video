import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { RunScriptOutput } from '@ugc/core';
import { afterAll, afterEach, describe, expect, it } from 'vitest';
import { createScratch, type Scratch } from './scratch.js';
import { buildScriptEnv, createScriptRunner, resolveScript, ScriptDeniedError, validateArgs } from './script-runner.js';

// --- python probe: the runner needs a real interpreter (python3 in the image, python on Windows dev) ---
function findPython(): string | null {
  for (const bin of [process.env.AGENT_PYTHON_BIN, 'python3', 'python'].filter(Boolean) as string[]) {
    const probe = spawnSync(bin, ['-I', '-c', 'import sys; sys.exit(0 if sys.version_info >= (3, 8) else 1)']);
    if (probe.status === 0) return bin;
  }
  return null;
}
const PYTHON = findPython();

const SCRIPTS: Record<string, string> = {
  'echo_args.py': 'import sys, json\nprint(json.dumps(sys.argv[1:], ensure_ascii=False))\n',
  'env_dump.py':
    'import os, sys, json\nprint(json.dumps({"env": dict(os.environ), "cwd": os.getcwd(), "isolated": sys.flags.isolated, "argv0": sys.argv[0], "name": __name__}))\n',
  'fail.py': 'import sys\nsys.stderr.write("boom\\n")\nsys.stdout.write("partial\\n")\nsys.exit(3)\n',
  'sleep.py': 'import os, time\nopen("pid.txt", "w").write(str(os.getpid()))\ntime.sleep(60)\n',
  'flood.py': 'import sys\nsys.stdout.write("x" * 3000000)\nsys.stderr.write("e" * 3000000)\n',
  'reader.py': 'import sys\nprint(open(sys.argv[1], encoding="utf-8").read())\n',
  'writer.py':
    'import argparse\nap = argparse.ArgumentParser()\nap.add_argument("--out")\na = ap.parse_args()\nopen(a.out, "w", encoding="utf-8").write("hi")\nprint("wrote")\n',
  'viet.py': 'print("Bản mới: sữa Grow Gold — 15 giây")\n',
};

let root: string;
let skillsRoot: string;
let outside: string;
let scratch: Scratch;
let symlinksWork = false;

function setup(): void {
  root = mkdtempSync(path.join(os.tmpdir(), 't918-runner-'));
  const ws = path.join(root, 'ws');
  skillsRoot = path.join(ws, '.claude', 'skills');
  const scriptsDir = path.join(skillsRoot, 'demo', 'scripts');
  mkdirSync(scriptsDir, { recursive: true });
  mkdirSync(path.join(skillsRoot, 'demo', 'assets'), { recursive: true });
  for (const [name, body] of Object.entries(SCRIPTS)) writeFileSync(path.join(scriptsDir, name), body);
  writeFileSync(path.join(skillsRoot, 'demo', 'assets', 'data.json'), '{"k":"v"}');
  outside = path.join(root, 'outside');
  mkdirSync(outside);
  writeFileSync(path.join(outside, 'evil.py'), 'print("EVIL RAN")\n');
  writeFileSync(path.join(outside, 'secret.txt'), 'TOP-SECRET');
  scratch = createScratch(path.join(root, 'scratch-root'), 'run1');
  try {
    symlinkSync(path.join(outside, 'evil.py'), path.join(scriptsDir, 'link.py'), 'file');
    symlinksWork = true;
  } catch {
    symlinksWork = false;
  }
}

setup(); // top level: it.each tables below need the paths at collection time
afterAll(() => rmSync(root, { recursive: true, force: true }));

const runner = (extra: Record<string, unknown> = {}) =>
  createScriptRunner({ skillsRoot, scratchDir: scratch.dir, pythonBin: PYTHON ?? 'python3', ...extra });

async function run(script: string, args?: string[], extra: Record<string, unknown> = {}): Promise<RunScriptOutput> {
  return runner(extra).run({ script, ...(args ? { args } : {}) });
}

function expectDenied(result: RunScriptOutput, fragment?: string): void {
  expect('error' in result).toBe(true);
  if ('error' in result) {
    expect(result.error.code).toBe('INVALID_PARAMS');
    if (fragment) expect(result.error.message).toContain(fragment);
  }
}

describe('resolveScript (allowlist, no interpreter needed)', () => {
  it('accepts <skill>/scripts/<name>.py and the absolute form under the skills dir', () => {
    const rel = resolveScript(skillsRoot, 'demo/scripts/echo_args.py');
    expect(path.basename(rel)).toBe('echo_args.py');
    expect(resolveScript(skillsRoot, path.join(skillsRoot, 'demo', 'scripts', 'echo_args.py'))).toBe(rel);
  });

  it.each([
    ['empty', ''],
    ['shell chain', 'demo/scripts/echo_args.py; rm -rf /'],
    ['pipe', 'demo/scripts/echo_args.py | cat'],
    ['command substitution', 'demo/scripts/$(id).py'],
    ['backtick', 'demo/scripts/`id`.py'],
    ['space', 'demo/scripts/echo args.py'],
    ['redirect', 'demo/scripts/echo_args.py > x'],
    ['ampersand', 'demo/scripts/a.py && b.py'],
    ['newline', 'demo/scripts/echo_args.py\nid'],
    ['backslash', 'demo\\scripts\\echo_args.py'],
    ['NUL', 'demo/scripts/echo_args.py\0.txt'],
    ['wrong extension', 'demo/scripts/echo_args.sh'],
    ['no extension', 'demo/scripts/echo_args'],
    ['not in scripts/', 'demo/assets/data.py'],
    ['nested dir', 'demo/scripts/sub/x.py'],
    ['too short', 'scripts/echo_args.py'],
    ['traversal', 'demo/scripts/../../../outside/evil.py'],
    ['traversal in skill', '../demo/scripts/echo_args.py'],
    ['uppercase skill', 'Demo/scripts/echo_args.py'],
    ['hidden file', 'demo/scripts/.hidden.py'],
    ['interpreter flag as script', '-c'],
    ['missing script', 'demo/scripts/nope.py'],
    ['missing skill', 'ghost/scripts/echo_args.py'],
  ])('rejects %s', (_label, script) => {
    expect(() => resolveScript(skillsRoot, script)).toThrow(ScriptDeniedError);
  });

  it('rejects an absolute path outside the skills dir and one that merely shares the prefix', () => {
    expect(() => resolveScript(skillsRoot, path.join(outside, 'evil.py'))).toThrow(ScriptDeniedError);
    expect(() => resolveScript(skillsRoot, `${skillsRoot}-evil${path.sep}demo${path.sep}scripts${path.sep}x.py`)).toThrow(
      ScriptDeniedError,
    );
    expect(() => resolveScript(skillsRoot, '/etc/passwd')).toThrow(ScriptDeniedError);
  });

  it('rejects a script that is a symlink leaving the scripts dir', () => {
    if (!symlinksWork) return;
    expect(() => resolveScript(skillsRoot, 'demo/scripts/link.py')).toThrow(ScriptDeniedError);
  });

  it('rejects a skills dir that does not exist', () => {
    expect(() => resolveScript(path.join(root, 'no-skills'), 'demo/scripts/echo_args.py')).toThrow(ScriptDeniedError);
  });
});

describe('validateArgs (path confinement, no interpreter needed)', () => {
  const roots = () => ({ scratchDir: scratch.dir, skillsRoot });

  it('passes free text through untouched, shell metacharacters included', () => {
    const args = ['--shop', 'Cửa hàng "Mẹ & Bé"', 'giảm 10/12', '--deal', '$(touch pwned); rm -rf `x` | cat > y', "it's", '--n=5', '-3', 'script.md'];
    expect(validateArgs(args, roots())).toEqual(args);
  });

  it('accepts paths inside scratch and (for reads) inside the skills dir', () => {
    expect(() => validateArgs([path.join(scratch.dir, 'a.md')], roots())).not.toThrow();
    expect(() => validateArgs(['--facts', path.join(skillsRoot, 'demo', 'assets', 'data.json')], roots())).not.toThrow();
    expect(() => validateArgs([`--facts=${path.join(skillsRoot, 'demo', 'assets', 'data.json')}`], roots())).not.toThrow();
    expect(() => validateArgs(['--out', 'result.json', '--file=notes.md'], roots())).not.toThrow();
    expect(() => validateArgs(['--out', path.join(scratch.dir, 'sub', 'r.json')], roots())).not.toThrow();
  });

  it.each([
    ['absolute outside', [path.join(outside, 'secret.txt')]],
    ['/etc/passwd', ['/etc/passwd']],
    ['relative traversal', ['../../outside/secret.txt']],
    ['dot-dot only', ['..']],
    ['value after flag', ['--facts', path.join(outside, 'secret.txt')]],
    ['inline flag value', [`--facts=${path.join(outside, 'secret.txt')}`]],
    ['tilde', ['~/x']],
    ['tilde inline', ['--facts=~/x']],
    ['glued short flag with slash', ['-o/etc/x']],
    ['flag with slash', ['--a/b=c']],
    ['backslash traversal', ['..\\..\\x']],
    ['skills dir for a WRITE flag (--out)', ['--out', path.join(skillsRoot, 'demo', 'assets', 'data.json')]],
    ['skills dir for a WRITE flag (--file=)', [`--file=${path.join(skillsRoot, 'demo', 'assets', 'data.json')}`]],
    ['skills dir for a WRITE flag (-o)', ['-o', path.join(skillsRoot, 'x.json')]],
    ['free text that traverses', ['10/../../12']],
  ])('rejects %s', (_label, args) => {
    expect(() => validateArgs(args as string[], roots())).toThrow(ScriptDeniedError);
  });

  it('rejects NUL, oversized and too many args', () => {
    expect(() => validateArgs(['a\0b'], roots())).toThrow(ScriptDeniedError);
    expect(() => validateArgs(['a'.repeat(2001)], roots())).toThrow(ScriptDeniedError);
    expect(() => validateArgs(Array.from({ length: 33 }, () => 'a'), roots())).toThrow(ScriptDeniedError);
  });

  it('rejects a symlink inside scratch that points outside', () => {
    if (!symlinksWork) return;
    const link = path.join(scratch.dir, 'to-outside.txt');
    symlinkSync(path.join(outside, 'secret.txt'), link, 'file');
    expect(() => validateArgs([link], roots())).toThrow(ScriptDeniedError);
    expect(() => validateArgs(['--out', link], roots())).toThrow(ScriptDeniedError);
    rmSync(link, { force: true });
  });

  it('rejects a path that goes through a dangling symlink', () => {
    if (!symlinksWork) return;
    const link = path.join(scratch.dir, 'dangling');
    symlinkSync(path.join(outside, 'not-yet'), link, 'dir');
    expect(() => validateArgs([path.join(link, 'x.json')], roots())).toThrow(ScriptDeniedError);
    rmSync(link, { force: true, recursive: true });
  });
});

describe('buildScriptEnv', () => {
  it('is built from scratch: only a fixed minimal set, no inherited variables', () => {
    const saved = { ...process.env };
    process.env.SERVICE_TOKEN = 'leak-svc-1';
    process.env.ROUTER_API_KEY = 'leak-rk-2';
    try {
      const env = buildScriptEnv('/scratch/x');
      const posixKeys = ['PATH', 'LANG', 'LC_ALL', 'TZ', 'HOME', 'TMPDIR'];
      for (const key of posixKeys) expect(env).toHaveProperty(key);
      expect(JSON.stringify(env)).not.toMatch(/leak-/);
      expect(env.HOME).toBe('/scratch/x');
      if (process.platform !== 'win32') expect(Object.keys(env).sort()).toEqual([...posixKeys].sort());
    } finally {
      delete process.env.SERVICE_TOKEN;
      delete process.env.ROUTER_API_KEY;
      Object.assign(process.env, saved);
    }
  });
});

describe.skipIf(!PYTHON)('createScriptRunner (real python)', () => {
  const cleanup: string[] = [];
  afterEach(() => {
    for (const key of ['SERVICE_TOKEN', 'ROUTER_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'MONGO_URL', 'REDIS_URL', 'MINIO_SECRET_KEY', 'GEMINI_API_KEY', 'PYTHONPATH', 'PYTHONSTARTUP']) {
      delete process.env[key];
    }
    for (const file of cleanup.splice(0)) rmSync(file, { force: true });
  });

  it('runs a valid script; argv arrives verbatim and nothing is interpreted by a shell', async () => {
    const args = ['two words', '$(touch pwned)', '; touch pwned2', '`touch pwned3`', "q'uote", '"dq"', '--deal=a&b|c>d', 'Mẹ & Bé'];
    const res = await run('demo/scripts/echo_args.py', args);
    expect('error' in res).toBe(false);
    if ('error' in res) return;
    expect(res.ok).toBe(true);
    expect(res.exitCode).toBe(0);
    expect(JSON.parse(res.stdout)).toEqual(args);
    for (const f of ['pwned', 'pwned2', 'pwned3']) expect(existsSync(path.join(scratch.dir, f))).toBe(false);
  });

  it('works through the absolute path form too', async () => {
    const res = await run(path.join(skillsRoot, 'demo', 'scripts', 'echo_args.py'), ['x']);
    expect('error' in res).toBe(false);
  });

  it('returns Vietnamese output intact (UTF-8 on the pipe)', async () => {
    const res = await run('demo/scripts/viet.py');
    if ('error' in res) throw new Error(res.error.message);
    expect(res.stdout.trim()).toBe('Bản mới: sữa Grow Gold — 15 giây');
  });

  it('runs isolated (-I) with scratch as cwd and HOME', async () => {
    process.env.PYTHONPATH = outside; // must be ignored by -I
    const res = await run('demo/scripts/env_dump.py');
    if ('error' in res) throw new Error(res.error.message);
    const info = JSON.parse(res.stdout) as { env: Record<string, string>; cwd: string; isolated: number; name: string };
    expect(info.isolated).toBe(1);
    expect(info.name).toBe('__main__');
    expect(path.resolve(info.cwd).toLowerCase()).toBe(path.resolve(scratch.dir).toLowerCase());
    expect(info.env.HOME).toBe(scratch.dir);
    expect(info.env.PYTHONPATH).toBeUndefined();
  });

  it('does not leak the parent environment (service token, router key, db urls) into the process', async () => {
    Object.assign(process.env, {
      SERVICE_TOKEN: 'leak-service-token',
      ROUTER_API_KEY: 'leak-router-key',
      ANTHROPIC_AUTH_TOKEN: 'leak-anthropic',
      MONGO_URL: 'mongodb://leak:leak@mongo/x',
      REDIS_URL: 'redis://leak-redis',
      MINIO_SECRET_KEY: 'leak-minio',
      GEMINI_API_KEY: 'leak-gemini',
    });
    const res = await run('demo/scripts/env_dump.py');
    if ('error' in res) throw new Error(res.error.message);
    expect(res.stdout).not.toMatch(/leak/i);
    const keys = Object.keys((JSON.parse(res.stdout) as { env: object }).env).map((k) => k.toUpperCase());
    for (const banned of ['SERVICE_TOKEN', 'ROUTER_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'MONGO_URL', 'REDIS_URL', 'MINIO_SECRET_KEY', 'GEMINI_API_KEY']) {
      expect(keys).not.toContain(banned);
    }
  });

  it('reports a non-zero exit with stdout and stderr (not as a tool error)', async () => {
    const res = await run('demo/scripts/fail.py');
    expect(res).toMatchObject({ ok: false, exitCode: 3 });
    if ('error' in res) return;
    expect(res.stderr).toContain('boom');
    expect(res.stdout).toContain('partial');
  });

  it('kills a script that runs past the timeout (and the process is gone)', async () => {
    const started = Date.now();
    const res = await run('demo/scripts/sleep.py', undefined, { timeoutMs: 800 });
    expect(Date.now() - started).toBeLessThan(15_000);
    expect(res).toMatchObject({ error: { code: 'TIMEOUT' } });
    const pidFile = path.join(scratch.dir, 'pid.txt');
    cleanup.push(pidFile);
    if (existsSync(pidFile)) {
      const pid = Number(readFileSync(pidFile, 'utf8'));
      await new Promise((r) => setTimeout(r, 300));
      expect(() => process.kill(pid, 0)).toThrow();
    }
  }, 30_000);

  it('caps stdout and stderr and still finishes quickly', async () => {
    const started = Date.now();
    const res = await run('demo/scripts/flood.py', undefined, { outputMaxBytes: 1000 });
    if ('error' in res) throw new Error(res.error.message);
    expect(res.truncated).toBe(true);
    expect(res.stdout.length).toBeLessThan(1100);
    expect(res.stdout).toContain('[truncated]');
    expect(res.stderr.length).toBeLessThan(1100);
    expect(Date.now() - started).toBeLessThan(15_000);
  }, 30_000);

  it('limits the number of calls per run', async () => {
    const limited = runner({ maxCalls: 2 });
    expect('error' in (await limited.run({ script: 'demo/scripts/echo_args.py' }))).toBe(false);
    expect('error' in (await limited.run({ script: 'demo/scripts/echo_args.py' }))).toBe(false);
    const third = await limited.run({ script: 'demo/scripts/echo_args.py' });
    expect(third).toMatchObject({ error: { code: 'RATE_LIMITED' } });
    expect(limited.callCount).toBe(2);
  });

  it('refuses everything outside the allowlist without starting a process', async () => {
    const limited = runner();
    for (const script of ['demo/scripts/echo_args.py; id', 'demo/scripts/../../../outside/evil.py', path.join(outside, 'evil.py'), 'demo/scripts/link.py']) {
      expectDenied(await limited.run({ script }), 'denied');
    }
    expect(limited.callCount).toBe(0);
  });

  it('reads a file from scratch and from the skills dir, never from outside', async () => {
    writeFileSync(path.join(scratch.dir, 'in.md'), 'từ scratch');
    const fromScratch = await run('demo/scripts/reader.py', ['in.md']);
    if ('error' in fromScratch) throw new Error(fromScratch.error.message);
    expect(fromScratch.stdout.trim()).toBe('từ scratch');
    const fromSkill = await run('demo/scripts/reader.py', [path.join(skillsRoot, 'demo', 'assets', 'data.json')]);
    if ('error' in fromSkill) throw new Error(fromSkill.error.message);
    expect(fromSkill.stdout).toContain('"k"');
    expectDenied(await run('demo/scripts/reader.py', [path.join(outside, 'secret.txt')]), 'inside');
    expectDenied(await run('demo/scripts/reader.py', ['/etc/passwd']), 'inside');
  });

  it('lets a script write into scratch via --out, and refuses --out into the skills dir', async () => {
    const ok = await run('demo/scripts/writer.py', ['--out', 'result.json']);
    if ('error' in ok) throw new Error(ok.error.message);
    expect(readFileSync(path.join(scratch.dir, 'result.json'), 'utf8')).toBe('hi');
    const target = path.join(skillsRoot, 'demo', 'assets', 'data.json');
    expectDenied(await run('demo/scripts/writer.py', ['--out', target]));
    expect(readFileSync(target, 'utf8')).toBe('{"k":"v"}');
  });

  it('serialises parallel calls of one run', async () => {
    const r = runner();
    const results = await Promise.all([1, 2, 3].map((n) => r.run({ script: 'demo/scripts/echo_args.py', args: [String(n)] })));
    expect(results.map((x) => ('error' in x ? 'E' : JSON.parse(x.stdout)[0]))).toEqual(['1', '2', '3']);
  });

  it('reports a missing interpreter as an internal tool error (no throw)', async () => {
    const res = await createScriptRunner({ skillsRoot, scratchDir: scratch.dir, pythonBin: 'definitely-not-python-xyz' }).run({
      script: 'demo/scripts/echo_args.py',
    });
    expect(res).toMatchObject({ error: { code: 'INTERNAL' } });
  });
});
