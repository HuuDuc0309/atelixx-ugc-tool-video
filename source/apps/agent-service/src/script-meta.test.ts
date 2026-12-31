// T-934: ids-only script memory, agent side (pure helpers + the REAL retailer-v2 composer through the sandbox).
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ScriptMetaSchema, type ScriptMeta } from '@ugc/core';
import { createLogger } from '@ugc/shared/agent';
import { afterAll, describe, expect, it } from 'vitest';
import { RECENT_SCRATCH_FILE, VOICE_SCRATCH_FILE, extractScriptMeta, isComposeScript, recentScriptsFile, voiceScratchFile } from './script-meta.js';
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

describe.skipIf(!ready)('real retailer-v2 scripts follow voice.json in the sandbox scratch (T-939)', () => {
  const run = async (sb: ReturnType<typeof newSandbox>, script: string, args: string[]) => {
    const res = await sb.runScript({ script: `${SKILL}/scripts/${script}`, args });
    if ('error' in res) throw new Error(res.error.message);
    expect(res.stderr).not.toMatch(/Traceback/);
    return res;
  };

  it.each([
    [null, '15', 51, 65],
    [1.3, '15', 67, 85],
    [null, '20', 68, 87],
    [1.3, '20', 89, 113],
  ] as const)(
    'tempo %s, %ss: compose, check and vo_segments agree on the budget',
    async (tempo, duration, low, high) => {
      const sb = newSandbox();
      if (tempo !== null) sb.writeScratch({ path: VOICE_SCRATCH_FILE, content: voiceScratchFile(tempo) });
      const out = (await run(sb, 'compose.py', ['--duration', duration, '--format', '4pack', '--date', '2026-12-24', '--seed', '5'])).stdout;
      const lines = out.split(/\r?\n/);
      const start = lines.findIndex((l) => l.startsWith('## '));
      const table = lines.slice(start + 1).filter((l) => l.startsWith('- ') || l.startsWith('|'));
      sb.writeScratch({ path: 'script.md', content: `${table.join('\n')}\n` });

      const check = await run(sb, 'check_script.py', ['script.md', '--type', 'retailer', '--format', '4pack', '--duration', duration, '--date', '2026-12-24']);
      expect(check.stdout).not.toMatch(/^ERROR/m);
      const budget = /INFO VO budget: (\d+) syllables, target (\d+)–(\d+)/.exec(check.stdout)!;
      expect([Number(budget[2]), Number(budget[3])]).toEqual([low, high]);
      expect(Number(budget[1])).toBeGreaterThanOrEqual(low);
      expect(Number(budget[1])).toBeLessThanOrEqual(high);

      const vo = await run(sb, 'vo_segments.py', ['script.md']);
      expect(vo.exitCode).toBe(0);
      const seconds = Number(/~([\d.]+)s of voice/.exec(vo.stdout)![1]);
      // T-945: a script at the ceiling may run a little over; the mixer speeds it up (vo_segments MAX_OVERRUN)
      expect(seconds).toBeLessThanOrEqual(Number(duration) * 1.08);
      sb.dispose();
    },
    60_000,
  );

  it('keeps digits (dates, percent, the offer) with no ERROR, and counts them as they are read', async () => {
    const sb = newSandbox();
    sb.writeScratch({ path: VOICE_SCRATCH_FILE, content: voiceScratchFile(1.3) });
    const table = [
      '- Claim: citrat_20 + d3_k2',
      '- Nhân vật: bé mẫu giáo',
      '- Dựng: super',
      '| Giây | Shot | Cỡ cảnh | Cú máy | Hành động | Mốc tỉ lệ | VO | Nhạc |',
      '|---|---|---|---|---|---|---|---|',
      '| 0–2 | 1 | MS | chếch nhẹ trái, máy tĩnh | Lốc 4 đứng trên mặt quầy, một tay nhân viên giữ cạnh lốc | Bàn tay giữ cạnh lốc | VO: "Sữa grow gold giảm 20% tới hết 27/12 nè!" | nhạc |',
      '| 2–4 | 2 | MCU | thấp ngang mặt quầy, máy tĩnh | Lốc 4 đứng trên mặt quầy, tay nhân viên mời | Bàn tay đỡ lốc | ↳ (tiếp câu trên) | nhạc |',
      '| 4–6 | 3 | MCU | qua vai mẹ khách, máy tĩnh | Lốc 4 đứng trên mặt quầy, tay nhân viên đẩy lốc | Bàn tay đẩy lốc | VO: "Mua 2 lốc tặng 1 lốc nha chị." | nhạc |',
      '| 6–9 | 4 | MS | chếch nhẹ phải, máy tĩnh | Lốc 4 đứng trên mặt quầy, ngón trỏ chạm khiên | Ngón tay chạm lốc | VO: "Bản mới có Canxi Citrat dễ hấp thu." | nhạc |',
      '| 9–12 | 5 | MCU | qua vai mẹ khách, máy tĩnh | Lốc 4 đứng trên mặt quầy, tay mẹ khách cầm lốc | Tay mẹ cầm lốc | VO: "Bản mới thêm D3, K2 đưa Canxi đúng chỗ." | nhạc |',
      '| 12–15 | 6 | MS | thấp ngang mặt quầy, máy tĩnh | Lốc 4 đứng trên mặt quầy, tay nhân viên mời, chừa 1/5 dưới | Bàn tay đỡ lốc | VO: "Săn ngay trong giỏ hàng nha!" | nhạc |',
    ].join('\n');
    sb.writeScratch({ path: 'script.md', content: table });
    const check = await run(sb, 'check_script.py', ['script.md', '--type', 'retailer', '--format', '4pack', '--duration', '15', '--date', '2026-12-24']);
    expect(check.stdout).not.toMatch(/^ERROR/m);
    // 18 ("20%" = 4, "27/12" = 7) + 8 ("2", "1" = 1 each) + 10 + 12 + 6; well short of the floor is only a warning
    expect(check.stdout).toContain('INFO VO budget: 54 syllables, target 67–85');
    expect(check.stdout).toMatch(/WARN +VO short: 13 syllables below the target 67–85/);

    const vo = await run(sb, 'vo_segments.py', ['script.md']);
    expect(vo.exitCode).toBe(0);
    expect(vo.stdout).toContain('giảm 20% tới hết 27/12');
    expect(vo.stdout).toContain('Mua 2 lốc tặng 1 lốc');
    sb.dispose();
  }, 60_000);
});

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

  it('--recent @recent.json reduces shot reuse without banning it; still avoids lines and frames', async () => {
    const sb = newSandbox();
    let repeatedWith = 0;
    let repeatedWithout = 0;
    // Replay a fixed seed for each customer. Without memory the baseline is an exact repeat.
    for (let seed = 1; seed <= 12; seed++) {
      await compose(sb, ['--seed', String(seed)]);
      const prior = sb.scriptMeta()!;
      const written = sb.writeScratch({ path: RECENT_SCRATCH_FILE, content: recentScriptsFile([prior])! });
      expect('error' in written).toBe(false);
      const res = await compose(sb, ['--seed', String(seed), '--recent', '@recent.json']);
      expect(res.stderr).not.toMatch(/ignored|Traceback/);
      const m = sb.scriptMeta()!;
      expect(m.template).not.toBe(prior.template);
      expect(m.lineIds.filter((x) => prior.lineIds.includes(x))).toEqual([]);
      repeatedWith += m.chain.filter((x) => prior.chain.includes(x)).length;
      repeatedWithout += prior.chain.length;
    }
    expect(repeatedWith).toBeGreaterThan(0);
    expect(repeatedWith).toBeLessThan(repeatedWithout / 2);
    sb.dispose();
  }, 90_000);

  it('T-946: rules-mode 15s frames keep caps, family, payment, timing, gesture and VO invariants', async () => {
    const pools = JSON.parse(readFileSync(path.join(WORK_SPACE, '.claude', 'skills', SKILL, 'assets', 'pools.json'), 'utf8')) as {
      shots: Record<string, { id: string }[]>;
      shot_clusters: Record<string, string>;
    };
    // v2_only shots are never drawn by these frames and need no cluster
    const roles = Object.fromEntries(Object.entries(pools.shots).flatMap(([role, shots]) => (role === 'v2_only' ? [] : shots.map((s) => [s.id, role]))));
    expect(Object.keys(pools.shot_clusters).sort()).toEqual(Object.keys(roles).sort());
    const sb = newSandbox();
    const frames = new Set<string>();
    for (let seed = 0; seed < 10; seed++) {
      const note = seed % 2 === 1;
      const flags = [...(note ? ['--note-line'] : []), ...(seed % 3 ? ['--deal', 'giảm 10%'] : [])];
      const res = await compose(sb, ['--seed', String(seed), '--voice-tempo', '1.3', '--rule-v1', ...flags]);
      expect(res.exitCode).toBe(0);
      const m = sb.scriptMeta()!;
      const kinds = m.chain.map((id) => roles[id]!);
      const count = (kind: string) => kinds.filter((k) => k === kind).length;
      const heroes = ['point_pack', 'packshot'];
      expect(m.template).toMatch(/^R\.[ok](?:-[scpPytdm]){5,7}$/);
      frames.add(m.template);
      expect(res.stdout).toContain(`- Kiểu cảnh: ${kinds.join(' → ')}`);
      expect(kinds.length).toBeGreaterThanOrEqual(6);
      expect(kinds.length).toBeLessThanOrEqual(note ? 8 : 7);
      expect(['open', 'kid_open']).toContain(kinds[0]);
      expect(count('open') + count('kid_open')).toBe(1);
      for (const kind of new Set(kinds)) expect(count(kind)).toBeLessThanOrEqual(kind === 'claim_point' ? 2 : 1);
      expect(count('claim_point')).toBeGreaterThanOrEqual(1);
      expect(kinds.some((k, i) => k === 'claim_point' && kinds[i + 1] === k)).toBe(false);
      expect(count('point_pack') + count('packshot')).toBeGreaterThanOrEqual(1);
      expect(count('point_pack') + count('packshot') + count('sell')).toBeLessThanOrEqual(3 - count('pay'));
      if (count('cta') || count('pay')) expect(kinds.slice(-2)).toEqual(['pay', 'cta']);
      else expect(heroes).toContain(kinds.at(-1));
      if (count('drink')) expect(count('kid_open') + count('kid_moment')).toBe(0);
      const gestures = m.chain.map((id) => pools.shot_clusters[id]).filter((g) => g !== 'bag');
      expect(new Set(gestures).size).toBe(gestures.length);
      expect(new Set(m.claims).size).toBe(2);
      const cuts = [...res.stdout.matchAll(/^\| (\d+)–(\d+) \| \d+ \| (\w+) \|/gm)];
      expect(cuts).toHaveLength(kinds.length);
      let end = 0;
      let prevClose = false;
      cuts.forEach((cut, i) => {
        expect(Number(cut[1])).toBe(end);
        const seconds = Number(cut[2]) - end;
        expect(seconds).toBeGreaterThan(0);
        expect(seconds).toBeLessThanOrEqual(i === kinds.length - 1 ? 4 : 3);
        end += seconds;
        const close = cut[3] === 'MCU' && [...heroes, 'sell', 'claim_point'].includes(kinds[i]!);
        expect(prevClose && close).toBe(false);
        prevClose = close;
      });
      expect(end).toBe(15);
      const vo = Number(/VO ≈ (\d+)/.exec(res.stdout)?.[1]);
      expect(vo).toBeGreaterThanOrEqual(67);
      expect(vo).toBeLessThanOrEqual(85);
    }
    expect(frames.size).toBeGreaterThan(4);
    sb.dispose();
  }, 90_000);

  it('T-952: --rule-v2 is a free mix that keeps the opener, counts, pairs and seconds, and the check accepts it', async () => {
    const pools = JSON.parse(readFileSync(path.join(WORK_SPACE, '.claude', 'skills', SKILL, 'assets', 'pools.json'), 'utf8')) as {
      rule_v2: { minShots: number; maxShots: number; minClaimShots: number; maxClaimShots: number; shots: Record<string, string>; exclude: Record<string, string[]> };
    };
    const cfg = pools.rule_v2;
    const tagged = (id: string, tag: string) => (cfg.shots[id] ?? '').split(/\s*[,/]\s*/).includes(tag);
    const sb = newSandbox();
    const run = async (seed: number, extra: string[] = []) => {
      const res = await compose(sb, ['--seed', String(seed), '--voice-tempo', '1.3', '--rule-v2', '--case', '--aisle', ...extra]);
      expect(res.exitCode).toBe(0);
      const rows = res.stdout.split(/\r?\n/).filter((l) => l.startsWith('- ') || l.startsWith('|'));
      sb.writeScratch({ path: 'script.md', content: `${rows.join('\n').replace(/\[GHI CHÚ[^\]]*\]/g, 'Quà tặng kèm cho bé yêu nhà mình nha')}\n` });
      const check = await sb.runScript({ script: `${SKILL}/scripts/check_script.py`, args: ['script.md', '--type', 'retailer', '--format', '4pack', '--duration', '15', '--date', '2026-12-23', '--voice-tempo', '1.3', ...extra] });
      expect('error' in check ? '' : check.stdout).not.toMatch(/^ERROR/m);
      const m = sb.scriptMeta()!;
      expect(m.template).toMatch(/^R2\./);
      expect(m.claims.length).toBe(2);
      expect(new Set(m.chain).size).toBe(m.chain.length);
      expect(m.chain.map((id, i) => tagged(id, 'open') === (i === 0))).not.toContain(false);
      for (const id of m.chain) for (const other of cfg.exclude[id] ?? []) expect(m.chain).not.toContain(other);
      const child = m.chain.indexOf('new_aisle_child_points');
      expect(m.chain.indexOf('new_aisle_mom_carton')).toBe(child < 0 ? -1 : child + 1);
      const secs = [...res.stdout.matchAll(/^\| (\d+)–(\d+) \|/gm)].map((c) => Number(c[2]) - Number(c[1]));
      expect(secs.reduce((x, y) => x + y, 0)).toBe(15);
      secs.forEach((s, i) => {
        expect(s).toBeGreaterThanOrEqual(i === 0 || tagged(m.chain[i]!, 'claim_point') || m.chain[i]!.startsWith('cta_') ? 2 : 1);
        expect(s).toBeLessThanOrEqual(i === secs.length - 1 ? 4 : 3);
      });
      return { shots: m.chain.length, claims: m.chain.filter((id) => tagged(id, 'claim_point')).length };
    };
    for (const seed of [1, 2, 3, 4]) {
      const { shots, claims } = await run(seed, seed === 2 ? ['--note-line'] : []);
      expect(shots).toBeGreaterThanOrEqual(cfg.minShots);
      expect(shots).toBeLessThanOrEqual(cfg.maxShots);
      expect(claims).toBeGreaterThanOrEqual(cfg.minClaimShots);
      expect(claims).toBeLessThanOrEqual(cfg.maxClaimShots);
    }
    // the template's shot_config.json wins over pools.json; one that cannot fit 15s is a clear error
    sb.writeScratch({ path: 'shot_config.json', content: JSON.stringify({ minShots: 6, maxShots: 6, minClaimShots: 3, maxClaimShots: 3 }) });
    expect(await run(5)).toEqual({ shots: 6, claims: 3 });
    sb.writeScratch({ path: 'shot_config.json', content: JSON.stringify({ minShots: 14, maxShots: 15, minClaimShots: 1, maxClaimShots: 2 }) });
    const bad = await sb.runScript({ script: `${SKILL}/scripts/compose.py`, args: [...baseArgs, '--rule-v2'] });
    expect('error' in bad ? '' : bad.stderr).toMatch(/rule_v2: cannot build 15s with 14-15 shots/);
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
