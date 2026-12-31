// T-934: per-customer short-term script memory in the runs service (context read + hand-off write).
import { createWorkspace } from '../workspace/index.js';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ScriptMetaSchema, type Generation, type Project, type Run, type ScriptUsage } from '@ugc/core';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createRunsService, type RunsServiceDeps } from './runs.js';

let root: string;
beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'ugc-api-memory-'));
  await mkdir(join(root, 'templates', 'tpl'), { recursive: true });
  await mkdir(join(root, 'config'), { recursive: true });
  await writeFile(
    join(root, 'templates', 'tpl', 'template.json'),
    JSON.stringify({
      slug: 'tpl',
      name: 'T',
      description: 'd',
      enabled: true,
      order: 1,
      inputSchema: { textFields: [], imageSlots: [] },
      video: { provider: 'gemini', model: 'gemini-omni-1.1-flash', params: { durationSec: 8 } },
    }),
  );
  await writeFile(join(root, 'templates', 'tpl', 'instructions.md'), 'x');
  await writeFile(join(root, 'config', 'agent.json'), JSON.stringify({ defaultModel: 'm', maxTurns: 20, extraSystemPrompt: '' }));
});
afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

const meta = ScriptMetaSchema.parse({ template: 'A', chain: ['open_rush', 'sell_show'], claims: ['d3_k2'], lineIds: ['1a2b3c4d'], seed: 9 });
const DAY = 86_400_000;
const G1 = '0f8fad5b-d9cb-469f-a165-70867728950e';

type Fx = ReturnType<typeof setup>;

function setup(opts: { memory?: { size?: number; ttlDays?: number }; project?: Partial<Project>; generation?: Partial<Generation> | null } = {}) {
  const project = {
    _id: 'p1',
    templateSlug: 'tpl',
    userId: 'u1',
    debug: false,
    stub: false,
    status: 'running',
    inputValues: {},
    note: '',
    templateVersion: null,
    referenceImages: [],
    activeRunId: 'r1',
    ...opts.project,
  } as unknown as Project;
  const run = { _id: 'r1', projectId: 'p1', status: 'running' } as unknown as Run;
  const generation =
    opts.generation === null ? null : ({ _id: G1, runId: 'r1', projectId: 'p1', stub: false, ...opts.generation } as unknown as Generation);
  const usages: ScriptUsage[] = [];
  const recentCalls: unknown[] = [];
  const warn = vi.fn();
  const failing = { read: false, write: false };
  const repos = {
    projects: { get: async (id: string) => (id === 'p1' ? project : null), getOrThrow: async () => project },
    runs: {
      get: async (id: string) => (id === 'r1' ? run : null),
      markAgentFinished: async (id: string) => (id === 'r1' ? run : null),
    },
    messages: {},
    debugEvents: {},
    generations: { getByRunId: async (id: string) => (id === 'r1' ? generation : null) },
    scriptUsages: {
      async record(input: { userId: string; templateSlug: string; runId: string; generationId?: string | null; meta: typeof meta }) {
        if (failing.write) throw new Error('mongo down');
        if (usages.some((u) => u.runId === input.runId)) return { created: false };
        usages.push({ _id: `u${usages.length}`, generationId: null, ...input, createdAt: new Date() } as ScriptUsage);
        return { created: true };
      },
      async recent(userId: string, templateSlug: string, o: { limit: number; since: Date }) {
        recentCalls.push({ userId, templateSlug, ...o });
        if (failing.read) throw new Error('mongo down');
        return usages
          .filter((u) => u.userId === userId && u.templateSlug === templateSlug && u.createdAt >= o.since)
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
          .slice(0, o.limit);
      },
    },
  };
  const deps: RunsServiceDeps = {
    repos: repos as never,
    workspace: createWorkspace(root),
    emit: vi.fn(async (i) => i as never),
    publish: vi.fn(async () => 1),
    logger: { warn },
    ...(opts.memory ? { scriptMemory: opts.memory } : {}),
  };
  return { svc: createRunsService(deps), usages, recentCalls, warn, failing, project };
}

