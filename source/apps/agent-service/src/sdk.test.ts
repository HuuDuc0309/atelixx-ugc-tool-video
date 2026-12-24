import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { ProjectContextDto } from '@ugc/core';
import { createLogger } from '@ugc/shared/agent';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SdkRuntimeConfig } from './config.js';
import {
  cleanEnv,
  debugThinkingFromEnv,
  runAgent,
  toolResultText,
  type AgentDebugObserver,
  type AgentQuery,
  type AgentSdkMessage,
} from './sdk.js';

const logger = createLogger({ service: 'agent-service-test', level: 'silent' });

const ctx: ProjectContextDto = {
  project: { id: 'p1', status: 'running', inputValues: {}, note: '', templateVersion: null, debug: false, stub: false },
  run: { id: 'r1', status: 'running' },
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

function makeQuery(messages: AgentSdkMessage[]): { impl: AgentQuery; calls: unknown[] } {
  const calls: unknown[] = [];
  const impl: AgentQuery = (params) => {
    calls.push(params);
    return (async function* () {
      yield* messages;
    })();
  };
  return { impl, calls };
}

const base = {
  ctx,
  config,
  logger,
  prompt: 'do the thing',
  systemPrompt: 'sys',
  mcp: { mcpServers: {}, allowedTools: [] },
};

describe('runAgent', () => {
  it('returns the final assistant text and sets contract-09 SDK options', async () => {
    const { impl, calls } = makeQuery([
      { type: 'system', subtype: 'init', tools: ['Skill'], skills: ['video-prompt-writing'], model: 'chang-chanh' },
      { type: 'assistant', message: { content: [{ type: 'text', text: 'draft one' }] } },
      { type: 'result', subtype: 'success', result: 'Video của bạn đã sẵn sàng.' },
    ]);
    const res = await runAgent({ ...base, queryImpl: impl });

    expect(res).toEqual({ assistantMessage: 'Video của bạn đã sẵn sàng.', agentModel: 'chang-chanh' });
    const { options } = calls[0] as { options: Record<string, unknown> };
    expect(options.model).toBe('chang-chanh');
    expect(options.settingSources).toEqual(['project']);
    expect(options.permissionMode).toBe('dontAsk');
    expect(options.skills).toEqual(['video-prompt-writing']);
    expect(options.maxTurns).toBe(20);
    expect(options.tools).toEqual(['Skill', 'Read', 'Glob', 'Grep']);
    expect(options.allowedTools).toEqual(['Skill', 'Read', 'Glob', 'Grep']);
    expect(options.disallowedTools).toEqual(['Write', 'Edit', 'Bash', 'WebFetch', 'WebSearch']);
    const env = options.env as Record<string, string | undefined>;
    expect(env.ANTHROPIC_BASE_URL).toBe('http://router:20128');
    expect(env.ANTHROPIC_AUTH_TOKEN).toBe('secret');
  });

  it('drops a disabled skill from the SDK list and gates it; removing the flag restores it (T-937)', async () => {
    const workSpaceDir = mkdtempSync(path.join(os.tmpdir(), 't937-sdk-'));
    const file = path.join(workSpaceDir, '.claude', 'skills', 'video-prompt-writing', 'SKILL.md');
    mkdirSync(path.dirname(file), { recursive: true });
    const runWith = async (flag: string) => {
      writeFileSync(file, `---\nname: video-prompt-writing\n${flag}---\n`);
      const { impl, calls } = makeQuery([{ type: 'result', subtype: 'success', result: 'ok' }]);
      await runAgent({ ...base, config: { ...config, workSpaceDir }, skills: ['video-prompt-writing', 'other'], queryImpl: impl });
      const { options } = calls[0] as { options: Record<string, any> };
      const gate = (tool_name: string, tool_input: unknown) =>
        options.hooks.PreToolUse[0].hooks[0]({ hook_event_name: 'PreToolUse', tool_name, tool_input, tool_use_id: 't' }, 't', {
          signal: new AbortController().signal,
        });
      return { skills: options.skills, read: await gate('Read', { file_path: file }), skill: await gate('Skill', { skill: 'video-prompt-writing' }) };
    };
    try {
      const off = await runWith('disable-model-invocation: true\n');
      expect(off.skills).toEqual(['other']);
      expect(off.read).toMatchObject({ hookSpecificOutput: { permissionDecision: 'deny' } });
      expect(off.skill).toMatchObject({ hookSpecificOutput: { permissionDecision: 'deny' } });

      expect(await runWith('')).toEqual({ skills: ['video-prompt-writing', 'other'], read: {}, skill: {} });
    } finally {
      rmSync(workSpaceDir, { recursive: true, force: true });
    }
  });

  it('adds injected MCP tool names to allowedTools', async () => {
    const { impl, calls } = makeQuery([{ type: 'result', subtype: 'success', result: 'ok' }]);
    await runAgent({
      ...base,
      mcp: { mcpServers: {}, allowedTools: ['mcp__app__generate_video'] },
      queryImpl: impl,
    });
    const { options } = calls[0] as { options: Record<string, unknown> };
    expect(options.allowedTools).toEqual(['Skill', 'Read', 'Glob', 'Grep', 'mcp__app__generate_video']);
  });

  it('gates every tool call with a PreToolUse hook and ignores workspace MCP config (T-918)', async () => {
    const { impl, calls } = makeQuery([{ type: 'result', subtype: 'success', result: 'ok' }]);
    await runAgent({
      ...base,
      mcp: { mcpServers: {}, allowedTools: ['mcp__app__run_script', 'mcp__app__write_scratch'] },
      guard: { scratchDir: '/tmp/agent-scratch/run-r1' },
      queryImpl: impl,
    });
    const { options } = calls[0] as { options: Record<string, any> };
    expect(options.strictMcpConfig).toBe(true);
    expect(options.permissionMode).toBe('dontAsk');
    expect(options.disallowedTools).toEqual(expect.arrayContaining(['Bash', 'Write', 'Edit']));
    expect(options.tools).not.toContain('Bash');
    const matcher = options.hooks.PreToolUse[0];
    expect(matcher.onFailure).toBe('block');
    const ctxArg = { signal: new AbortController().signal };
    const call = (tool_name: string, tool_input: unknown, extra: object = {}) =>
      matcher.hooks[0]({ hook_event_name: 'PreToolUse', tool_name, tool_input, tool_use_id: 't', ...extra }, 't', ctxArg);
    for (const [tool, input] of [
      ['Bash', { command: 'python3 -I /workspace/.claude/skills/a/scripts/b.py' }],
      ['Write', { file_path: '/tmp/agent-scratch/run-r1/a.md', content: 'x' }],
      ['Edit', { file_path: '/workspace/x.md' }],
      ['Read', { file_path: '/etc/passwd' }],
      ['Read', { file_path: '/proc/self/environ' }],
    ] as const) {
      expect(await call(tool, input)).toMatchObject({ hookSpecificOutput: { permissionDecision: 'deny' } });
    }
    expect(await call('mcp__app__run_script', {}, { mcp_server: { name: 'app', source: 'sdk' } })).toEqual({});
    expect(await call('mcp__app__generate_video', {})).toMatchObject({ hookSpecificOutput: { permissionDecision: 'deny' } }); // not in this run's allowlist
    const shell = options.hooks.PreSkillShellCommand[0];
    expect(shell.onFailure).toBe('block');
    expect(await shell.hooks[0]({ hook_event_name: 'PreSkillShellCommand', tool_name: 'Bash', tool_input: { command: 'id' } }, undefined, ctxArg)).toMatchObject({
      hookSpecificOutput: { permissionDecision: 'deny' },
    });
  });

  it('registers a PostToolUse stop hook only when the MCP wiring asks for it, and reports the stop (T-920)', async () => {
    const plain = makeQuery([{ type: 'result', subtype: 'success', result: 'ok' }]);
    await runAgent({ ...base, queryImpl: plain.impl });
    expect((plain.calls[0] as { options: Record<string, any> }).options.hooks.PostToolUse).toBeUndefined();

    let accepted = false;
    const { impl, calls } = makeQuery([{ type: 'result', subtype: 'success', result: '' }]);
    const res = await runAgent({
      ...base,
      mcp: { mcpServers: {}, allowedTools: ['mcp__app__generate_video'], stopAfter: { tool: 'mcp__app__generate_video', isAccepted: () => accepted } },
      queryImpl: impl,
    });
    expect(res.stoppedAfterTool).toBeUndefined(); // nothing fired the hook
    const matcher = (calls[0] as { options: Record<string, any> }).options.hooks.PostToolUse[0];
    expect(matcher.onFailure).toBe('continue'); // a broken stop hook must never block the tool/session
    const ctxArg = { signal: new AbortController().signal };
    const fire = () => matcher.hooks[0]({ hook_event_name: 'PostToolUse', tool_name: 'mcp__app__generate_video', tool_input: {}, tool_response: {}, tool_use_id: 't' }, 't', ctxArg);
    expect(await fire()).toEqual({}); // not accepted yet → keep going
    accepted = true;
    expect(await fire()).toMatchObject({ continue: false, stopReason: expect.any(String) });
  });

  it('reports stoppedAfterTool when the stop hook fired during the query', async () => {
    let accepted = false;
    const impl: AgentQuery = (params) =>
      (async function* () {
        const hook = (params.options as Record<string, any>).hooks.PostToolUse[0].hooks[0];
        yield { type: 'assistant', message: { content: [{ type: 'tool_use', id: 'a', name: 'mcp__app__generate_video', input: {} }] } };
        accepted = true;
        await hook({ hook_event_name: 'PostToolUse', tool_name: 'mcp__app__generate_video', tool_input: {}, tool_response: {}, tool_use_id: 'a' }, 'a', { signal: new AbortController().signal });
        yield { type: 'result', subtype: 'success', result: '' };
      })();
    const res = await runAgent({
      ...base,
      mcp: { mcpServers: {}, allowedTools: [], stopAfter: { tool: 'mcp__app__generate_video', isAccepted: () => accepted } },
      queryImpl: impl,
    });
    expect(res).toEqual({ assistantMessage: '', agentModel: 'chang-chanh', stoppedAfterTool: true });
  });

  it('passes the CLI an environment without service credentials (T-918)', async () => {
    const saved = { ...process.env };
    Object.assign(process.env, {
      SERVICE_TOKEN: 'svc-secret',
      REDIS_URL: 'redis://x',
      MONGO_URL: 'mongodb://x',
      MINIO_SECRET_KEY: 'minio-secret',
      GEMINI_API_KEY: 'gem',
      ROUTER_API_KEY: 'router-key-from-env',
      ANTHROPIC_BASE_URL: 'http://wrong/v1',
      HARMLESS: 'keep',
    });
    try {
      const { impl, calls } = makeQuery([{ type: 'result', subtype: 'success', result: 'ok' }]);
      await runAgent({ ...base, queryImpl: impl });
      const env = (calls[0] as { options: { env: Record<string, string | undefined> } }).options.env;
      for (const key of ['SERVICE_TOKEN', 'REDIS_URL', 'MONGO_URL', 'MINIO_SECRET_KEY', 'GEMINI_API_KEY', 'ROUTER_API_KEY']) {
        expect(env).not.toHaveProperty(key);
      }
      expect(env.HARMLESS).toBe('keep');
      expect(env.ANTHROPIC_BASE_URL).toBe('http://router:20128');
      expect(env.ANTHROPIC_AUTH_TOKEN).toBe('secret'); // the one credential the CLI needs, set explicitly
      expect(Object.keys(cleanEnv({ A_TOKEN: 'x', MY_API_KEY: 'x', DB_PASSWORD: 'x', FOO: 'y' }))).toEqual(['FOO']);
    } finally {
      for (const key of Object.keys(process.env)) if (!(key in saved)) delete process.env[key];
      Object.assign(process.env, saved);
    }
  });

  it('still retries a rate limit after run_script / write_scratch (only generate_video blocks it)', async () => {
    let attempts = 0;
    const impl: AgentQuery = () => {
      attempts += 1;
      return (async function* () {
        if (attempts === 1) {
          yield { type: 'assistant', message: { content: [{ type: 'tool_use', id: 'a', name: 'mcp__app__run_script' }, { type: 'tool_use', id: 'b', name: 'mcp__app__write_scratch' }] } };
          yield { type: 'result', subtype: 'error_during_execution', errors: ['model tpm limit exceeded, resets in 1s'] };
          return;
        }
        yield { type: 'result', subtype: 'success', result: 'ok again' };
      })();
    };
    const res = await runAgent({ ...base, queryImpl: impl, sleep: async () => {} });
    expect(res.assistantMessage).toBe('ok again');
    expect(attempts).toBe(2);
  });

  it('falls back to the last assistant text block when result is empty', async () => {
    const { impl } = makeQuery([
      { type: 'assistant', message: { content: [{ type: 'text', text: 'first' }] } },
      { type: 'assistant', message: { content: [{ type: 'text', text: 'last line' }] } },
      { type: 'result', subtype: 'success', result: '' },
    ]);
    const res = await runAgent({ ...base, queryImpl: impl });
    expect(res.assistantMessage).toBe('last line');
  });

  it('throws on a non-success result subtype', async () => {
    const { impl } = makeQuery([
      { type: 'result', subtype: 'error_max_turns', errors: ['too many turns'] },
    ]);
    await expect(runAgent({ ...base, queryImpl: impl })).rejects.toThrow(/error_max_turns.*too many turns/);
  });

  it('retries a rate-limited attempt that used no MCP tool', async () => {
    let attempt = 0;
    const impl: AgentQuery = () => {
      attempt += 1;
      return (async function* () {
        if (attempt === 1) {
          yield { type: 'result', subtype: 'error_during_execution', errors: ['model tpm limit exceeded, resets in 2s'] };
          return;
        }
        yield { type: 'result', subtype: 'success', result: 'done after retry' };
      })();
    };
    const slept: number[] = [];
    const res = await runAgent({
      ...base,
      queryImpl: impl,
      sleep: async (ms) => {
        slept.push(ms);
      },
    });
    expect(res.assistantMessage).toBe('done after retry');
    expect(slept).toEqual([4000]); // (2 + 2) * 1000
  });

  it('does NOT retry once an MCP tool has run (avoids a double generate_video)', async () => {
    let attempts = 0;
    const impl: AgentQuery = () => {
      attempts += 1;
      return (async function* () {
        yield { type: 'assistant', message: { content: [{ type: 'tool_use', name: 'mcp__app__generate_video' }] } };
        yield { type: 'result', subtype: 'error_during_execution', errors: ['model tpm limit exceeded, resets in 1s'] };
      })();
    };
    await expect(runAgent({ ...base, queryImpl: impl, sleep: async () => {} })).rejects.toThrow();
    expect(attempts).toBe(1);
  });

  it('does not retry a non rate-limit error', async () => {
    let attempts = 0;
    const impl: AgentQuery = () => {
      attempts += 1;
      return (async function* () {
        yield { type: 'result', subtype: 'error_during_execution', errors: ['boom'] };
      })();
    };
    await expect(runAgent({ ...base, queryImpl: impl, sleep: async () => {} })).rejects.toThrow(/boom/);
    expect(attempts).toBe(1);
  });
});

/** Records every observer call as `[method, ...args]` so a test can assert the exact stream mapping. */
function recorder(): { observer: AgentDebugObserver; calls: unknown[][] } {
  const calls: unknown[][] = [];
  const rec =
    (name: string) =>
    (...args: unknown[]): void => {
      calls.push([name, ...args]);
    };
  const observer: AgentDebugObserver = {
    prompt: rec('prompt'),
    session: rec('session'),
    assistant: rec('assistant'),
    thinking: rec('thinking'),
    toolCall: rec('toolCall'),
    toolResult: rec('toolResult'),
    file: rec('file'),
    step: rec('step'),
    error: rec('error'),
    usage: rec('usage'),
  };
  return { observer, calls };
}

describe('runAgent debug observer (T-913)', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  const debugCtx: ProjectContextDto = {
    ...ctx,
    project: { ...ctx.project, debug: true, stub: true },
  };

  it('reports system + user prompt, session init, thinking, paired tool calls and usage', async () => {
    const { impl } = makeQuery([
      {
        type: 'system',
        subtype: 'init',
        model: 'chang-chanh',
        cwd: '/workspace',
        tools: ['Read', 'mcp__app__generate_video'],
        skills: ['video-prompt-writing'],
        mcp_servers: [{ name: 'app', status: 'connected' }],
        permissionMode: 'dontAsk',
        claude_code_version: '2.1.0',
      },
      {
        type: 'assistant',
        message: {
          content: [
            { type: 'thinking', thinking: 'I should read the instructions first.' },
            { type: 'text', text: 'Reading.' },
            { type: 'tool_use', id: 'toolu_A', name: 'Read', input: { file_path: 'templates/t/instructions.md' } },
          ],
        },
      },
      // A user message whose content is a plain string (resume / prompt echo) must not crash.
      { type: 'user', message: { content: 'echo of the prompt' } },
      {
        type: 'user',
        message: {
          content: [
            {
              type: 'tool_result',
              tool_use_id: 'toolu_A',
              content: [{ type: 'text', text: 'line 1' }, { type: 'text', text: 'line 2' }],
            },
          ],
        },
      },
      {
        type: 'assistant',
        message: {
          content: [
            { type: 'tool_use', id: 'toolu_B', name: 'mcp__app__generate_video', input: { prompt: 'p', referenceImageIds: ['i'] } },
          ],
        },
      },
      {
        type: 'user',
        message: {
          content: [
            { type: 'tool_result', tool_use_id: 'toolu_B', content: '{"error":{"code":"TIMEOUT","message":"x"}}' },
          ],
        },
      },
      {
        type: 'result',
        subtype: 'success',
        result: 'Xong.',
        is_error: false,
        num_turns: 3,
        duration_ms: 4200,
        duration_api_ms: 3900,
        total_cost_usd: 0.0123,
        usage: { input_tokens: 100, output_tokens: 50, cache_read_input_tokens: 20, cache_creation_input_tokens: 5 },
        modelUsage: { 'chang-chanh': { inputTokens: 100, outputTokens: 50, cacheReadInputTokens: 20, cacheCreationInputTokens: 5, costUSD: 0.0123 } },
      },
    ]);
    const { observer, calls } = recorder();
    await runAgent({ ...base, ctx: debugCtx, queryImpl: impl, debug: observer });

    expect(calls[0]).toEqual(['prompt', 'sys', 'system']);
    expect(calls[1]).toEqual(['prompt', 'do the thing', 'user']);
    const names = calls.map((c) => c[0]);
    expect(names).toContain('session');
    const session = calls.find((c) => c[0] === 'session')![1] as Record<string, unknown>;
    expect(session).toMatchObject({
      model: 'chang-chanh',
      cwd: '/workspace',
      permissionMode: 'dontAsk',
      claudeCodeVersion: '2.1.0',
      stub: true,
      mcpServers: [{ name: 'app', status: 'connected' }],
    });

    expect(calls.find((c) => c[0] === 'thinking')).toEqual(['thinking', 'I should read the instructions first.']);
    expect(calls.find((c) => c[0] === 'assistant')).toEqual(['assistant', 'Reading.']);

    const toolCalls = calls.filter((c) => c[0] === 'toolCall');
    expect(toolCalls).toEqual([
      ['toolCall', 'Read', { file_path: 'templates/t/instructions.md' }, 'toolu_A'],
      ['toolCall', 'mcp__app__generate_video', { prompt: 'p', referenceImageIds: ['i'] }, 'toolu_B'],
    ]);
    const results = calls.filter((c) => c[0] === 'toolResult');
    // Block arrays are flattened to text and paired by id; the MCP JSON error is flagged.
    expect(results[0]).toEqual(['toolResult', 'Read', 'line 1\nline 2', { error: false, toolUseId: 'toolu_A' }]);
    expect(results[1]).toEqual([
      'toolResult',
      'mcp__app__generate_video',
      '{"error":{"code":"TIMEOUT","message":"x"}}',
      { error: true, toolUseId: 'toolu_B' },
    ]);

    const usage = calls.find((c) => c[0] === 'usage')![1] as Record<string, unknown>;
    expect(usage).toMatchObject({
      subtype: 'success',
      isError: false,
      numTurns: 3,
      durationMs: 4200,
      durationApiMs: 3900,
      totalCostUsd: 0.0123,
      tokens: { input: 100, output: 50, cacheRead: 20, cacheCreation: 5 },
    });
    expect((usage.modelUsage as Record<string, unknown>)['chang-chanh']).toMatchObject({ costUSD: 0.0123 });
  });

  it('reports usage (isError) and an error for a failed result', async () => {
    const { impl } = makeQuery([
      { type: 'result', subtype: 'error_max_turns', errors: ['too many'], num_turns: 20, total_cost_usd: 0.5 },
    ]);
    const { observer, calls } = recorder();
    await expect(runAgent({ ...base, ctx: debugCtx, queryImpl: impl, debug: observer })).rejects.toThrow();
    const usage = calls.find((c) => c[0] === 'usage')![1] as Record<string, unknown>;
    expect(usage).toMatchObject({ subtype: 'error_max_turns', isError: true, numTurns: 20 });
    expect(calls.some((c) => c[0] === 'error' && c[1] === 'result')).toBe(true);
  });

  it('a normal run changes nothing: no observer calls and no thinking option even if the env is set', async () => {
    vi.stubEnv('AGENT_DEBUG_THINKING', 'on');
    const { impl, calls } = makeQuery([{ type: 'result', subtype: 'success', result: 'ok' }]);
    await runAgent({ ...base, queryImpl: impl });
    const { options } = calls[0] as { options: Record<string, unknown> };
    expect(options.thinking).toBeUndefined();
  });

  it('a debug run leaves SDK options untouched unless AGENT_DEBUG_THINKING asks for thinking', async () => {
    const off = makeQuery([{ type: 'result', subtype: 'success', result: 'ok' }]);
    await runAgent({ ...base, ctx: debugCtx, queryImpl: off.impl, debug: recorder().observer });
    expect((off.calls[0] as { options: Record<string, unknown> }).options.thinking).toBeUndefined();

    vi.stubEnv('AGENT_DEBUG_THINKING', 'on');
    const on = makeQuery([{ type: 'result', subtype: 'success', result: 'ok' }]);
    await runAgent({ ...base, ctx: debugCtx, queryImpl: on.impl, debug: recorder().observer });
    expect((on.calls[0] as { options: Record<string, unknown> }).options.thinking).toEqual({
      type: 'adaptive',
      display: 'summarized',
    });
  });

  it('debugThinkingFromEnv parses off / on / a token budget', () => {
    expect(debugThinkingFromEnv(undefined)).toBeUndefined();
    expect(debugThinkingFromEnv('off')).toBeUndefined();
    expect(debugThinkingFromEnv('0')).toBeUndefined();
    expect(debugThinkingFromEnv('on')).toEqual({ type: 'adaptive', display: 'summarized' });
    expect(debugThinkingFromEnv('4096')).toEqual({ type: 'enabled', budgetTokens: 4096, display: 'summarized' });
  });

  it('toolResultText flattens strings, text/image blocks and other values', () => {
    expect(toolResultText('plain')).toBe('plain');
    expect(toolResultText([{ type: 'text', text: 'a' }, { type: 'image' }])).toBe('a\n[image]');
    expect(toolResultText(undefined)).toBe('');
    expect(toolResultText({ a: 1 })).toBe('{"a":1}');
  });
});
