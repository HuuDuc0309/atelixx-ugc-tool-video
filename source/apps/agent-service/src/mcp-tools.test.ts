import {
  AppError,
  type CreateMediaJobReq,
  type GenerateVideoToolInput,
  type GetMediaJobRes,
  type InternalEventReq,
  type ProjectContextDto,
} from '@ugc/core';
import { createLogger } from '@ugc/shared/agent';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { createDebugEmitter } from './debug-events.js';
import type { InternalClient } from './internal-client.js';
import {
  APP_ALLOWED_TOOLS,
  MAX_INVALID_PARAMS_ATTEMPTS,
  SCRIPT_ALLOWED_TOOLS,
  createAppMcp,
  createAppTools,
} from './mcp-tools.js';
import { createScriptSandbox, type ScriptSandbox } from './script-sandbox.js';
import type { JobContext } from './worker.js';

const logger = createLogger({ service: 'agent-service-test', level: 'silent' });

const runId = '11111111-1111-4111-8111-111111111111';
const projectId = '22222222-2222-4222-8222-222222222222';

/** The SDK's handler signature makes the optional fields required-with-undefined. */
const validInput: GenerateVideoToolInput & { durationSec: undefined; aspectRatio: undefined } = {
  prompt: 'Create one 8-second 9:16 vertical video, in this exact order: ...',
  referenceImageIds: ['img-product-1', 'img-staff-1'],
  durationSec: undefined,
  aspectRatio: undefined,
};

function makeJobCtx(): JobContext {
  return { projectId, runId, generation: { mediaJobId: null, status: null } };
}

/** Minimal InternalClient with overridable media methods. */
function makeClient(overrides: Partial<InternalClient> = {}): {
  client: InternalClient;
  events: InternalEventReq[];
  created: CreateMediaJobReq[];
} {
  const events: InternalEventReq[] = [];
  const created: CreateMediaJobReq[] = [];
  const client: InternalClient = {
    getContext: vi.fn(async () => ({}) as ProjectContextDto),
    startRun: vi.fn(async () => {}),
    finishRun: vi.fn(async () => {}),
    handoffRun: vi.fn(async () => {}),
    emitEvent: vi.fn(async (e: InternalEventReq) => {
      events.push(e);
    }),
    createMediaJob: vi.fn(async (req: CreateMediaJobReq) => {
      created.push(req);
      return { jobId: 'gen1', estimatedCost: 800 };
    }),
    // T-920: generate_video never polls; a call here is a bug the tests below catch.
    getMediaJob: vi.fn(async (): Promise<GetMediaJobRes> => {
      throw new Error('generate_video must not poll the media job');
    }),
    generateVoice: vi.fn(async () => ({ audioId: 'a1', accepted: true as const })),
    ...overrides,
  };
  return { client, events, created };
}

/** Invoke generate_video and return the parsed JSON tool output. */
async function callGenerateVideo(
  tools: ReturnType<typeof createAppTools>,
  input = validInput,
): Promise<Record<string, unknown>> {
  const res = await tools.generateVideo.handler(input, undefined);
  const text = (res.content[0] as { type: 'text'; text: string }).text;
  return JSON.parse(text) as Record<string, unknown>;
}

describe('createAppMcp wiring', () => {
  it('exposes both tools under the app server', () => {
    const { client } = makeClient();
    const mcp = createAppMcp({ client, jobCtx: makeJobCtx(), logger });
    expect(Object.keys(mcp.mcpServers)).toEqual(['app']);
    expect(mcp.allowedTools).toEqual([
      'mcp__app__get_project_context',
      'mcp__app__generate_video',
    ]);
    expect(APP_ALLOWED_TOOLS).toEqual(mcp.allowedTools);
  });

  it('asks the SDK wrapper to stop the session after generate_video, only once a job was accepted (T-920)', () => {
    const { client } = makeClient();
    const jobCtx = makeJobCtx();
    const mcp = createAppMcp({ client, jobCtx, logger });
    expect(mcp.stopAfter?.tool).toBe('mcp__app__generate_video');
    expect(mcp.stopAfter?.isAccepted()).toBe(false);
    jobCtx.generation.mediaJobId = 'gen1';
    expect(mcp.stopAfter?.isAccepted()).toBe(true);
  });
});

