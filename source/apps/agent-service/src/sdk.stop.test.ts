// T-920: prove, against the REAL Claude Code CLI (the one the SDK ships) talking to a FAKE
// Anthropic server, that the PostToolUse `continue: false` hook ends the session right after
// `generate_video` accepted the job: the model is never asked for a second turn.
//
// Like the T-918 smoke test this needs no network and no key: the CLI's ANTHROPIC_BASE_URL points at
// an in-process HTTP server that replays a scripted `tool_use` and records every request. When the
// platform CLI binary is not installed the tests skip themselves (they do not fail).
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AppError, type DebugUsageInfo, type GetMediaJobRes, type ProjectContextDto } from '@ugc/core';
import { createLogger } from '@ugc/shared/agent';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SdkRuntimeConfig } from './config.js';
import type { InternalClient } from './internal-client.js';
import { createAppMcp } from './mcp-tools.js';
import { runAgent, type AgentDebugObserver, type AgentMcp } from './sdk.js';
import type { JobContext } from './worker.js';

const logger = createLogger({ service: 'agent-service-test', level: 'silent' });

const PROMPT_INPUT = { prompt: 'A mother holds a milk tin.', referenceImageIds: ['img-1'] };

type FakeAnthropic = {
  url: string;
  /** Every POST /v1/messages body. */
  requests: { messages?: { role: string; content: unknown }[]; model?: string; tools?: { name: string }[] }[];
  /** Requests that already carry a tool_result = the model was asked for a turn AFTER a tool ran. */
  followUps(): number;
  close(): Promise<void>;
};

function sse(res: http.ServerResponse, events: [string, unknown][]): void {
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
  for (const [name, data] of events) res.write(`event: ${name}\ndata: ${JSON.stringify(data)}\n\n`);
  res.end();
}

function messageStart(id: string): [string, unknown] {
  return [
    'message_start',
    {
      type: 'message_start',
      message: {
        id, type: 'message', role: 'assistant', model: 'fake', content: [],
        stop_reason: null, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 1 },
      },
    },
  ];
}

const textTurn = (id: string, text: string): [string, unknown][] => [
  messageStart(id),
  ['content_block_start', { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }],
  ['content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text } }],
  ['content_block_stop', { type: 'content_block_stop', index: 0 }],
  ['message_delta', { type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 5 } }],
  ['message_stop', { type: 'message_stop' }],
];

const toolTurn = (id: string, toolName: string, input: unknown): [string, unknown][] => [
  messageStart(id),
  ['content_block_start', { type: 'content_block_start', index: 0, content_block: { type: 'tool_use', id: `toolu_${id}`, name: toolName, input: {} } }],
  ['content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json: JSON.stringify(input) } }],
  ['content_block_stop', { type: 'content_block_stop', index: 0 }],
  ['message_delta', { type: 'message_delta', delta: { stop_reason: 'tool_use', stop_sequence: null }, usage: { output_tokens: 20 } }],
  ['message_stop', { type: 'message_stop' }],
];

function hasToolResult(body: FakeAnthropic['requests'][number]): boolean {
  return (body.messages ?? []).some(
    (m) => Array.isArray(m.content) && (m.content as { type?: string }[]).some((b) => b.type === 'tool_result'),
  );
}

/** Scripted model: turn 1 calls `generate_video`; any turn after a tool result says text. */
async function startFakeAnthropic(): Promise<FakeAnthropic> {
  const requests: FakeAnthropic['requests'] = [];
  let turn = 0;
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      if (req.method !== 'POST' || !req.url?.startsWith('/v1/messages')) {
        res.writeHead(404, { 'content-type': 'application/json' });
        res.end('{}');
        return;
      }
      let body: FakeAnthropic['requests'][number] = {};
      try {
        body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as typeof body;
      } catch {
        // ignore: answered below like any other request
      }
      requests.push(body);
      // Only requests that offer our tool belong to the scripted agent conversation.
      const isAgent = (body.tools ?? []).some((t) => t.name === 'mcp__app__generate_video');
      if (!isAgent) {
        sse(res, textTurn('aux', 'ok'));
        return;
      }
      turn += 1;
      if (hasToolResult(body)) sse(res, textTurn(`m${turn}`, 'SECOND-TURN-MUST-NOT-HAPPEN'));
      else sse(res, toolTurn(`m${turn}`, 'mcp__app__generate_video', PROMPT_INPUT));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    requests,
    followUps: () => requests.filter((r) => (r.tools ?? []).some((t) => t.name === 'mcp__app__generate_video') && hasToolResult(r)).length,
    close: () => new Promise<void>((resolve) => { server.closeAllConnections?.(); server.close(() => resolve()); }),
  };
}

const ctx: ProjectContextDto = {
  project: { id: 'p1', status: 'running', inputValues: {}, note: '', templateVersion: null, debug: false, stub: false },
  run: { id: 'r1', status: 'running' },
  template: {
    slug: 't', name: 'T', description: '', enabled: true, order: 0,
    inputSchema: { textFields: [], imageSlots: [{ key: 'product', label: 'Ảnh', min: 0, max: 1 }] },
    fixedReferences: [],
    video: { provider: 'gemini', model: 'm', params: { durationSec: 8, aspectRatio: '9:16' } },
    agent: { model: null }, instructionsFile: 'instructions.md', skills: [], rules: [],
  },
  instructions: '', rules: [], referenceImages: [], fixedReferences: [], videoLimits: null,
  recentScripts: [], agentModel: 'fake-model', agentConfig: { defaultModel: 'fake-model', maxTurns: 8, extraSystemPrompt: '' },
};