const seedUsage = (t: Fx, over: Partial<ScriptUsage> = {}) =>
  t.usages.push({ _id: `s${t.usages.length}`, userId: 'u1', templateSlug: 'tpl', runId: `old${t.usages.length}`, generationId: null, meta, createdAt: new Date(), ...over });

describe('getProjectContext.voiceTempo (T-939)', () => {
  const write = (slug: string, voice?: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
    mkdir(join(root, 'templates', slug), { recursive: true }).then(() =>
      Promise.all([
        writeFile(join(root, 'templates', slug, 'instructions.md'), 'x'),
        writeFile(
          join(root, 'templates', slug, 'template.json'),
          JSON.stringify({
            slug,
            name: 'T',
            description: 'd',
            enabled: true,
            order: 1,
            inputSchema: { textFields: [], imageSlots: [] },
            video: { provider: 'gemini', model: 'gemini-omni-1.1-flash', params: { durationSec: 8 } },
            ...(voice ? { voice } : {}),
            ...extra,
          }),
        ),
      ]),
    );

  it('passes template.shotConfig through, and omits it when unset (T-951)', async () => {
    const shotConfig = { minShots: 6, maxShots: 9, minClaimShots: 1, maxClaimShots: 3 };
    await write('shots', undefined, { shotConfig });
    const of = async (templateSlug: string) => (await setup({ project: { templateSlug } }).svc.getProjectContext('p1')).shotConfig;
    expect(await of('shots')).toEqual(shotConfig);
    expect(await of('tpl')).toBeUndefined();
  });

  it('is the template tempo, 1.3 when the template sets none, and absent without voice', async () => {
    const voice = { provider: 'elevenlabs', voiceId: 'voice_x' };
    await write('vo-default', voice);
    await write('vo-fast', { ...voice, tempo: 1.45 });
    const of = async (templateSlug: string) => (await setup({ project: { templateSlug } }).svc.getProjectContext('p1')).voiceTempo;
    expect(await of('vo-default')).toBe(1.3);
    expect(await of('vo-fast')).toBe(1.45);
    expect(await of('tpl')).toBeUndefined();
  });
});

describe('getProjectContext.recentScripts', () => {
  it('is empty when memory is not configured (default off) or SCRIPT_MEMORY_SIZE=0', async () => {
    for (const memory of [undefined, { size: 0, ttlDays: 7 }]) {
      const t = setup(memory ? { memory } : {});
      seedUsage(t);
      expect((await t.svc.getProjectContext('p1')).recentScripts).toEqual([]);
      expect(t.recentCalls).toHaveLength(0);
    }
  });

  it('returns the owner\'s latest videos of this template, newest first, cut to size', async () => {
    const t = setup({ memory: { size: 2, ttlDays: 7 } });
    seedUsage(t, { createdAt: new Date(Date.now() - 3000), meta: { ...meta, seed: 1 } });
    seedUsage(t, { createdAt: new Date(Date.now() - 1000), meta: { ...meta, seed: 3 } });
    seedUsage(t, { createdAt: new Date(Date.now() - 2000), meta: { ...meta, seed: 2 } });
    seedUsage(t, { userId: 'someone-else', meta: { ...meta, seed: 99 } });
    seedUsage(t, { templateSlug: 'other-template', meta: { ...meta, seed: 98 } });
    const ctx = await t.svc.getProjectContext('p1');
    expect(ctx.recentScripts.map((m) => m.seed)).toEqual([3, 2]);
    expect(t.recentCalls[0]).toMatchObject({ userId: 'u1', templateSlug: 'tpl', limit: 2 });
  });

  it('TTL: a video older than the window is not returned', async () => {
    const t = setup({ memory: { size: 5, ttlDays: 7 } });
    seedUsage(t, { createdAt: new Date(Date.now() - 8 * DAY), meta: { ...meta, seed: 1 } });
    seedUsage(t, { createdAt: new Date(Date.now() - 6 * DAY), meta: { ...meta, seed: 2 } });
    expect((await t.svc.getProjectContext('p1')).recentScripts.map((m) => m.seed)).toEqual([2]);
    const short = setup({ memory: { size: 5, ttlDays: 1 } });
    seedUsage(short, { createdAt: new Date(Date.now() - 2 * DAY) });
    expect((await short.svc.getProjectContext('p1')).recentScripts).toEqual([]);
  });

  it('is empty (and not even queried) for a legacy project without owner, a debug project and a stub project', async () => {
    for (const project of [{ userId: null }, { userId: undefined }, { debug: true }, { stub: true }] as Partial<Project>[]) {
      const t = setup({ memory: { size: 5, ttlDays: 7 }, project });
      seedUsage(t);
      expect((await t.svc.getProjectContext('p1')).recentScripts).toEqual([]);
      expect(t.recentCalls).toHaveLength(0);
    }
  });

  it('a memory read failure never breaks the context', async () => {
    const t = setup({ memory: { size: 5, ttlDays: 7 } });
    t.failing.read = true;
    expect((await t.svc.getProjectContext('p1')).recentScripts).toEqual([]);
    expect(t.warn).toHaveBeenCalledOnce();
  });
});

describe('handoffRun with scriptMeta', () => {
  const memory = { size: 5, ttlDays: 7 };

  it('remembers the video for the project owner (userId + templateSlug come from the project, not the request)', async () => {
    const t = setup({ memory });
    await t.svc.handoffRun('r1', { generationId: G1, scriptMeta: meta, userId: 'attacker' });
    expect(t.usages).toHaveLength(1);
    expect(t.usages[0]).toMatchObject({ userId: 'u1', templateSlug: 'tpl', runId: 'r1', generationId: G1, meta });
  });

  it('is idempotent per run (agent retry / repeat hand-off)', async () => {
    const t = setup({ memory });
    await t.svc.handoffRun('r1', { generationId: G1, scriptMeta: meta });
    await t.svc.handoffRun('r1', { generationId: G1, scriptMeta: meta });
    expect(t.usages).toHaveLength(1);
  });

  it('then the next context of the same customer carries it (full loop)', async () => {
    const t = setup({ memory });
    await t.svc.handoffRun('r1', { generationId: G1, scriptMeta: meta });
    expect((await t.svc.getProjectContext('p1')).recentScripts).toEqual([meta]);
  });

  it('writes nothing when memory is off, the project is legacy / debug / stub, or the generation is a stub / missing', async () => {
    const cases: Parameters<typeof setup>[0][] = [
      {},
      { memory: { size: 0, ttlDays: 7 } },
      { memory, project: { userId: null } },
      { memory, project: { debug: true } },
      { memory, project: { stub: true } },
      { memory, generation: { stub: true } },
      { memory, generation: null },
      { memory, generation: { projectId: 'another-project' } },
    ];
    for (const c of cases) {
      const t = setup(c);
      await t.svc.handoffRun('r1', { generationId: G1, scriptMeta: meta });
      expect(t.usages, JSON.stringify(c)).toHaveLength(0);
    }
  });

  it('ignores a generationId that is not the run\'s own generation', async () => {
    const t = setup({ memory });
    await t.svc.handoffRun('r1', { generationId: '5b0c1d0e-1111-4222-8333-444455556666', scriptMeta: meta });
    expect(t.usages).toHaveLength(0);
  });

  it('an invalid or text-carrying scriptMeta is dropped; the hand-off itself still succeeds', async () => {
    const t = setup({ memory });
    await expect(
      t.svc.handoffRun('r1', { generationId: G1, scriptMeta: { chain: ['Chị ơi lấy giúp em một lốc nhé'] } }),
    ).resolves.toBeUndefined();
    await expect(t.svc.handoffRun('r1', { scriptMeta: 'garbage' })).resolves.toBeUndefined();
    expect(t.usages).toHaveLength(0);
  });

  it('a memory write failure never fails the hand-off', async () => {
    const t = setup({ memory });
    t.failing.write = true;
    await expect(t.svc.handoffRun('r1', { generationId: G1, scriptMeta: meta })).resolves.toBeUndefined();
    expect(t.warn).toHaveBeenCalledOnce();
  });

  it('an unknown run is still NOT_FOUND (and nothing is remembered)', async () => {
    const t = setup({ memory });
    await expect(t.svc.handoffRun('nope', { scriptMeta: meta })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(t.usages).toHaveLength(0);
  });
});