describe('get_project_context', () => {
  it('returns the context as JSON text', async () => {
    const ctx = { project: { id: projectId } } as unknown as ProjectContextDto;
    const { client } = makeClient({ getContext: vi.fn(async () => ctx) });
    const tools = createAppTools({ client, jobCtx: makeJobCtx(), logger });
    const res = await tools.getProjectContext.handler({}, undefined);
    const text = (res.content[0] as { type: 'text'; text: string }).text;
    expect(JSON.parse(text)).toEqual(ctx);
  });

  it('returns an error object (not a throw) when the api fails', async () => {
    const { client } = makeClient({
      getContext: vi.fn(async () => {
        throw new AppError('NOT_FOUND');
      }),
    });
    const tools = createAppTools({ client, jobCtx: makeJobCtx(), logger });
    const res = await tools.getProjectContext.handler({}, undefined);
    const out = JSON.parse((res.content[0] as { text: string }).text) as { error?: { code: string } };
    expect(out.error?.code).toBe('NOT_FOUND');
  });
});

describe('generate_video', () => {
  it('emits prompt/done, creates one job and returns accepted right away, without polling (T-920)', async () => {
    const jobCtx = makeJobCtx();
    const getMediaJob = vi.fn();
    const { client, events, created } = makeClient({ getMediaJob: getMediaJob as unknown as InternalClient['getMediaJob'] });
    const tools = createAppTools({ client, jobCtx, logger });

    const out = await callGenerateVideo(tools);

    expect(out).toEqual({ ok: true, accepted: true, jobId: 'gen1' });
    expect(getMediaJob).not.toHaveBeenCalled();
    expect(events).toEqual([
      { projectId, runId, type: 'status', payload: { step: 'prompt', state: 'done', message: expect.any(String) } },
    ]);
    expect(created).toHaveLength(1);
    expect(created[0]).toMatchObject({
      runId,
      projectId,
      kind: 'video',
      params: { prompt: validInput.prompt, referenceImageIds: validInput.referenceImageIds },
    });
    expect(jobCtx.generation).toEqual({ mediaJobId: 'gen1', status: 'queued' });
  });

  it('returns the api error on 402 INSUFFICIENT_CREDIT without polling', async () => {
    const jobCtx = makeJobCtx();
    const getMediaJob = vi.fn();
    const { client, events } = makeClient({
      createMediaJob: vi.fn(async () => {
        throw new AppError('INSUFFICIENT_CREDIT');
      }),
      getMediaJob: getMediaJob as unknown as InternalClient['getMediaJob'],
    });
    const tools = createAppTools({ client, jobCtx, logger });

    const out = (await callGenerateVideo(tools)) as { error: { code: string; message: string } };
    expect(out.error.code).toBe('INSUFFICIENT_CREDIT');
    expect(out.error.message).toContain('credit');
    expect(getMediaJob).not.toHaveBeenCalled();
    // still emitted prompt/done before the failing create
    expect(events).toHaveLength(1);
    expect(jobCtx.generation.error?.code).toBe('INSUFFICIENT_CREDIT');
  });

  it('returns the retryAfter on 429 RATE_LIMITED', async () => {
    const jobCtx = makeJobCtx();
    const { client } = makeClient({
      createMediaJob: vi.fn(async () => {
        throw new AppError('RATE_LIMITED', 'Hệ thống đang bận', { retryAfterSec: 30 });
      }),
    });
    const tools = createAppTools({ client, jobCtx, logger });

    const out = (await callGenerateVideo(tools)) as { error: { code: string; retryAfterSec?: number } };
    expect(out.error.code).toBe('RATE_LIMITED');
    expect(out.error.retryAfterSec).toBe(30);
  });

  it('lets the agent shorten a prompt the api rejected as too long, then succeed (T-917)', async () => {
    const jobCtx = makeJobCtx();
    let calls = 0;
    const { client, created, events } = makeClient({
      createMediaJob: vi.fn(async (req: CreateMediaJobReq) => {
        calls += 1;
        if (calls === 1) {
          throw new AppError('INVALID_PARAMS', 'Prompt dài 20001 ký tự, vượt giới hạn 20000 ký tự của model video.');
        }
        created.push(req);
        return { jobId: 'gen1', estimatedCost: 800 };
      }),
    });
    const tools = createAppTools({ client, jobCtx, logger });

    const first = (await callGenerateVideo(tools)) as { error: { code: string; message: string } };
    expect(first.error.code).toBe('INVALID_PARAMS');
    expect(first.error.message).toContain('20000');
    expect(jobCtx.generation.mediaJobId).toBeNull();

    const second = await callGenerateVideo(tools, { ...validInput, prompt: 'shorter prompt' });
    expect(second).toEqual({ ok: true, accepted: true, jobId: 'gen1' });
    expect(created).toHaveLength(1);
    expect(created[0]!.params.prompt).toBe('shorter prompt');
    expect(jobCtx.generation.error).toBeUndefined();
    // prompt/done is announced once, not per attempt
    expect(events.filter((e) => e.type === 'status')).toHaveLength(1);

    // after a created job the one-shot rule applies again
    const third = (await callGenerateVideo(tools)) as { error: { code: string } };
    expect(third.error.code).toBe('GENERATION_EXISTS');
  });

  it('stops accepting retries after MAX_INVALID_PARAMS_ATTEMPTS invalid calls, and never retries other errors', async () => {
    const invalid = makeClient({
      createMediaJob: vi.fn(async () => {
        throw new AppError('INVALID_PARAMS');
      }),
    });
    const tools = createAppTools({ client: invalid.client, jobCtx: makeJobCtx(), logger });
    const codes: string[] = [];
    for (let i = 0; i < MAX_INVALID_PARAMS_ATTEMPTS + 1; i += 1) {
      codes.push(((await callGenerateVideo(tools)) as { error: { code: string } }).error.code);
    }
    expect(codes).toEqual(['INVALID_PARAMS', 'INVALID_PARAMS', 'INVALID_PARAMS', 'GENERATION_EXISTS']);
    expect(invalid.client.createMediaJob).toHaveBeenCalledTimes(MAX_INVALID_PARAMS_ATTEMPTS);

    const paid = makeClient({
      createMediaJob: vi.fn(async () => {
        throw new AppError('INSUFFICIENT_CREDIT');
      }),
    });
    const tools2 = createAppTools({ client: paid.client, jobCtx: makeJobCtx(), logger });
    expect(((await callGenerateVideo(tools2)) as { error: { code: string } }).error.code).toBe('INSUFFICIENT_CREDIT');
    expect(((await callGenerateVideo(tools2)) as { error: { code: string } }).error.code).toBe('GENERATION_EXISTS');
  });

  it('refuses a second call in the same run (GENERATION_EXISTS)', async () => {
    const jobCtx = makeJobCtx();
    const { client, created } = makeClient();
    const tools = createAppTools({ client, jobCtx, logger });

    const first = await callGenerateVideo(tools);
    expect(first.ok).toBe(true);

    const second = (await callGenerateVideo(tools)) as { error: { code: string } };
    expect(second.error.code).toBe('GENERATION_EXISTS');
    expect(created).toHaveLength(1); // no second media job created
  });
});

