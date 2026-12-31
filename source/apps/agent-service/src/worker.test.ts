import type {
  FinishRunReq,
  HandoffRunReq,
  InternalEventReq,
  ProjectContextDto,
  ScriptMeta,
} from '@ugc/core';
import { AppError } from '@ugc/core';
import { createLogger } from '@ugc/shared/agent';
import { describe, expect, it, vi } from 'vitest';
import type { SdkRuntimeConfig } from './config.js';
import type { InternalClient } from './internal-client.js';
import type { ScriptSandbox } from './script-sandbox.js';
import { processAgentRun, type JobContext } from './worker.js';

const logger = createLogger({ service: 'agent-service-test', level: 'silent' });

const runId = '11111111-1111-4111-8111-111111111111';
const projectId = '22222222-2222-4222-8222-222222222222';
const job = { runId, projectId, trigger: 'create' as const };

const ctx: ProjectContextDto = {
  project: { id: projectId, status: 'running', inputValues: {}, note: '', templateVersion: null, debug: false, stub: false },
  run: { id: runId, status: 'running' },
  template: {
    slug: 't',
    name: 'T',
    description: '',
    enabled: true,
    order: 0,
    inputSchema: { textFields: [], imageSlots: [{ key: 'product', label: 'Ảnh', min: 0, max: 1 }] },
    fixedReferences: [],
    video: { provider: 'gemini', model: 'm', params: { durationSec: 8, aspectRatio: '9:16' } },
    agent: { model: null },
    instructionsFile: 'instructions.md',
    skills: ['video-prompt-writing'],
    rules: [],
  },
  instructions: '',
  rules: [],
  referenceImages: [],
  fixedReferences: [],
  videoLimits: null,
  recentScripts: [],
  agentModel: 'chang-chanh',
  agentConfig: { defaultModel: 'chang-chanh', maxTurns: 20, extraSystemPrompt: '' },
};

const config: SdkRuntimeConfig = {
  routerBaseUrl: 'http://router:20128',
  routerApiKey: 'secret',
  workSpaceDir: '/workspace',
  claudeConfigDir: '/claude-config',
  queryTimeoutMs: 60_000,
  maxAttempts: 3,
};

type Calls = {
  start: string[];
  finish: FinishRunReq[];
  handoff: { runId: string; body: HandoffRunReq | undefined }[];
  events: InternalEventReq[];
  mediaJob: string[];
};

/** Fake InternalClient that records the lifecycle calls. */
function fakeClient(options: {
  startError?: AppError;
  finishError?: Error;
  handoffError?: Error;
  context?: ProjectContextDto;
} = {}): { client: InternalClient; calls: Calls } {
  const calls: Calls = { start: [], finish: [], handoff: [], events: [], mediaJob: [] };
  const client: InternalClient = {
    getContext: async () => options.context ?? ctx,
    startRun: async (id, model) => {
      calls.start.push(model);
      if (options.startError) throw options.startError;
    },
    finishRun: async (_id, body) => {
      calls.finish.push(body);
      if (options.finishError) throw options.finishError;
    },
    handoffRun: async (id, body) => {
      calls.handoff.push({ runId: id, body });
      if (options.handoffError) throw options.handoffError;
    },
    emitEvent: async (event) => {
      calls.events.push(event);
    },
    createMediaJob: async () => ({ jobId: 'gen1', estimatedCost: 0 }),
    // T-920: the agent never waits for the video any more.
    getMediaJob: async (id) => {
      calls.mediaJob.push(id);
      throw new Error('agent-service must not poll media jobs');
    },
    generateVoice: async () => ({ audioId: 'a1', accepted: true as const }),
  };
  return { client, calls };
}

/** What the `generate_video` tool leaves on the job context once the api accepted the job. */
const accept = (jobCtx: JobContext, jobId = 'gen1'): void => {
  jobCtx.generation = { mediaJobId: jobId, status: 'queued' };
};

