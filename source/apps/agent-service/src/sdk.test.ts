import type { ProjectContextDto } from '@ugc/core';
import { createLogger } from '@ugc/shared/agent';
import { describe, expect, it } from 'vitest';
import type { SdkRuntimeConfig } from './config.js';
import { runAgent, type AgentQuery, type AgentSdkMessage } from './sdk.js';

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
    video: { provider: 'gemini', model: 'm', params: { durationSec: 8, aspectRatio: '9:16' } },
    agent: { model: null },
    instructionsFile: 'instructions.md',
    skills: ['video-prompt-writing'],
    rules: [],
  },
  instructions: '',
  rules: [],
  referenceImages: [],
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