describe('generate_video debug steps (T-913, T-920)', () => {
  it('logs job created + queued (the media worker logs running/succeeded/failed) and leaves tool_call/tool_result to the SDK stream', async () => {
    const { client, events } = makeClient();
    const debug = createDebugEmitter(client, { projectId, runId, debug: true }, logger);
    const tools = createAppTools({ client, jobCtx: makeJobCtx(), logger, debug, stub: true });

    expect((await callGenerateVideo(tools)).ok).toBe(true);
    await debug.flush();

    const debugPayloads = events
      .filter((e) => e.type === 'debug')
      .map((e) => e.payload as { kind: string; name: string | null; output: string | null });
    expect(debugPayloads.every((p) => p.kind === 'step')).toBe(true);
    expect(debugPayloads.map((p) => p.name)).toEqual(['media_job_created', 'media_job_status']);
    expect(JSON.parse(debugPayloads[0]!.output!)).toMatchObject({ jobId: 'gen1', stub: true, estimatedCost: 800 });
    expect(JSON.parse(debugPayloads[1]!.output!)).toMatchObject({ jobId: 'gen1', status: 'queued', stub: true });
  });
});

describe('script tools (T-918)', () => {
  const tmp = mkdtempSync(path.join(os.tmpdir(), 't918-mcp-'));
  afterAll(() => rmSync(tmp, { recursive: true, force: true }));
  let n = 0;
  const makeSandbox = (): ScriptSandbox =>
    createScriptSandbox({
      runId: `mcp${++n}`,
      workSpaceDir: path.join(tmp, 'ws'),
      config: { pythonBin: 'python3', scratchRoot: path.join(tmp, 'scratch') },
      logger,
    });
  const parse = (res: { content: unknown[] }): Record<string, unknown> =>
    JSON.parse((res.content[0] as { text: string }).text) as Record<string, unknown>;

  it('registers run_script + write_scratch (and allows them) only when the run has a sandbox', () => {
    const { client } = makeClient();
    const without = createAppMcp({ client, jobCtx: makeJobCtx(), logger });
    expect(without.allowedTools).not.toContain('mcp__app__run_script');
    const sandbox = makeSandbox();
    const withSandbox = createAppMcp({ client, jobCtx: makeJobCtx(), logger, sandbox });
    expect(withSandbox.allowedTools).toEqual([...APP_ALLOWED_TOOLS, ...SCRIPT_ALLOWED_TOOLS]);
    expect(SCRIPT_ALLOWED_TOOLS).toEqual(['mcp__app__run_script', 'mcp__app__write_scratch']);
    const tools = createAppTools({ client, jobCtx: makeJobCtx(), logger });
    expect(tools.runScript).toBeUndefined();
    expect(tools.writeScratch).toBeUndefined();
    sandbox.dispose();
  });

  it('write_scratch writes into scratch and refuses everything else (JSON error, no throw)', async () => {
    const { client } = makeClient();
    const sandbox = makeSandbox();
    const tools = createAppTools({ client, jobCtx: makeJobCtx(), logger, sandbox });
    const ok = parse(await tools.writeScratch!.handler({ path: 'script_v1.md', content: 'xin chào' }, undefined));
    expect(ok).toMatchObject({ ok: true, bytes: Buffer.byteLength('xin chào') });
    expect(String(ok.path)).toBe(path.join(sandbox.scratchDir, 'script_v1.md'));
    for (const bad of ['/etc/cron.d/x.md', '../x.md', 'evil.py', 'a/b/c/d.md', 'C:\\x.md']) {
      const res = parse(await tools.writeScratch!.handler({ path: bad, content: 'x' }, undefined));
      expect(res).toMatchObject({ error: { code: 'INVALID_PARAMS' } });
    }
    sandbox.dispose();
  });

  it('run_script refuses anything outside the skill-script allowlist without throwing', async () => {
    const { client } = makeClient();
    const sandbox = makeSandbox();
    const tools = createAppTools({ client, jobCtx: makeJobCtx(), logger, sandbox });
    for (const script of ['bash -c id', 'python3 -I x.py', '/usr/bin/python3', 'demo/scripts/x.py; id', '../../x.py']) {
      const res = parse(await tools.runScript!.handler({ script, args: undefined }, undefined));
      expect(res).toMatchObject({ error: { code: 'INVALID_PARAMS' } });
    }
    sandbox.dispose();
  });

  it('turns an unexpected sandbox failure into an INTERNAL tool error', async () => {
    const { client } = makeClient();
    const broken = {
      scratchDir: '/s',
      skillsRoot: '/k',
      runScript: async () => {
        throw new Error('boom');
      },
      writeScratch: () => {
        throw new Error('boom');
      },
      scriptMeta: () => null,
      dispose: () => {},
    } as ScriptSandbox;
    const tools = createAppTools({ client, jobCtx: makeJobCtx(), logger, sandbox: broken });
    expect(parse(await tools.runScript!.handler({ script: 'a/scripts/b.py', args: undefined }, undefined))).toMatchObject({ error: { code: 'INTERNAL' } });
    expect(parse(await tools.writeScratch!.handler({ path: 'a.md', content: 'x' }, undefined))).toMatchObject({ error: { code: 'INTERNAL' } });
  });
});

