// runAgent — one Claude Agent SDK query() through 9router (contracts/09-agent-mcp-tools.md,
// options proven in SDK_NOTES.md / T-004). The MCP server(s) and their tool names are
// INJECTED by the worker so T-021 can plug in the real `app` server (generate_video, …).
import {
  AGENT_DISALLOWED_TOOLS,
  MCP_SERVER_NAME,
  TOOL_GENERATE_VIDEO,
  TOOL_GET_PROJECT_CONTEXT,
  type ProjectContextDto,
} from '@ugc/core';
import type { Logger } from '@ugc/shared/agent';
import { query, type McpServerConfig, type Options } from '@anthropic-ai/claude-agent-sdk';
import type { SdkRuntimeConfig } from './config.js';

/** Base built-in tools the model may see. Limiting this hides ~18 default tools (Task, Cron…). */
export const BASE_TOOLS = ['Skill', 'Read', 'Glob', 'Grep'] as const;

/**
 * The two app MCP tools (contracts/09). The worker injects the matching `app` server via
 * `mcp.mcpServers`; `mcp.allowedTools` carries these same names so the SDK auto-approves them.
 */
export const APP_MCP_TOOLS = [
  `mcp__${MCP_SERVER_NAME}__${TOOL_GET_PROJECT_CONTEXT}`,
  `mcp__${MCP_SERVER_NAME}__${TOOL_GENERATE_VIDEO}`,
] as const;

/** Injected MCP wiring: the in-process servers plus the tool names to allow. */
export type AgentMcp = {
  /** e.g. `{ app: createSdkMcpServer(...) }` built by T-021 around the run's jobCtx. */
  mcpServers: Record<string, McpServerConfig>;
  /** Fully-qualified MCP tool names, e.g. `mcp__app__generate_video`. */
  allowedTools: string[];
};

export type RunAgentParams = {
  ctx: ProjectContextDto;
  config: SdkRuntimeConfig;
  logger: Logger;
  /** User prompt built from ctx (see user-prompt.ts) — the model's first message. */
  prompt: string;
  /** System prompt (T-021 supplies the full SYSTEM_PROMPT; base + extraSystemPrompt otherwise). */
  systemPrompt: string;
  /** MCP servers + allowed tool names (empty in T-020 until T-021 wires the real tools). */
  mcp: AgentMcp;
  /** Skills to load from work_space; defaults to the template's declared skills. */
  skills?: string[];
  /** Graceful-shutdown signal; aborts the query. */
  signal?: AbortSignal;
  /** Test seams. */
  queryImpl?: AgentQuery;
  sleep?: (ms: number) => Promise<void>;
};

export type RunAgentResult = {
  /** Last non-empty assistant text (the customer-facing message). */
  assistantMessage: string;
  /** Model/combo actually used (= ctx.agentModel). */
  agentModel: string;
};

export type RunAgent = (params: RunAgentParams) => Promise<RunAgentResult>;

// --- minimal structural view of the SDK message stream (full union is huge) ----------

type AssistantBlock = { type: string; text?: string; name?: string; input?: unknown };
export type AgentSdkMessage =
  | { type: 'system'; subtype?: string; tools?: string[]; skills?: string[]; model?: string }
  | { type: 'assistant'; message: { content: AssistantBlock[] } }
  | { type: 'result'; subtype: string; result?: string; errors?: string[] }
  | { type: string };

export type AgentQuery = (params: { prompt: string; options?: Options }) => AsyncIterable<AgentSdkMessage>;

const defaultQuery: AgentQuery = (params) =>
  query(params) as unknown as AsyncIterable<AgentSdkMessage>;

const defaultSleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** Strip inherited Anthropic/Claude vars so the child CLI talks only to the configured router. */
function cleanEnv(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value === undefined) continue;
    if (/^(ANTHROPIC_|CLAUDE_|CLAUDECODE)/.test(key)) continue;
    out[key] = value;
  }
  return out;
}

/** 9router answers "model tpm limit exceeded ... resets in Ns". Returns backoff ms, else undefined. */
function parseRetryAfterMs(blob: string): number | undefined {
  const match = /resets in (\d+)\s*s/i.exec(blob);
  if (match?.[1]) return (Number(match[1]) + 2) * 1000;
  return undefined;
}

function isRateLimited(blob: string): boolean {
  return /tpm limit|rate_limit|overloaded|\b503\b/i.test(blob);
}

type AttemptOutcome = {
  ok: boolean;
  finalText: string;
  /** True once the model invoked any MCP tool — retrying after this could double-charge. */
  mcpToolUsed: boolean;
  errors: string[];
  aborted: boolean;
};

/**
 * Run the agent exactly once per project. Retries only on a router rate limit AND only while
 * no MCP tool has run yet (so generate_video is never issued twice → no 409 GENERATION_EXISTS).
 */