describe('processAgentRun', () => {
  it('emits agent start then prompt/running, and HANDS OFF (no finish, no polling) once the job is accepted', async () => {
    const { client, calls } = fakeClient();
    let seenJobCtx: JobContext | undefined;
    const runAgent = vi.fn(async () => {
      // simulate the generate_video tool recording the accepted media job on jobCtx
      accept(seenJobCtx!);
      return { assistantMessage: '', agentModel: 'chang-chanh', stoppedAfterTool: true };
    });

    await processAgentRun(job, {
      client,
      config,
      logger,
      runAgent,
      createMcp: (jobCtx) => {
        seenJobCtx = jobCtx;
        return { mcpServers: {}, allowedTools: [] };
      },
    });

    expect(calls.start).toEqual(['chang-chanh']);
    expect(calls.events).toEqual([
      { projectId, runId, type: 'status', payload: { step: 'prompt', state: 'running', message: expect.any(String) } },
    ]);
    expect(calls.mediaJob).toEqual([]);
    expect(calls.finish).toEqual([]); // the media worker closes the run
    expect(calls.handoff).toEqual([{ runId, body: { generationId: 'gen1' } }]);
  });

  it('finishes failed when no media job was accepted (agent ended without calling the tool)', async () => {
    const { client, calls } = fakeClient();
    await processAgentRun(job, {
      client,
      config,
      logger,
      runAgent: async () => ({ assistantMessage: 'Chưa tạo được video.', agentModel: 'chang-chanh' }),
    });
    expect(calls.handoff).toEqual([]);
    expect(calls.finish).toHaveLength(1);
    expect(calls.finish[0]?.status).toBe('failed');
    expect(calls.finish[0]?.error?.code).toBe('INTERNAL');
    expect(calls.finish[0]?.assistantMessage).toBe('Chưa tạo được video.');
  });

  it('finishes failed with the api error when generate_video was refused (402/429/provider) and no job exists', async () => {
    const { client, calls } = fakeClient();
    await processAgentRun(job, {
      client,
      config,
      logger,
      runAgent: async () => ({ assistantMessage: 'Hết credit.', agentModel: 'chang-chanh' }),
      createMcp: (jobCtx) => {
        jobCtx.generation = { mediaJobId: null, status: null, error: { code: 'INSUFFICIENT_CREDIT', message: 'Hết credit' } };
        return { mcpServers: {}, allowedTools: [] };
      },
    });
    expect(calls.handoff).toEqual([]);
    expect(calls.finish).toEqual([
      { status: 'failed', error: { code: 'INSUFFICIENT_CREDIT', message: 'Hết credit' }, assistantMessage: 'Hết credit.' },
    ]);
  });

  it('still hands off when the session blows up AFTER the job was accepted (the worker decides the outcome)', async () => {
    const { client, calls } = fakeClient();
    await processAgentRun(job, {
      client,
      config,
      logger,
      createMcp: (jobCtx) => {
        accept(jobCtx);
        return { mcpServers: {}, allowedTools: [] };
      },
      runAgent: async () => {
        throw new Error('cli crashed after the tool returned');
      },
    });
    expect(calls.finish).toEqual([]);
    expect(calls.handoff).toEqual([{ runId, body: { generationId: 'gen1' } }]);
  });

  it('a failing handoff call is logged, not thrown (the media worker closes the run anyway)', async () => {
    const { client, calls } = fakeClient({ handoffError: new Error('api down') });
    await expect(
      processAgentRun(job, {
        client,
        config,
        logger,
        createMcp: (jobCtx) => {
          accept(jobCtx);
          return { mcpServers: {}, allowedTools: [] };
        },
        runAgent: async () => ({ assistantMessage: '', agentModel: 'chang-chanh', stoppedAfterTool: true }),
      }),
    ).resolves.toBeUndefined();
    expect(calls.handoff).toHaveLength(1);
    expect(calls.finish).toEqual([]);
  });

  it('frees the agent.run worker right after the handoff: the next run does not wait for the first video (T-920)', async () => {
    // BullMQ with concurrency 1 starts job 2 only when processAgentRun(job 1) resolves.
    const { client, calls } = fakeClient();
    let videoDone!: () => void;
    const videoRendering = new Promise<void>((resolve) => {
      videoDone = resolve;
    });
    const deps = (jobId: string) => ({
      client,
      config,
      logger,
      createMcp: (jobCtx: JobContext) => {
        accept(jobCtx, jobId);
        return { mcpServers: {}, allowedTools: [] };
      },
      runAgent: async () => ({ assistantMessage: '', agentModel: 'chang-chanh', stoppedAfterTool: true }),
    });
    const secondJob = { ...job, runId: '33333333-3333-4333-8333-333333333333' };

    await processAgentRun(job, deps('gen-1')); // would hang here if it still polled until `videoDone`
    await processAgentRun(secondJob, deps('gen-2'));

    // both runs are handed off while the "video" is still rendering
    expect(calls.handoff.map((h) => h.body?.generationId)).toEqual(['gen-1', 'gen-2']);
    expect(calls.start).toHaveLength(2);
    videoDone();
    await videoRendering;
  });

  it('ALWAYS finishes in finally, even when runAgent throws', async () => {
    const { client, calls } = fakeClient();
    await processAgentRun(job, {
      client,
      config,
      logger,
      runAgent: async () => {
        throw new Error('sdk exploded');
      },
    });
    expect(calls.finish).toHaveLength(1);
    expect(calls.finish[0]?.status).toBe('failed');
    expect(calls.finish[0]?.error?.code).toBe('INTERNAL');
  });

  it('maps an AbortError to TIMEOUT', async () => {
    const { client, calls } = fakeClient();
    await processAgentRun(job, {
      client,
      config,
      logger,
      runAgent: async () => {
        throw Object.assign(new Error('aborted'), { name: 'AbortError' });
      },
    });
    expect(calls.finish[0]?.error?.code).toBe('TIMEOUT');
  });

  it('skips a run that is not active (409) without finishing it', async () => {
    const { client, calls } = fakeClient({ startError: new AppError('RUN_NOT_ACTIVE') });
    await processAgentRun(job, {
      client,
      config,
      logger,
      runAgent: async () => ({ assistantMessage: '', agentModel: 'chang-chanh' }),
    });
    expect(calls.finish).toHaveLength(0);
  });

  it('emits the admin debug timeline for a debug run (prompt/step/error), nothing for a normal run', async () => {
    const { client, calls } = fakeClient();
    const debugClient: InternalClient = {
      ...client,
      getContext: async () => ({
        ...ctx,
        project: { ...ctx.project, debug: true, stub: true },
      }),
    };
    const debugEvents: InternalEventReq[] = [];
    const spy = vi.fn(async (e: InternalEventReq) => {
      if (e.type === 'debug') debugEvents.push(e);
      else calls.events.push(e);
    });
    debugClient.emitEvent = spy;

    await processAgentRun(job, {
      client: debugClient,
      config,
      logger,
      runAgent: async ({ debug }) => {
        expect(debug).toBeDefined();
        debug!.prompt('system prompt', 'system');
        debug!.prompt('user prompt');
        debug!.thinking('hmm');
        debug!.toolCall('Read', { file_path: 'x' }, 'toolu_1');
        debug!.toolResult('Read', 'body', { toolUseId: 'toolu_1' });
        debug!.assistant('Video của bạn đã sẵn sàng.');
        debug!.usage({
          subtype: 'success',
          isError: false,
          numTurns: 1,
          durationMs: 10,
          durationApiMs: 5,
          totalCostUsd: 0,
          stopReason: null,
          tokens: { input: 1, output: 1, cacheRead: 0, cacheCreation: 0 },
          modelUsage: {},
        });
        return { assistantMessage: 'Video của bạn đã sẵn sàng.', agentModel: 'chang-chanh' };
      },
      createMcp: () => ({ mcpServers: {}, allowedTools: [] }),
    });

    const kinds = debugEvents.map((e) => (e.payload as { kind: string }).kind);
    // T-913: the real observer maps every call, in order, with the pairing id.
    expect(kinds.slice(1, 8)).toEqual([
      'prompt',
      'prompt',
      'thinking',
      'tool_call',
      'tool_result',
      'assistant',
      'usage',
    ]);
    expect(kinds).toContain('step');
    const pair = debugEvents
      .map((e) => e.payload as { kind: string; toolUseId: string | null })
      .filter((p) => p.kind === 'tool_call' || p.kind === 'tool_result');
    expect(pair.map((p) => p.toolUseId)).toEqual(['toolu_1', 'toolu_1']);
    // No job was accepted → the agent closes the run itself, so it writes the final step.
    expect(debugEvents.at(-1)).toMatchObject({
      type: 'debug',
      payload: { kind: 'step', name: 'run_finished' },
    });
  });

  it('a debug run that handed off writes agent_finished, NOT run_finished (the media worker writes that, T-920)', async () => {
    const { client, calls } = fakeClient();
    const debugClient: InternalClient = {
      ...client,
      getContext: async () => ({ ...ctx, project: { ...ctx.project, debug: true, stub: true } }),
    };
    const debugEvents: InternalEventReq[] = [];
    debugClient.emitEvent = async (e) => {
      if (e.type === 'debug') debugEvents.push(e);
    };

    await processAgentRun(job, {
      client: debugClient,
      config,
      logger,
      createMcp: (jobCtx) => {
        accept(jobCtx);
        return { mcpServers: {}, allowedTools: [] };
      },
      runAgent: async () => ({ assistantMessage: '', agentModel: 'chang-chanh', stoppedAfterTool: true }),
    });

    const steps = debugEvents.map((e) => (e.payload as { name: string | null }).name);
    expect(steps).toContain('agent_finished');
    expect(steps).not.toContain('run_finished');
    const finished = debugEvents.find((e) => (e.payload as { name: string | null }).name === 'agent_finished')!;
    expect(JSON.parse((finished.payload as { output: string }).output)).toMatchObject({
      status: 'handoff',
      generationId: 'gen1',
      stoppedAfterTool: true,
    });
    expect(calls.handoff).toHaveLength(1);
  });

  it('propagates a finishRun failure (so the job is visible, not silently lost)', async () => {
    const { client } = fakeClient({ finishError: new Error('api down') });
    await expect(
      processAgentRun(job, {
        client,
        config,
        logger,
        runAgent: async () => ({ assistantMessage: '', agentModel: 'chang-chanh' }),
      }),
    ).rejects.toThrow(/api down/);
  });
});