// --- T-927: generate_voice ----------------------------------------------------------------------

const voiceInput = { segments: [{ text: 'Xin chào các mẹ', pauseAfterSec: undefined }, { text: 'Sữa tốt cho bé', pauseAfterSec: 0.4 }] };

async function callGenerateVoice(
  tools: ReturnType<typeof createAppTools>,
  input: { segments: { text: string; pauseAfterSec: number | undefined }[] } = voiceInput,
): Promise<Record<string, unknown>> {
  if (!tools.generateVoice) throw new Error('generate_voice is not registered');
  const res = await tools.generateVoice.handler(input as never, undefined);
  return JSON.parse((res.content[0] as { text: string }).text) as Record<string, unknown>;
}

describe('generate_voice (T-927)', () => {
  it('is not registered (nor allowed) for a template without voice: old templates are untouched', () => {
    const { client } = makeClient();
    const tools = createAppTools({ client, jobCtx: makeJobCtx(), logger });
    expect(tools.generateVoice).toBeUndefined();
    const mcp = createAppMcp({ client, jobCtx: makeJobCtx(), logger });
    expect(mcp.allowedTools).not.toContain('mcp__app__generate_voice');
  });

  it('T-928: calls the api with the run ids from the closure and returns ONLY accepted + audioId (no audio facts)', async () => {
    const jobCtx = makeJobCtx();
    const generateVoice = vi.fn(async () => ({ audioId: 'a1', accepted: true as const }));
    const { client } = makeClient({ generateVoice });
    const tools = createAppTools({ client, jobCtx, logger, voice: true });

    const out = await callGenerateVoice(tools);

    expect(out).toEqual({ ok: true, accepted: true, audioId: 'a1' });
    for (const field of ['durationSec', 'characters', 'costUsd']) expect(out).not.toHaveProperty(field);
    expect(generateVoice).toHaveBeenCalledWith({ runId, projectId, segments: voiceInput.segments });
    expect(jobCtx.voice).toEqual({ status: 'succeeded', audioId: 'a1' });
  });

  it('allows the tool and ends the session only once BOTH tools are done, in either order', async () => {
    for (const order of ['voice-first', 'video-first'] as const) {
      const { client } = makeClient();
      const jobCtx = makeJobCtx();
      const tools = createAppTools({ client, jobCtx, logger, voice: true });
      const mcp = createAppMcp({ client, jobCtx, logger, voice: true });
      expect(mcp.allowedTools).toContain('mcp__app__generate_voice');
      expect(mcp.stopAfter?.tool).toEqual(['mcp__app__generate_video', 'mcp__app__generate_voice']);
      expect(mcp.stopAfter?.isAccepted()).toBe(false);

      if (order === 'voice-first') {
        await callGenerateVoice(tools);
        expect(mcp.stopAfter?.isAccepted()).toBe(false); // the video is still to be made
        await callGenerateVideo(tools);
      } else {
        await callGenerateVideo(tools);
        expect(mcp.stopAfter?.isAccepted()).toBe(false); // the voice is still to be made
        await callGenerateVoice(tools);
      }
      expect(mcp.stopAfter?.isAccepted()).toBe(true);
    }
  });

  it('a final voice error settles the voice: generate_video then completes the pair (no voice-over delivered)', async () => {
    const { client } = makeClient({
      generateVoice: vi.fn(async () => {
        throw new AppError('PROVIDER_ERROR', 'Tạo giọng đọc không thành công.');
      }),
    });
    const jobCtx = makeJobCtx();
    const tools = createAppTools({ client, jobCtx, logger, voice: true });
    const mcp = createAppMcp({ client, jobCtx, logger, voice: true });

    const out = await callGenerateVoice(tools);

    expect(out).toEqual({ error: { code: 'PROVIDER_ERROR', message: 'Tạo giọng đọc không thành công.' } });
    expect(jobCtx.voice).toEqual({ status: 'failed', error: { code: 'PROVIDER_ERROR', message: 'Tạo giọng đọc không thành công.' } });
    expect(mcp.stopAfter?.isAccepted()).toBe(false); // generate_video must still be called
    await callGenerateVideo(tools);
    expect(mcp.stopAfter?.isAccepted()).toBe(true);
  });

  it('lets the agent fix INVALID_PARAMS (up to 3 calls), then the error is final', async () => {
    const generateVoice = vi.fn(async () => {
      throw new AppError('INVALID_PARAMS', 'Đoạn trống');
    });
    const { client } = makeClient({ generateVoice });
    const jobCtx = makeJobCtx();
    const tools = createAppTools({ client, jobCtx, logger, voice: true });

    for (let attempt = 1; attempt <= 3; attempt += 1) {
      const out = await callGenerateVoice(tools);
      expect((out.error as { code: string }).code).toBe('INVALID_PARAMS');
      // still retryable until the third refusal
      expect(jobCtx.voice === undefined).toBe(attempt < 3);
    }
    expect(generateVoice).toHaveBeenCalledTimes(3);
    const fourth = await callGenerateVoice(tools);
    expect((fourth.error as { code: string }).code).toBe('GENERATION_EXISTS');
    expect(generateVoice).toHaveBeenCalledTimes(3);
    expect(jobCtx.voice?.status).toBe('failed');
  });

  it('refuses a second call after a success without touching the api (one clip per run)', async () => {
    const generateVoice = vi.fn(async () => ({ audioId: 'a1', accepted: true as const }));
    const { client } = makeClient({ generateVoice });
    const tools = createAppTools({ client, jobCtx: makeJobCtx(), logger, voice: true });
    await callGenerateVoice(tools);
    const second = await callGenerateVoice(tools);
    expect((second.error as { code: string }).code).toBe('GENERATION_EXISTS');
    expect(generateVoice).toHaveBeenCalledTimes(1);
  });

  it('writes a voice_requested debug step (the api writes voice_generated / voice_failed itself)', async () => {
    const { client, events } = makeClient();
    const debug = createDebugEmitter(client, { projectId, runId, debug: true }, logger);
    const tools = createAppTools({ client, jobCtx: makeJobCtx(), logger, voice: true, debug });
    await callGenerateVoice(tools);
    await debug.flush();
    const steps = events.flatMap((e) => (e.type === 'debug' && e.payload.kind === 'step' ? [e.payload] : []));
    expect(steps.map((s) => s.name)).toEqual(['voice_requested']);
    expect(JSON.parse(steps[0]!.output ?? '{}')).toEqual({ attempt: 1, segments: 2, characters: 'Xin chào các mẹSữa tốt cho bé'.length });
  });
});
