// T-934: ids-only script memory, agent side (pure helpers + the REAL retailer-v2 composer through the sandbox).
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ScriptMetaSchema, type ScriptMeta } from '@ugc/core';
import { createLogger } from '@ugc/shared/agent';
import { afterAll, describe, expect, it } from 'vitest';
import { RECENT_SCRATCH_FILE, extractScriptMeta, isComposeScript, recentScriptsFile } from './script-meta.js';
import { createScriptSandbox } from './script-sandbox.js';

const META_LINE =
  'META: {"seed":7,"template":"A","chain":["open_rush","sell_show"],"claims":["d3_k2","protein"],' +
  '"lines":[{"role":"hook","cuts":[1],"id":"1a2b3c4d","text":"Chị ơi lấy giúp em một lốc nhé"},{"role":"cta","cuts":[7],"id":"deadbeef","text":"Thêm vào giỏ hàng"}]}';

describe('extractScriptMeta', () => {
  it('maps the META line to ids only: the spoken text never survives', () => {
    const meta = extractScriptMeta(`| table |\n\n${META_LINE}\n`);
    expect(meta).toEqual({ template: 'A', chain: ['open_rush', 'sell_show'], claims: ['d3_k2', 'protein'], lineIds: ['1a2b3c4d', 'deadbeef'], seed: 7 });
    expect(JSON.stringify(meta)).not.toContain('Chị ơi');
  });

  it('takes the LAST META of the output (several variants print one each), ignoring a truncation marker after it', () => {
    const first = META_LINE.replace('"seed":7', '"seed":1');
    const last = META_LINE.replace('"seed":7', '"seed":3');
    expect(extractScriptMeta(`${first}\ntable\n${last}\n…[truncated]`)?.seed).toBe(3);
  });

  it('is null for no META, broken JSON, a cut line, or ids that are really text', () => {
    expect(extractScriptMeta('no meta here')).toBeNull();
    expect(extractScriptMeta('META: {not json')).toBeNull();
    expect(extractScriptMeta(META_LINE.slice(0, 60))).toBeNull();
    expect(extractScriptMeta('META: {"chain":["a sentence with spaces"],"claims":[],"lines":[]}')).toBeNull();
  });

  it('tolerates an older META without seed / lines as objects', () => {
    expect(extractScriptMeta('META: {"template":"B","chain":["x"],"claims":[],"lines":["abcd1234"]}')).toEqual({
      template: 'B', chain: ['x'], claims: [], lineIds: ['abcd1234'], seed: null,
    });
  });
});

describe('recentScriptsFile / isComposeScript', () => {
  const metas: ScriptMeta[] = [
    ScriptMetaSchema.parse({ template: 'A', chain: ['open_rush'], claims: ['d3_k2'], lineIds: ['1a2b3c4d'], seed: 7 }),
    ScriptMetaSchema.parse({ template: 'B', chain: ['pay_qr'], claims: [], lineIds: [], seed: null }),
  ];

  it('writes the list shape compose.py --recent reads (lines = bare ids), nothing when there is nothing', () => {
    expect(recentScriptsFile(undefined)).toBeNull();
    expect(recentScriptsFile([])).toBeNull();
    expect(JSON.parse(recentScriptsFile(metas)!)).toEqual([
      { template: 'A', chain: ['open_rush'], claims: ['d3_k2'], lines: ['1a2b3c4d'] },
      { template: 'B', chain: ['pay_qr'], claims: [], lines: [] },
    ]);
  });

  it('only compose.py counts as the composer', () => {
    expect(isComposeScript('atelixx-growgold-retailer-v2/scripts/compose.py')).toBe(true);
    expect(isComposeScript('compose.py')).toBe(true);
    expect(isComposeScript('atelixx-growgold-retailer-v2/scripts/check_script.py')).toBe(false);
    expect(isComposeScript('x/scripts/decompose.py')).toBe(false);
  });
});

// ---- the real retailer-v2 composer, run the way the agent runs it (cwd + TMPDIR = scratch) ----
const WORK_SPACE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../work_space');
const SKILL = 'atelixx-growgold-retailer-v2';
const composePath = path.join(WORK_SPACE, '.claude', 'skills', SKILL, 'scripts', 'compose.py');

function findPython(): string | null {
  for (const bin of [process.env.AGENT_PYTHON_BIN, 'python3', 'python'].filter(Boolean) as string[]) {
    if (spawnSync(bin, ['-I', '-c', 'import sys; sys.exit(0 if sys.version_info >= (3, 8) else 1)']).status === 0) return bin;
  }
  return null;
}
const PYTHON = findPython();
const ready = !!PYTHON && existsSync(composePath);
const scratchRoot = mkdtempSync(path.join(os.tmpdir(), 't934-'));
afterAll(() => rmSync(scratchRoot, { recursive: true, force: true }));
const logger = createLogger({ service: 'agent-service-test', level: 'silent' });
let runNo = 0;
const newSandbox = () =>
  createScriptSandbox({ runId: `t934-${(runNo += 1)}`, workSpaceDir: WORK_SPACE, config: { pythonBin: PYTHON as string, scratchRoot }, logger });