describe('per-run script sandbox (T-918)', () => {
  const fakeSandbox = (): ScriptSandbox & { disposed: number } => {
    const sb = {
      scratchDir: '/tmp/agent-scratch/run-x',
      skillsRoot: '/workspace/.claude/skills',
      disposed: 0,
      runScript: async () => ({ error: { code: 'INTERNAL' as const, message: 'unused' } }),
      writeScratch: () => ({ error: { code: 'INTERNAL' as const, message: 'unused' } }),
      scriptMeta: () => null,
      dispose() {
        sb.disposed += 1;
      },
    };
    return sb;
  };

  it('creates the sandbox per run, hands it to the MCP factory and the SDK guard, and disposes it after', async () => {
    const { client, calls } = fakeClient();
    const sandbox = fakeSandbox();
    const created: string[] = [];
    let mcpSandbox: ScriptSandbox | undefined;
    let guard: unknown;
    await processAgentRun(job, {
      client,
      config,
      logger,
      createSandbox: (id) => {
        created.push(id);
        return sandbox;
      },
      createMcp: (_jobCtx, _debug, sb) => {
        mcpSandbox = sb;
        return { mcpServers: {}, allowedTools: [] };
      },
      runAgent: async (params) => {
        guard = params.guard;
        expect(sandbox.disposed).toBe(0); // still alive while the agent runs
        return { assistantMessage: 'ok', agentModel: 'chang-chanh' };
      },
    });
    expect(created).toEqual([runId]);
    expect(mcpSandbox).toBe(sandbox);
    expect(guard).toEqual({ scratchDir: sandbox.scratchDir });
    expect(sandbox.disposed).toBe(1);
    expect(calls.finish).toHaveLength(1);
  });

  it('disposes the sandbox when runAgent throws', async () => {
    const { client } = fakeClient();
    const sandbox = fakeSandbox();
    await processAgentRun(job, {
      client,
      config,
      logger,
      createSandbox: () => sandbox,
      runAgent: async () => {
        throw new Error('sdk exploded');
      },
    });
    expect(sandbox.disposed).toBe(1);
  });

  it('still runs (without script tools) when the sandbox cannot be created', async () => {
    const { client, calls } = fakeClient();
    let guard: unknown = 'unset';
    let mcpSandbox: ScriptSandbox | undefined = fakeSandbox();
    await processAgentRun(job, {
      client,
      config,
      logger,
      createSandbox: () => {
        throw new Error('tmp is read-only');
      },
      createMcp: (_j, _d, sb) => {
        mcpSandbox = sb;
        return { mcpServers: {}, allowedTools: [] };
      },
      runAgent: async (params) => {
        guard = params.guard;
        return { assistantMessage: 'ok', agentModel: 'chang-chanh' };
      },
    });
    expect(guard).toBeUndefined();
    expect(mcpSandbox).toBeUndefined();
    expect(calls.finish).toHaveLength(1);
  });

  it('disposes the sandbox even when finishRun fails', async () => {
    const { client } = fakeClient({ finishError: new Error('api down') });
    const sandbox = fakeSandbox();
    await expect(
      processAgentRun(job, {
        client,
        config,
        logger,
        createSandbox: () => sandbox,
        runAgent: async () => ({ assistantMessage: '', agentModel: 'chang-chanh' }),
      }),
    ).rejects.toThrow(/api down/);
    expect(sandbox.disposed).toBe(1);
  });
});

