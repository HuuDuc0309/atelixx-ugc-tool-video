// Run ONE Python script that ships with a skill, with no shell (T-918, contracts/09 §"Script sandbox").
//
// Why this is not the built-in `Bash` tool: Bash goes through a shell (quoting / metachar
// parsing is the classic bypass), inherits the CLI's whole environment (router key, service
// token...) and has escape hatches (`dangerouslyDisableSandbox`, `run_in_background`). Here the
// model supplies only a script id + an argv array; we resolve the script on disk, vet every
// path-like arg, and `spawn(python, [-I, ..., script, ...args], { shell: false })` with a
// hand-built minimal environment, a scratch cwd, a wall-clock timeout, an output cap and (on
// POSIX) RLIMITs applied by a tiny bootstrap.
import { spawn } from 'node:child_process';
import { statSync } from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_ERROR_MESSAGES,
  SCRIPT_ARG_MAX_CHARS,
  SCRIPT_MAX_ARGS,
  SCRIPT_MAX_CALLS_PER_RUN,
  SCRIPT_MEMORY_LIMIT_BYTES,
  SCRIPT_OUTPUT_MAX_BYTES,
  SCRIPT_TIMEOUT_MS,
  type RunScriptInput,
  type RunScriptOutput,
  type ToolError,
} from '@ugc/core';
import { isInside, isInsideAny, realDirOrNull, resolveReal, UnsafePathError } from './fs-guard.js';

/** A rejected request; `message` is safe (and useful) to hand back to the model. */
export class ScriptDeniedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ScriptDeniedError';
  }
}

const SKILL_REGEX = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const SCRIPT_FILE_REGEX = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}\.py$/;
/** Flags whose value is a file the script WRITES: must live in scratch (never in the skills dir). */
const WRITE_FLAGS = new Set(['--out', '--output', '-o', '--file', '--dest', '--to']);

export type ScriptRunnerOptions = {
  /** `<work_space>/.claude/skills` — the only place scripts may come from. */
  skillsRoot: string;
  /** This run's scratch dir (cwd of the script; the only place it may write). */
  scratchDir: string;
  /** Interpreter, default `python3`. */
  pythonBin?: string;
  timeoutMs?: number;
  outputMaxBytes?: number;
  memoryLimitBytes?: number;
  maxCalls?: number;
  /** Extra env for the child (tests only; never sensitive values). */
  extraEnv?: Record<string, string>;
};

export type ScriptRunner = {
  run(input: RunScriptInput): Promise<RunScriptOutput>;
  readonly callCount: number;
};

/** Resolve `<skill>/scripts/<name>.py` (or its absolute form under skillsRoot) to a verified real file. */
export function resolveScript(skillsRoot: string, script: string): string {
  if (typeof script !== 'string' || script.length === 0) throw new ScriptDeniedError('script is empty');
  const absolute = path.isAbsolute(script) || /^[A-Za-z]:/.test(script);
  // A backslash is only meaningful in an absolute Windows path (dev machines); elsewhere it can never match the shape below.
  if (script.includes('\0') || (!absolute && script.includes('\\'))) {
    throw new ScriptDeniedError('script must be "<skill>/scripts/<name>.py"');
  }
  const rootReal = realDirOrNull(skillsRoot);
  if (!rootReal) throw new ScriptDeniedError('skills directory is not available');

  let rel = script;
  if (absolute) {
    const relative = path.relative(rootReal, path.resolve(script));
    if (relative === '' || path.isAbsolute(relative)) throw new ScriptDeniedError('script is outside the skills directory');
    rel = relative.split(path.sep).join('/');
  }
  const parts = rel.split('/');
  const [skill, scriptsDir, file] = parts;
  if (
    parts.length !== 3 ||
    !skill ||
    !file ||
    !SKILL_REGEX.test(skill) ||
    scriptsDir !== 'scripts' ||
    !SCRIPT_FILE_REGEX.test(file)
  ) {
    throw new ScriptDeniedError('script must be "<skill>/scripts/<name>.py" inside the skills directory');
  }

  const skillDir = path.join(rootReal, skill);
  const scriptsPath = path.join(skillDir, 'scripts');
  const filePath = path.join(scriptsPath, file);
  try {
    const skillReal = resolveReal(skillDir);
    const scriptsReal = resolveReal(scriptsPath);
    const fileReal = resolveReal(filePath);
    if (!isInside(skillReal, rootReal) || !isInside(scriptsReal, skillReal) || !isInside(fileReal, scriptsReal)) {
      throw new ScriptDeniedError('script resolves outside its skill scripts directory');
    }
    if (!statSync(fileReal).isFile()) throw new ScriptDeniedError('script is not a regular file');
    return fileReal;
  } catch (err) {
    if (err instanceof ScriptDeniedError) throw err;
    if (err instanceof UnsafePathError) throw new ScriptDeniedError(`script not found or not safe (${err.message})`);
    throw new ScriptDeniedError('script not found');
  }
}

