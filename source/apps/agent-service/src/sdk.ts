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
  /** T-911: admin debug timeline (no-op when absent — normal runs never emit debug events). */
  debug?: AgentDebugObserver;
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

/**
 * T-911: debug observer fed from the SDK stream. All methods are best-effort and optional —
 * normal runs pass nothing and pay nothing.
 */
export type AgentDebugObserver = {
  prompt(input: string): void;
  assistant(text: string): void;
  toolCall(name: string, input: unknown): void;
  toolResult(name: string, output: unknown, error?: boolean): void;
  file(path: string, summary: unknown): void;
  step(name: string, output?: unknown): void;
  error(name: string, output: unknown): void;
};

// --- minimal structural view of the SDK message stream (full union is huge) ----------

type AssistantBlock = {
  type: string;
  text?: string;
  name?: string;
  input?: unknown;
  id?: string;
  tool_use_id?: string;
  content?: unknown;
  is_error?: boolean;
};
/** User-role message blocks: tool results (and, on `resume`, prior turns). */
type UserBlock = { type: string; tool_use_id?: string; content?: unknown; is_error?: boolean };
export type AgentSdkMessage =
  | { type: 'system'; subtype?: string; tools?: string[]; skills?: string[]; model?: string }
  | { type: 'assistant'; message: { content: AssistantBlock[] } }
  | { type: 'user'; message: { content: UserBlock[] } }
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

  // T-911: the master prompt input (what the agent received) + the final message, once.
  params.debug?.prompt(params.prompt);
  params.debug?.step('query', { systemPromptChars: systemPrompt.length, skills });

  let lastErrors: string[] = [];
  for (let attempt = 1; attempt <= config.maxAttempts; attempt++) {
    const outcome = await runOnce({ params, queryImpl, env, skills, systemPrompt });
    if (outcome.ok) {
      params.debug?.step('result', { attempts: attempt, model: ctx.agentModel });
      return { assistantMessage: outcome.finalText.trim(), agentModel: ctx.agentModel };
    }
    params.debug?.error('query', { attempt, errors: outcome.errors });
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

  // T-911: map a tool_use id → tool name so a tool_result can be labelled.
  const toolNames = new Map<string, string>();

  try {
    for await (const msg of queryImpl({ prompt: params.prompt, options })) {
      switch (msg.type) {
        case 'system':
          if ('subtype' in msg && msg.subtype === 'init') {
            logger.info(
              { tools: msg.tools, skills: msg.skills, model: msg.model },
              'agent sdk init',
            );
            params.debug?.step('init', { tools: msg.tools, skills: msg.skills, model: msg.model });
          }
          break;
        case 'assistant': {
          const assistant = msg as Extract<AgentSdkMessage, { type: 'assistant' }>;
          for (const block of assistant.message.content) {
            if (block.type === 'text' && block.text && block.text.trim()) {
              finalText = block.text;
              params.debug?.assistant(block.text);
            } else if (block.type === 'tool_use') {
              if (block.name?.startsWith('mcp__')) mcpToolUsed = true;
              if (block.id) toolNames.set(block.id, block.name ?? 'tool');
              params.debug?.toolCall(block.name ?? 'tool', block.input);
              // Read/Glob/Grep/Skill leave a file-level trace in the admin timeline.
              if (block.name && block.name !== 'Skill' && !block.name.startsWith('mcp__')) {
                const input = (block.input ?? {}) as Record<string, unknown>;
                const target =
                  (typeof input.file_path === 'string' && input.file_path) ||
                  (typeof input.path === 'string' && input.path) ||
                  (typeof input.pattern === 'string' && input.pattern) ||
                  '';
                params.debug?.file(target || block.name, { tool: block.name });
              } else if (block.name === 'Skill') {
                const input = (block.input ?? {}) as Record<string, unknown>;
                params.debug?.file(String(input.skill ?? 'skill'), { tool: 'Skill' });
              }
            }
          }
          break;
        }
        case 'user': {
          // Tool results arrive as user-role blocks (SDK_NOTES): label them with the tool name.
          const user = msg as Extract<AgentSdkMessage, { type: 'user' }>;
          for (const block of user.message.content) {
            if (block.type !== 'tool_result') continue;
            const name = (block.tool_use_id && toolNames.get(block.tool_use_id)) || 'tool';
            params.debug?.toolResult(name, block.content, block.is_error === true);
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
            params.debug?.error('result', { subtype: result.subtype, errors: result.errors });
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
    params.debug?.error('query', { name: error.name, message: error.message });
  } finally {
    clearTimeout(timer);
    if (params.signal) params.signal.removeEventListener('abort', onExternalAbort);
  }

  return { ok, finalText, mcpToolUsed, errors, aborted };
}