describe('voice-over template (T-927)', () => {
  const voiceCtx: ProjectContextDto = {
    ...ctx,
    template: { ...ctx.template, voice: { provider: 'elevenlabs', voiceId: 'v1' } },
  };

  it('wires generate_voice and the voice rules for a template with voice', async () => {
    const { client, calls } = fakeClient();
    (client as { getContext: InternalClient['getContext'] }).getContext = async () => voiceCtx;
    let seenMcp: import('./sdk.js').AgentMcp | undefined;
    let seenPrompt = '';
    await processAgentRun(job, {
      client,
      config,
      logger,
      createSandbox: () => undefined,
      runAgent: async (params) => {
        seenMcp = params.mcp;
        seenPrompt = params.systemPrompt;
        return { assistantMessage: '', agentModel: 'chang-chanh' };
      },
      buildSystemPrompt: (c) => `voice=${c.template.voice ? 'yes' : 'no'}`,
    });
    // The real createAppMcp ran with `voice: true` (template has voice) → generate_voice is allowed.
    expect(seenMcp?.allowedTools).toContain('mcp__app__generate_voice');
    expect(seenMcp?.stopAfter?.tool).toEqual(['mcp__app__generate_video', 'mcp__app__generate_voice']);
    expect(seenPrompt).toBe('voice=yes');
    expect(calls.start).toEqual(['chang-chanh']);
  });

  it('a template without voice keeps the single-tool wiring', async () => {
    const { client } = fakeClient();
    let seenMcp: import('./sdk.js').AgentMcp | undefined;
    await processAgentRun(job, {
      client,
      config,
      logger,
      createSandbox: () => undefined,
      runAgent: async (params) => {
        seenMcp = params.mcp;
        return { assistantMessage: '', agentModel: 'chang-chanh' };
      },
    });
    expect(seenMcp?.allowedTools).not.toContain('mcp__app__generate_voice');
    expect(seenMcp?.stopAfter?.tool).toBe('mcp__app__generate_video');
  });
});