const baseArgs = ['--duration', '15', '--format', '4pack', '--date', '2026-12-23'];
async function compose(sb: ReturnType<typeof newSandbox>, extra: string[]) {
  const res = await sb.runScript({ script: `${SKILL}/scripts/compose.py`, args: [...baseArgs, ...extra] });
  if ('error' in res) throw new Error(res.error.message);
  return res;
}

describe.skipIf(!ready)('real retailer-v2 composer with recent.json in the sandbox scratch', () => {
  it('captures the last compose META by itself (not from the model) and keeps it across failed / non-compose runs', async () => {
    const sb = newSandbox();
    expect(sb.scriptMeta()).toBeNull();
    const first = await compose(sb, ['--seed', '11']);
    const meta = sb.scriptMeta();
    expect(meta).not.toBeNull();
    expect(meta!.seed).toBe(11);
    expect(meta!.chain.length).toBeGreaterThanOrEqual(6);
    expect(meta!.lineIds.length).toBeGreaterThan(0);
    expect(JSON.stringify(meta)).not.toMatch(/\s/); // ids only: no spoken sentence anywhere
    expect(first.stdout).toContain('META: ');

    // a later compose replaces it
    await compose(sb, ['--seed', '12']);
    expect(sb.scriptMeta()?.seed).toBe(12);
    // a failing compose (bad arg) keeps the previous one; so does another script
    await sb.runScript({ script: `${SKILL}/scripts/compose.py`, args: ['--duration', 'abc'] });
    expect(sb.scriptMeta()?.seed).toBe(12);
    sb.dispose();
  });

  it('--recent @recent.json (bare name, cwd = scratch) avoids what the file lists; without it the same seeds repeat', async () => {
    const donor = newSandbox();
    const recent: ScriptMeta[] = [];
    for (const seed of ['1', '2', '3']) {
      await compose(donor, ['--seed', seed]);
      recent.push(donor.scriptMeta()!);
    }
    donor.dispose();
    const usedShots = new Set(recent.flatMap((m) => m.chain));
    const usedLines = new Set(recent.flatMap((m) => m.lineIds));

    const sb = newSandbox();
    const written = sb.writeScratch({ path: RECENT_SCRATCH_FILE, content: recentScriptsFile(recent)! });
    expect('error' in written).toBe(false);
    let repeatedWithout = 0;
    for (const seed of ['4', '5', '6', '7', '8']) {
      const withRecent = await compose(sb, ['--seed', seed, '--recent', '@recent.json']);
      expect(withRecent.stderr).not.toMatch(/ignored|Traceback/);
      const m = sb.scriptMeta()!;
      expect(m.chain.filter((x) => usedShots.has(x))).toEqual([]);
      expect(m.lineIds.filter((x) => usedLines.has(x))).toEqual([]);
      await compose(sb, ['--seed', seed]);
      repeatedWithout += sb.scriptMeta()!.chain.filter((x) => usedShots.has(x)).length;
    }
    expect(repeatedWithout).toBeGreaterThan(0); // proves the file is what makes the difference
    sb.dispose();
  }, 90_000);

  it('an exhausted memory resets by itself: every shot / claim / line remembered still composes a full script', async () => {
    const pools = JSON.parse(readFileSync(path.join(WORK_SPACE, '.claude', 'skills', SKILL, 'assets', 'pools.json'), 'utf8')) as {
      shots: Record<string, { id: string }[]>;
    };
    const everyShot = Object.values(pools.shots).flat().map((s) => s.id);
    const sb = newSandbox();
    const all = ScriptMetaSchema.parse({ template: 'A', chain: everyShot.slice(0, 40), claims: ['citrat_20', 'd3_k2', 'calcium_amount', 'tryptophan_learning', 'dha_tryptophan', 'brain_four', 'protein'], lineIds: [], seed: null });
    sb.writeScratch({ path: RECENT_SCRATCH_FILE, content: recentScriptsFile([all, all, all, all, all])! });
    const res = await compose(sb, ['--seed', '21', '--recent', '@recent.json']);
    expect(res.exitCode).toBe(0);
    expect(res.stderr).not.toMatch(/Traceback/);
    expect(sb.scriptMeta()!.chain.length).toBeGreaterThanOrEqual(6);
    expect(sb.scriptMeta()!.claims.length).toBeGreaterThan(0);
    sb.dispose();
  }, 30_000);

  it('a missing recent.json only warns: the script is still composed', async () => {
    const sb = newSandbox();
    const res = await compose(sb, ['--seed', '9', '--recent', '@recent.json']);
    expect(res.exitCode).toBe(0);
    expect(res.stderr).toMatch(/--recent ignored/);
    expect(sb.scriptMeta()?.seed).toBe(9);
    sb.dispose();
  });

  it('writes nothing into the skill folder (no bytecode of compose.py, no recent.json)', () => {
    const scripts = path.join(WORK_SPACE, '.claude', 'skills', SKILL, 'scripts');
    expect(readdirSync(scripts)).not.toContain('recent.json');
    const cache = path.join(scripts, '__pycache__');
    if (existsSync(cache)) expect(readdirSync(cache).filter((f) => f.startsWith('compose.'))).toEqual([]);
  });
});