export const runAgent: RunAgent = async (params) => {
  const { ctx, config, logger, systemPrompt } = params;
  const queryImpl = params.queryImpl ?? defaultQuery;
  const sleep = params.sleep ?? defaultSleep;
  const skills = params.skills ?? ctx.template.skills;

  const env: Record<string, string | undefined> = {
    ...cleanEnv(),
    ANTHROPIC_BASE_URL: config.routerBaseUrl,
    ANTHROPIC_AUTH_TOKEN: config.routerApiKey,
    CLAUDE_CONFIG_DIR: config.claudeConfigDir,
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
  };

  let lastErrors: string[] = [];
  for (let attempt = 1; attempt <= config.maxAttempts; attempt++) {
    const outcome = await runOnce({ params, queryImpl, env, skills, systemPrompt });
    if (outcome.ok) {
      return { assistantMessage: outcome.finalText.trim(), agentModel: ctx.agentModel };
    }
    lastErrors = outcome.errors;
    const blob = outcome.errors.join('\n');
    const retryAfter = isRateLimited(blob) ? (parseRetryAfterMs(blob) ?? 15_000) : undefined;
    // Never retry once a tool ran, once aborted (shutdown/timeout), or without rate-limit signal.
    if (outcome.aborted || outcome.mcpToolUsed || retryAfter === undefined || attempt >= config.maxAttempts) {
      break;
    }
    logger.warn({ attempt, retryAfterMs: retryAfter }, 'agent query rate-limited, retrying');
    await sleep(retryAfter);
  }

  throw new Error(`agent run failed: ${lastErrors.join('; ') || 'unknown error'}`);
};

async function runOnce(args: {
  params: RunAgentParams;
  queryImpl: AgentQuery;
  env: Record<string, string | undefined>;
  skills: string[];
  systemPrompt: string;
}): Promise<AttemptOutcome> {
  const { params, queryImpl, env, skills, systemPrompt } = args;
  const { ctx, config, logger, mcp } = params;

  const abort = new AbortController();
  const onExternalAbort = (): void => abort.abort();
  if (params.signal) {
    if (params.signal.aborted) abort.abort();
    else params.signal.addEventListener('abort', onExternalAbort, { once: true });
  }
  const timer = setTimeout(() => abort.abort(), config.queryTimeoutMs);

  const options: Options = {
    cwd: config.workSpaceDir,
    settingSources: ['project'],
    skills,
    systemPrompt,
    model: ctx.agentModel,
    maxTurns: ctx.agentConfig.maxTurns,
    permissionMode: 'dontAsk',
    tools: [...BASE_TOOLS],
    allowedTools: [...BASE_TOOLS, ...mcp.allowedTools],
    disallowedTools: [...AGENT_DISALLOWED_TOOLS],
    mcpServers: mcp.mcpServers,
    abortController: abort,
    stderr: (data: string) => {
      const line = data.trimEnd();
      if (line) logger.debug({ sdk: 'stderr' }, line);
    },
    env,
  };

  const errors: string[] = [];
  let finalText = '';
  let mcpToolUsed = false;
  let ok = false;
  let aborted = false;

  try {
    for await (const msg of queryImpl({ prompt: params.prompt, options })) {
      switch (msg.type) {
        case 'system':
          if ('subtype' in msg && msg.subtype === 'init') {
            logger.info(
              { tools: msg.tools, skills: msg.skills, model: msg.model },
              'agent sdk init',
            );
          }
          break;
        case 'assistant': {
          const assistant = msg as Extract<AgentSdkMessage, { type: 'assistant' }>;
          for (const block of assistant.message.content) {
            if (block.type === 'text' && block.text && block.text.trim()) {
              finalText = block.text;
            } else if (block.type === 'tool_use' && block.name?.startsWith('mcp__')) {
              mcpToolUsed = true;
            }
          }
          break;
        }
        case 'result': {
          const result = msg as Extract<AgentSdkMessage, { type: 'result' }>;
          if (result.subtype === 'success') {
            ok = true;
            if (result.result && result.result.trim()) finalText = result.result;
          } else {
            errors.push(`agent ${result.subtype}: ${(result.errors ?? []).join('; ')}`);
          }
          break;
        }
        default:
          break;
      }
    }
  } catch (err) {
    const error = err as Error;
    aborted = error.name === 'AbortError';
    errors.push(aborted ? 'ABORTED: query aborted (timeout or shutdown)' : `THROWN: ${error.name}: ${error.message}`);
  } finally {
    clearTimeout(timer);
    if (params.signal) params.signal.removeEventListener('abort', onExternalAbort);
  }

  return { ok, finalText, mcpToolUsed, errors, aborted };
}