/**
 * Vet argv. Anything containing a path separator (or `~`, or a bare `.`/`..`) is a path: it must
 * resolve (symlinks followed) inside the scratch dir or the skills dir, and a value that a flag
 * WRITES (`--out`, `--file`, ...) must resolve inside scratch. Everything else is opaque text that
 * reaches the script verbatim (there is no shell, so quotes / `$()` / `;` / `&` are inert).
 */
export function validateArgs(
  args: readonly string[],
  roots: { scratchDir: string; skillsRoot: string },
): string[] {
  if (args.length > SCRIPT_MAX_ARGS) throw new ScriptDeniedError(`at most ${SCRIPT_MAX_ARGS} args`);
  const scratchReal = realDirOrNull(roots.scratchDir);
  const skillsReal = realDirOrNull(roots.skillsRoot);
  if (!scratchReal || !skillsReal) throw new ScriptDeniedError('scratch or skills directory is not available');

  const checkPath = (value: string, writes: boolean): void => {
    if (value.startsWith('~')) throw new ScriptDeniedError('"~" paths are not allowed');
    let real: string;
    try {
      real = resolveReal(path.isAbsolute(value) ? value : path.join(scratchReal, value));
    } catch {
      throw new ScriptDeniedError(`path argument is not safe: ${JSON.stringify(value.slice(0, 80))}`);
    }
    const allowed = writes ? [scratchReal] : [scratchReal, skillsReal];
    if (!isInsideAny(real, allowed)) {
      throw new ScriptDeniedError(
        `path argument must be inside the ${writes ? 'scratch' : 'scratch or skills'} directory ` +
          `(an arg containing "/" is a path; a relative one resolves against scratch): ${JSON.stringify(value.slice(0, 80))}`,
      );
    }
  };

  let previousFlag: string | null = null;
  const out: string[] = [];
  for (const arg of args) {
    if (typeof arg !== 'string') throw new ScriptDeniedError('args must be strings');
    if (arg.includes('\0')) throw new ScriptDeniedError('args must not contain NUL');
    if (arg.length > SCRIPT_ARG_MAX_CHARS) throw new ScriptDeniedError(`an arg is longer than ${SCRIPT_ARG_MAX_CHARS} characters`);

    let flag: string | null = null;
    let value = arg;
    if (arg.startsWith('-') && arg.length > 1) {
      const eq = arg.indexOf('=');
      if (eq > 0) {
        flag = arg.slice(0, eq);
        value = arg.slice(eq + 1);
      } else {
        flag = arg;
        value = '';
      }
    }
    // `--out=path` carries its value inline; a standalone `--out` governs the NEXT arg.
    const writes = flag !== null ? WRITE_FLAGS.has(flag) : previousFlag !== null && WRITE_FLAGS.has(previousFlag);
    const pathLike =
      value.includes('/') || value.includes('\\') || value.startsWith('~') || value === '.' || value === '..';
    if (flag !== null && (flag.includes('/') || flag.includes('\\'))) {
      throw new ScriptDeniedError(`a flag must not contain "/": ${JSON.stringify(arg.slice(0, 80))}`);
    }
    // A bare file name (no separator) resolves against the scratch cwd: safe by construction.
    if (pathLike) checkPath(value, writes);
    previousFlag = flag !== null && !arg.includes('=') ? flag : null;
    out.push(arg);
  }
  return out;
}