describe('per-customer script memory (T-934)', () => {
  const recent = [
    { template: 'A', chain: ['open_rush', 'sell_show'], claims: ['d3_k2'], lineIds: ['1a2b3c4d'], seed: 7 },
    { template: 'B', chain: ['pay_qr'], claims: [], lineIds: [], seed: null },
  ];
  const meta = { template: 'A', chain: ['pay_scan'], claims: ['protein'], lineIds: ['deadbeef'], seed: 5 };

  type SandboxSpy = ScriptSandbox & { written: { path: string; content: string }[]; meta: ScriptMeta | null };
  const spySandbox = (current: ScriptMeta | null = meta, writeFails = false): SandboxSpy => {
    const sb: SandboxSpy = {
      scratchDir: '/tmp/agent-scratch/run-x',
      skillsRoot: '/workspace/.claude/skills',
      written: [],
      meta: current,
      runScript: async () => ({ error: { code: 'INTERNAL' as const, message: 'unused' } }),
      writeScratch: (input) => {
        if (writeFails) return { error: { code: 'INTERNAL' as const, message: 'disk full' } };
        sb.written.push(input);
        return { ok: true as const, path: `/tmp/agent-scratch/run-x/${input.path}`, bytes: input.content.length };
      },
      scriptMeta: () => sb.meta,
      dispose: () => undefined,
    };
    return sb;
  };
  const deps = (client: InternalClient, sandbox: ScriptSandbox, accepted = true) => ({
    client,
    config,
    logger,
    createSandbox: () => sandbox,
    createMcp: (jobCtx: JobContext) => {
      if (accepted) accept(jobCtx);
      return { mcpServers: {}, allowedTools: [] };
    },
    runAgent: async () => ({ assistantMessage: '', agentModel: 'chang-chanh', stoppedAfterTool: accepted }),
  });

  it('writes recent.json in scratch in the shape compose.py --recent reads, and keeps it out of the prompt', async () => {
    const { client } = fakeClient({ context: { ...ctx, recentScripts: recent } });
    const sandbox = spySandbox();
    let prompt = '';
    await processAgentRun(job, {
      ...deps(client, sandbox),
      runAgent: async (params) => {
        prompt = params.prompt + params.systemPrompt;
        return { assistantMessage: '', agentModel: 'chang-chanh', stoppedAfterTool: true };
      },
    });
    expect(sandbox.written).toHaveLength(1);
    expect(sandbox.written[0]!.path).toBe('recent.json');
    expect(JSON.parse(sandbox.written[0]!.content)).toEqual([
      { template: 'A', chain: ['open_rush', 'sell_show'], claims: ['d3_k2'], lines: ['1a2b3c4d'] },
      { template: 'B', chain: ['pay_qr'], claims: [], lines: [] },
    ]);
    expect(prompt).not.toContain('open_rush');
    expect(prompt).not.toContain('1a2b3c4d');
  });

  it('writes no recent.json when nothing is remembered (or the write fails: the run goes on)', async () => {
    const empty = spySandbox();
    await processAgentRun(job, deps(fakeClient().client, empty));
    expect(empty.written).toEqual([]);

    const { client, calls } = fakeClient({ context: { ...ctx, recentScripts: recent } });
    await processAgentRun(job, deps(client, spySandbox(meta, true)));
    expect(calls.handoff).toHaveLength(1);
  });

  it('writes voice.json with the tempo the api resolved, and nothing without one (T-939)', async () => {
    const fast = spySandbox();
    await processAgentRun(job, deps(fakeClient({ context: { ...ctx, voiceTempo: 1.3 } }).client, fast));
    expect(fast.written).toEqual([{ path: 'voice.json', content: '{"tempo":1.3}' }]);

    const none = spySandbox(); // an older api / a template without voice: the scripts keep natural speed
    await processAgentRun(job, deps(fakeClient().client, none));
    expect(none.written).toEqual([]);

    const { client, calls } = fakeClient({ context: { ...ctx, voiceTempo: 1.5 } });
    await processAgentRun(job, deps(client, spySandbox(meta, true))); // a failed write never fails the run
    expect(calls.handoff).toHaveLength(1);
  });

  it('writes shot_config.json only when the template has a shot budget (T-951)', async () => {
    const shotConfig = { minShots: 6, maxShots: 9, minClaimShots: 1, maxClaimShots: 3 };
    const set = spySandbox();
    await processAgentRun(job, deps(fakeClient({ context: { ...ctx, shotConfig } }).client, set));
    expect(set.written).toEqual([{ path: 'shot_config.json', content: JSON.stringify(shotConfig) }]);

    const none = spySandbox();
    await processAgentRun(job, deps(fakeClient().client, none));
    expect(none.written).toEqual([]);
  });

  it('sends the META captured by the sandbox with the hand-off once generate_video accepted', async () => {
    const { client, calls } = fakeClient();
    await processAgentRun(job, deps(client, spySandbox()));
    expect(calls.handoff).toEqual([{ runId, body: { generationId: 'gen1', scriptMeta: meta } }]);
  });

  it('sends no scriptMeta when no compose ran', async () => {
    const { client, calls } = fakeClient();
    await processAgentRun(job, deps(client, spySandbox(null)));
    expect(calls.handoff).toEqual([{ runId, body: { generationId: 'gen1' } }]);
  });

  it('remembers nothing when no video was accepted: the run just fails, no hand-off', async () => {
    const { client, calls } = fakeClient();
    await processAgentRun(job, deps(client, spySandbox(), false));
    expect(calls.handoff).toEqual([]);
    expect(calls.finish).toHaveLength(1);
  });

  it('a failing hand-off (memory included) does not break the run', async () => {
    const { client, calls } = fakeClient({ handoffError: new Error('api 500') });
    await expect(processAgentRun(job, deps(client, spySandbox()))).resolves.toBeUndefined();
    expect(calls.handoff).toHaveLength(1);
    expect(calls.finish).toEqual([]);
  });

  it('a sandbox whose meta read throws still hands off, without meta', async () => {
    const { client, calls } = fakeClient();
    const sandbox = spySandbox();
    sandbox.scriptMeta = () => {
      throw new Error('boom');
    };
    await processAgentRun(job, deps(client, sandbox));
    expect(calls.handoff).toEqual([{ runId, body: { generationId: 'gen1' } }]);
  });

  it('debug project: never sends a meta, shows a script_memory step instead', async () => {
    const debugCtx = { ...ctx, project: { ...ctx.project, debug: true }, recentScripts: [] };
    const { client, calls } = fakeClient({ context: debugCtx });
    await processAgentRun(job, deps(client, spySandbox()));
    expect(calls.handoff).toEqual([{ runId, body: { generationId: 'gen1' } }]);
    const step = calls.events.find((e) => e.type === 'debug' && e.payload.name === 'script_memory');
    expect(step).toBeDefined();
    expect(JSON.parse((step as { payload: { output: string } }).payload.output)).toEqual({ recentUsed: 0, captured: true, stored: false });
  });
});