const noopObserver: AgentDebugObserver = {
  prompt() {}, session() {}, assistant() {}, thinking() {}, toolCall() {}, toolResult() {},
  file() {}, step() {}, error() {}, usage() {},
};

describe('stop-after-tool against the real CLI + fake Anthropic server (T-920)', () => {
  let fake: FakeAnthropic;
  let root: string;
  let config: SdkRuntimeConfig;

  beforeEach(async () => {
    fake = await startFakeAnthropic();
    root = await mkdtemp(join(tmpdir(), 'ugc-stop-cli-'));
    await mkdir(join(root, 'work'), { recursive: true });
    await mkdir(join(root, 'claude'), { recursive: true });
    config = {
      routerBaseUrl: fake.url,
      routerApiKey: 'fake-key',
      workSpaceDir: join(root, 'work'),
      claudeConfigDir: join(root, 'claude'),
      queryTimeoutMs: 90_000,
      maxAttempts: 1,
    };
  });

  afterEach(async () => {
    await fake.close();
    await rm(root, { recursive: true, force: true });
  });

  function makeClient(): { client: InternalClient; createMediaJob: ReturnType<typeof vi.fn>; getMediaJob: ReturnType<typeof vi.fn> } {
    const createMediaJob = vi.fn(async () => ({ jobId: '11111111-1111-4111-8111-111111111111', estimatedCost: 800 }));
    const getMediaJob = vi.fn(async (): Promise<GetMediaJobRes> => ({ jobId: 'j', status: 'running', result: null, error: null }));
    const client = {
      getContext: vi.fn(), startRun: vi.fn(), finishRun: vi.fn(), handoffRun: vi.fn(),
      emitEvent: vi.fn(async () => {}), createMediaJob, getMediaJob,
    } as unknown as InternalClient;
    return { client, createMediaJob, getMediaJob };
  }

  /** Run the agent; skip the test when the CLI binary for this platform is not installed. */
  async function run(mcp: AgentMcp, skip: () => void, debug?: Partial<AgentDebugObserver>) {
    try {
      return await runAgent({ ctx, config, logger, prompt: 'make the video', systemPrompt: 'You write one prompt.', mcp, ...(debug ? { debug: { ...noopObserver, ...debug } } : {}) });
    } catch (err) {
      if (/native|binary|executable|ENOENT|spawn/i.test(String((err as Error).message))) {
        skip();
      }
      throw err;
    }
  }

  it('ends the session right after generate_video is accepted: no second model turn, no polling', async (t) => {
    const { client, createMediaJob, getMediaJob } = makeClient();
    const jobCtx: JobContext = { projectId: 'p1', runId: 'r1', generation: { mediaJobId: null, status: null } };
    const mcp = createAppMcp({ client, jobCtx, logger });

    const usage: DebugUsageInfo[] = [];
    const res = await run(mcp, () => t.skip(), { usage: (u) => usage.push(u) });

    expect(createMediaJob).toHaveBeenCalledTimes(1);
    expect(getMediaJob).not.toHaveBeenCalled();
    expect(jobCtx.generation.mediaJobId).toBe('11111111-1111-4111-8111-111111111111');
    expect(res.stoppedAfterTool).toBe(true);
    // The proof: the model was asked once (turn 1 = the tool call) and never again.
    expect(fake.followUps()).toBe(0);
    expect(res.assistantMessage).not.toContain('SECOND-TURN');
    // How the CLI reports a hook stop: a normal `success` result that ended on the tool_use turn.
    expect(usage).toHaveLength(1);
    expect(usage[0]).toMatchObject({ subtype: 'success', isError: false, stopReason: 'tool_use' });
  }, 120_000);

  it('control: without the stop hook the CLI does ask the model for a second turn', async (t) => {
    const { client } = makeClient();
    const jobCtx: JobContext = { projectId: 'p1', runId: 'r1', generation: { mediaJobId: null, status: null } };
    const { stopAfter: _ignored, ...mcp } = createAppMcp({ client, jobCtx, logger });

    const res = await run(mcp, () => t.skip());

    expect(res.stoppedAfterTool).toBeUndefined();
    expect(fake.followUps()).toBe(1);
    expect(res.assistantMessage).toContain('SECOND-TURN-MUST-NOT-HAPPEN');
  }, 120_000);

  it('does not stop when the api refused the job (INVALID_PARAMS) so the agent can fix and retry', async (t) => {
    const { client, createMediaJob } = makeClient();
    createMediaJob.mockRejectedValueOnce(new AppError('INVALID_PARAMS', 'Prompt quá dài'));
    const jobCtx: JobContext = { projectId: 'p1', runId: 'r1', generation: { mediaJobId: null, status: null } };
    const mcp = createAppMcp({ client, jobCtx, logger });

    const res = await run(mcp, () => t.skip());

    expect(jobCtx.generation.mediaJobId).toBeNull();
    expect(res.stoppedAfterTool).toBeUndefined();
    expect(fake.followUps()).toBe(1); // the model got the error result and may answer / retry
  }, 120_000);
});