/** Env for the child: nothing from the parent. No keys, no URLs, no tokens. */
export function buildScriptEnv(scratchDir: string, extra: Record<string, string> = {}): Record<string, string> {
  const env: Record<string, string> = {
    PATH: '/usr/local/bin:/usr/bin:/bin',
    LANG: 'C.UTF-8',
    LC_ALL: 'C.UTF-8',
    // POSIX TZ string (no tzdata needed): scripts that default to "today" use Vietnam time.
    TZ: 'ICT-7',
    HOME: scratchDir,
    TMPDIR: scratchDir,
  };
  if (process.platform === 'win32') {
    // Dev machines only: Python cannot start on Windows without these.
    for (const key of ['SystemRoot', 'PATH']) {
      const value = process.env[key] ?? process.env[key.toUpperCase()];
      if (value) env[key] = value;
    }
    env.TEMP = scratchDir;
    env.TMP = scratchDir;
  }
  return { ...env, ...extra };
}

/**
 * Bootstrap run by `python3 -I -c`: cap memory / file size / CPU / open files (POSIX only),
 * then execute the script as `__main__` with argv = [script, ...args].
 */
export function buildBootstrap(limits: { memoryBytes: number; cpuSeconds: number }): string {
  return [
    'import sys',
    'try:',
    '    import resource',
    `    for _n, _v in (("RLIMIT_AS", ${Math.trunc(limits.memoryBytes)}), ("RLIMIT_FSIZE", ${8 * 1024 * 1024}), ("RLIMIT_CPU", ${Math.trunc(limits.cpuSeconds)}), ("RLIMIT_NOFILE", 64)):`,
    '        try:',
    '            resource.setrlimit(getattr(resource, _n), (_v, _v))',
    '        except (ValueError, OSError, AttributeError):',
    '            pass',
    'except ImportError:',
    '    pass',
    'import runpy',
    '_script = sys.argv[1]',
    'sys.argv = sys.argv[1:]',
    'runpy.run_path(_script, run_name="__main__")',
  ].join('\n');
}

function killTree(child: ReturnType<typeof spawn>): void {
  try {
    if (process.platform !== 'win32' && child.pid) process.kill(-child.pid, 'SIGKILL');
    else child.kill('SIGKILL');
  } catch {
    try {
      child.kill('SIGKILL');
    } catch {
      // already gone
    }
  }
}

function toolError(code: ToolError['code'], message: string): { error: ToolError } {
  return { error: { code, message } };
}

