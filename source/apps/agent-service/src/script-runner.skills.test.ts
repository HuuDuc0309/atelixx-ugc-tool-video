// T-918 DoD: run the REAL Grow Gold skill scripts (copied to a temp work_space) through the same
// permission layer the agent uses (resolveScript + validateArgs + sandboxed spawn). Skipped when
// the demo skill (untracked `temp/`) or a Python interpreter is not on this machine.
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLogger } from '@ugc/shared/agent';
import { afterAll, describe, expect, it } from 'vitest';
import { createScriptSandbox } from './script-sandbox.js';

const DEMO = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../../temp/resources/templates/Temp V1/_build/atelixx-growgold-ugc',
);

function findPython(): string | null {
  for (const bin of [process.env.AGENT_PYTHON_BIN, 'python3', 'python'].filter(Boolean) as string[]) {
    if (spawnSync(bin, ['-I', '-c', 'import sys; sys.exit(0 if sys.version_info >= (3, 8) else 1)']).status === 0) return bin;
  }
  return null;
}
const PYTHON = findPython();
const ready = !!PYTHON && existsSync(path.join(DEMO, 'scripts', 'compose.py'));

const logger = createLogger({ service: 'agent-service-test', level: 'silent' });
const root = mkdtempSync(path.join(os.tmpdir(), 't918-skill-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));

describe.skipIf(!ready)('real Grow Gold skill scripts through the sandbox', () => {
  const ws = path.join(root, 'ws');
  const skillDir = path.join(ws, '.claude', 'skills', 'atelixx-growgold-ugc');
  if (ready) cpSync(DEMO, skillDir, { recursive: true });
  const sandbox = ready
    ? createScriptSandbox({ runId: 'real1', workSpaceDir: ws, config: { pythonBin: PYTHON as string, scratchRoot: path.join(root, 'scratch') }, logger })
    : (null as never);
  const S = (name: string) => `atelixx-growgold-ugc/scripts/${name}`;
  const ok = async (script: string, args: string[] = []) => {
    const res = await sandbox.runScript({ script, args });
    if ('error' in res) throw new Error(`${script}: ${res.error.message}`);
    return res;
  };

  it('season.py (date) runs', async () => {
    const res = await ok(S('season.py'), ['--date', '2026-12-21']);
    expect(res.exitCode).toBe(0);
    expect(res.stdout.length).toBeGreaterThan(0);
    expect(res.stderr).not.toMatch(/Traceback/);
  });

  it('phonetic.py rewrites the brand as spoken', async () => {
    const res = await ok(S('phonetic.py'), ['Abbott Grow Gold Canxi']);
    expect(res.exitCode).toBe(0);
    expect(res.stdout.trim()).not.toBe('Abbott Grow Gold Canxi');
    expect(res.stdout.toLowerCase()).toContain('bot');
  });

  it('pace.py (library module) loads without error', async () => {
    const res = await ok(S('pace.py'));
    expect(res.exitCode).toBe(0);
  });

  let composed = '';
  it('compose.py builds a script table (mode B)', async () => {
    const res = await ok(S('compose.py'), ['--duration', '15', '--format', 'mix', '--seed', '3', '--variants', '1']);
    expect(res.exitCode).toBe(0);
    expect(res.stdout).toContain('| Giây |');
    composed = res.stdout;
  });

  it('write_scratch + phonetic.py --file + check_script.py work on the composed script', async () => {
    expect(composed.length).toBeGreaterThan(100);
    const written = sandbox.writeScratch({ path: 'script_ugc_v1.md', content: composed });
    expect('error' in written).toBe(false);
    const fixed = await ok(S('phonetic.py'), ['--file', 'script_ugc_v1.md']);
    expect(fixed.exitCode).toBe(0);
    const checked = await ok(S('check_script.py'), ['script_ugc_v1.md', '--type', 'ugc', '--format', 'mix', '--duration', '15', '--date', '2026-12-21']);
    expect([0, 1]).toContain(checked.exitCode); // 1 = the script's own ERROR findings, still a clean run
    expect(checked.stderr).not.toMatch(/Traceback/);
    expect(checked.stdout.length).toBeGreaterThan(0);
  });

  it('assemble_prompt_json.py reads a preset from the skills dir and writes only into scratch', async () => {
    const standard = readFileSync(path.join(skillDir, 'assets', 'standard_prompt_A_hop-le.md'), 'utf8');
    expect('error' in sandbox.writeScratch({ path: 'prompt_a.md', content: standard })).toBe(false);
    const preset = path.join(skillDir, 'assets', 'prompt_presets', 'abbott-grow-gold-180ml-4pack.json');
    const res = await ok(S('assemble_prompt_json.py'), ['prompt_a.md', '--product', preset, '--out', 'prompt_a.json', '--duration', '15']);
    expect(res.stderr).not.toMatch(/Traceback/);
    expect([0, 1]).toContain(res.exitCode);
    expect(existsSync(path.join(sandbox.scratchDir, 'prompt_a.json'))).toBe(true);
    // --out into the skills dir is refused before Python starts.
    const denied = await sandbox.runScript({ script: S('assemble_prompt_json.py'), args: ['prompt_a.md', '--product', preset, '--out', path.join(skillDir, 'assets', 'x.json')] });
    expect(denied).toMatchObject({ error: { code: 'INVALID_PARAMS' } });
    expect(existsSync(path.join(skillDir, 'assets', 'x.json'))).toBe(false);
  });

  it('refuses everything that is not a skill script', async () => {
    for (const script of ['atelixx-growgold-ugc/assets/pools.json', 'atelixx-growgold-ugc/scripts/analyze_reference_video.sh', '../../etc/passwd']) {
      expect(await sandbox.runScript({ script })).toMatchObject({ error: { code: 'INVALID_PARAMS' } });
    }
  });

  it('dispose removes the scratch dir', () => {
    const dir = sandbox.scratchDir;
    sandbox.dispose();
    expect(existsSync(dir)).toBe(false);
  });
});