export function createScriptRunner(options: ScriptRunnerOptions): ScriptRunner {
  const pythonBin = options.pythonBin ?? 'python3';
  const timeoutMs = options.timeoutMs ?? SCRIPT_TIMEOUT_MS;
  const outputMax = options.outputMaxBytes ?? SCRIPT_OUTPUT_MAX_BYTES;
  const memoryBytes = options.memoryLimitBytes ?? SCRIPT_MEMORY_LIMIT_BYTES;
  const maxCalls = options.maxCalls ?? SCRIPT_MAX_CALLS_PER_RUN;
  let calls = 0;
  /** One script at a time per run: parallel tool calls queue up instead of racing on scratch. */
  let chain: Promise<unknown> = Promise.resolve();

  const execute = async (input: RunScriptInput): Promise<RunScriptOutput> => {
    let scriptPath: string;
    let args: string[];
    try {
      scriptPath = resolveScript(options.skillsRoot, input.script);
      args = validateArgs(input.args ?? [], { scratchDir: options.scratchDir, skillsRoot: options.skillsRoot });
    } catch (err) {
      if (err instanceof ScriptDeniedError) return toolError('INVALID_PARAMS', `denied: ${err.message}`);
      return toolError('INTERNAL', DEFAULT_ERROR_MESSAGES.INTERNAL);
    }
    // Count only requests that passed validation; denied ones cost nothing (but are still capped by maxTurns).
    if (calls >= maxCalls) {
      return toolError('RATE_LIMITED', `run_script limit reached: at most ${maxCalls} calls per run`);
    }
    calls += 1;

    const scratchReal = realDirOrNull(options.scratchDir) ?? options.scratchDir;
    const bootstrap = buildBootstrap({ memoryBytes, cpuSeconds: Math.ceil(timeoutMs / 1000) + 2 });
    const started = Date.now();

    return await new Promise<RunScriptOutput>((resolve) => {
      let settled = false;
      const finish = (value: RunScriptOutput): void => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(value);
      };

      let child: ReturnType<typeof spawn>;
      try {
        child = spawn(pythonBin, ['-I', '-B', '-X', 'utf8', '-c', bootstrap, scriptPath, ...args], {
          cwd: scratchReal,
          env: buildScriptEnv(scratchReal, options.extraEnv),
          stdio: ['ignore', 'pipe', 'pipe'],
          shell: false,
          windowsHide: true,
          detached: process.platform !== 'win32',
        });
      } catch {
        resolve(toolError('INTERNAL', 'cannot start the script interpreter'));
        return;
      }

      const out: Buffer[] = [];
      const err: Buffer[] = [];
      let outBytes = 0;
      let errBytes = 0;
      let truncated = false;
      let discarded = 0;
      const collect = (chunks: Buffer[], size: number, chunk: Buffer): number => {
        const room = outputMax - size;
        if (room > 0) {
          const kept = chunk.subarray(0, room);
          chunks.push(kept);
          if (kept.length < chunk.length) truncated = true;
          discarded += chunk.length - kept.length;
          return size + kept.length;
        }
        truncated = true;
        discarded += chunk.length;
        return size;
      };

      let timedOut = false;
      const timer = setTimeout(() => {
        timedOut = true;
        killTree(child);
      }, timeoutMs);

      child.stdout?.on('data', (chunk: Buffer) => {
        outBytes = collect(out, outBytes, chunk);
        // A runaway printer is killed long before it can fill memory.
        if (discarded > 8 * outputMax) killTree(child);
      });
      child.stderr?.on('data', (chunk: Buffer) => {
        errBytes = collect(err, errBytes, chunk);
        if (discarded > 8 * outputMax) killTree(child);
      });
      child.on('error', () => {
        finish(toolError('INTERNAL', 'cannot start the script interpreter'));
      });
      child.on('close', (code: number | null) => {
        // The group may still hold stragglers if the script forked: make sure nothing outlives the call.
        if (process.platform !== 'win32') killTree(child);
        if (timedOut) {
          finish(toolError('TIMEOUT', `script exceeded ${Math.round(timeoutMs / 1000)}s and was killed`));
          return;
        }
        const mark = '\n…[truncated]';
        const text = (chunks: Buffer[]): string => Buffer.concat(chunks).toString('utf8');
        const stdout = text(out);
        const stderr = text(err);
        finish({
          ok: code === 0,
          exitCode: code,
          stdout: truncated && outBytes >= outputMax ? stdout + mark : stdout,
          stderr: truncated && errBytes >= outputMax ? stderr + mark : stderr,
          truncated,
          durationMs: Date.now() - started,
        });
      });
    });
  };

  return {
    run(input) {
      const next = chain.then(() => execute(input));
      chain = next.catch(() => undefined);
      return next;
    },
    get callCount() {
      return calls;
    },
  };
}
