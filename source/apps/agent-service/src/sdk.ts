// runAgent — one Claude Agent SDK query() through 9router (contracts/09-agent-mcp-tools.md,
// options proven in SDK_NOTES.md / T-004). The MCP server(s) and their tool names are
// INJECTED by the worker so T-021 can plug in the real `app` server (generate_video, …).
import {
  AGENT_DISALLOWED_TOOLS,
  MCP_SERVER_NAME,
  TOOL_GENERATE_VIDEO,
  TOOL_GENERATE_VOICE,
  TOOL_GET_PROJECT_CONTEXT,
  type DebugSessionInfo,
  type DebugUsageInfo,
  type ProjectContextDto,
} from '@ugc/core';
import type { Logger } from '@ugc/shared/agent';
import { query, type McpServerConfig, type Options } from '@anthropic-ai/claude-agent-sdk';
import type { SdkRuntimeConfig } from './config.js';
import { loadDisabledSkills, type DisabledSkills } from './skill-flags.js';
import { createPreToolUseHook, createToolPolicy, denySkillShellHook } from './tool-policy.js';
import { createStopAfterToolHook } from './stop-after-tool.js';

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
  /**
   * T-920: end the session right after `tool` returns while `isAccepted()` is true (the video job was
   * accepted; nothing is left for the model to do). T-927: a voice-over template lists both
   * `generate_voice` and `generate_video` and `isAccepted()` is true only once both are done. Wired as a
   * `PostToolUse` hook (`continue: false`) — see stop-after-tool.ts. Absent = the model runs until it stops by itself.
   */
  stopAfter?: { tool: string | readonly string[]; isAccepted: () => boolean };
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
  /** Skills to load from work_space; defaults to the template's declared skills. Disabled ones are dropped. */
  skills?: string[];
  /** T-918: this run's scratch dir (readable by Read/Glob/Grep). Absent → script tools are not wired. */
  guard?: { scratchDir?: string };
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
  /** T-920: the session was ended by the stop-after-tool hook (not by the model finishing). */
  stoppedAfterTool?: boolean;
};

export type RunAgent = (params: RunAgentParams) => Promise<RunAgentResult>;

/**
 * T-911/T-913: debug observer fed from the SDK stream. All methods are best-effort and
 * optional — normal runs pass nothing and pay nothing.
 */
export type AgentDebugObserver = {
  /** The system prompt and the user prompt the agent received. */
  prompt(input: string, role?: 'system' | 'user'): void;
  /** SDK `system/init`: model, cwd, tools, skills, MCP servers, permission mode. */
  session(info: DebugSessionInfo): void;
  assistant(text: string): void;
  /** A `thinking` block (only when the model/router emits one). */
  thinking(text: string): void;
  toolCall(name: string, input: unknown, toolUseId?: string): void;
  toolResult(name: string, output: unknown, meta?: { error?: boolean; toolUseId?: string }): void;
  file(path: string, summary: unknown): void;
  step(name: string, output?: unknown): void;
  error(name: string, output: unknown): void;
  /** SDK `result`: turns, duration, tokens, cost. */
  usage(info: DebugUsageInfo): void;
};

// --- minimal structural view of the SDK message stream (full union is huge) ----------

type AssistantBlock = {
  type: string;
  text?: string;
  thinking?: string;
  name?: string;
  input?: unknown;
  id?: string;
  tool_use_id?: string;
  content?: unknown;
  is_error?: boolean;
};
/** User-role message blocks: tool results (and, on `resume`, prior turns). */
type UserBlock = { type: string; tool_use_id?: string; content?: unknown; is_error?: boolean };
type SdkUsage = {
  input_tokens?: number;
  output_tokens?: number;
  cache_read_input_tokens?: number;
  cache_creation_input_tokens?: number;
};
type SdkModelUsage = {
  inputTokens?: number;
  outputTokens?: number;
  cacheReadInputTokens?: number;
  cacheCreationInputTokens?: number;
  costUSD?: number;
};
export type AgentSdkMessage =
  | {
      type: 'system';
      subtype?: string;
      tools?: string[];
      skills?: string[];
      model?: string;
      cwd?: string;
      mcp_servers?: { name: string; status?: string }[];
      permissionMode?: string;
      claude_code_version?: string;
    }
  | { type: 'assistant'; message: { content: AssistantBlock[] } }
  | { type: 'user'; message: { content: UserBlock[] | string } }
  | {
      type: 'result';
      subtype: string;
      result?: string;
      errors?: string[];
      is_error?: boolean;
      num_turns?: number;
      duration_ms?: number;
      duration_api_ms?: number;
      total_cost_usd?: number;
      stop_reason?: string | null;
      usage?: SdkUsage;
      modelUsage?: Record<string, SdkModelUsage>;
    }
  | { type: string };

export type AgentQuery = (params: { prompt: string; options?: Options }) => AsyncIterable<AgentSdkMessage>;

const defaultQuery: AgentQuery = (params) =>
  query(params) as unknown as AsyncIterable<AgentSdkMessage>;

const defaultSleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Names that must never reach the CLI child: service credentials and anything that smells like a
 * key/secret. The CLI has no shell tool, so this is defence in depth (the model could otherwise
 * only reach its own environment through a path the tool policy already blocks).
 */
const SENSITIVE_ENV = /(^|_)(TOKEN|SECRET|PASSWORD|PASSWD|API_?KEY|ACCESS_?KEY|PRIVATE_?KEY|CREDENTIALS?)($|_)|^(MONGO|REDIS|MINIO|GEMINI|HIGGSFIELD|TEIN|SERVICE_TOKEN|ROUTER)_/;

/** Strip inherited Anthropic/Claude vars (child talks only to the configured router) and secrets. */
export function cleanEnv(source: NodeJS.ProcessEnv = process.env): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(source)) {
    if (value === undefined) continue;
    if (/^(ANTHROPIC_|CLAUDE_|CLAUDECODE)/.test(key)) continue;
    if (SENSITIVE_ENV.test(key)) continue;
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

/** Flatten a tool_result `content` (string | text/image blocks) to plain text for the log. */
export function toolResultText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((block) => {
        const b = block as { type?: string; text?: unknown } | null;
        if (b && b.type === 'text' && typeof b.text === 'string') return b.text;
        if (b && b.type === 'image') return '[image]';
        return JSON.stringify(block);
      })
      .join('\n');
  }
  if (content === undefined || content === null) return '';
  return JSON.stringify(content);
}

/** The `app` MCP tools never throw: a failure comes back as `{ error: {...} }` JSON text. */
function mcpTextIsError(text: string): boolean {
  if (!text.startsWith('{')) return false;
  try {
    const parsed = JSON.parse(text) as { error?: unknown; ok?: unknown } | null;
    return !!parsed && typeof parsed === 'object' && parsed.error !== undefined && parsed.ok !== true;
  } catch {
    return false;
  }
}

/** SDK `result` message → the `usage` debug event payload (cost is the SDK's own estimate). */
export function toUsageInfo(result: Extract<AgentSdkMessage, { type: 'result' }>): DebugUsageInfo {
  const modelUsage: DebugUsageInfo['modelUsage'] = {};
  for (const [model, u] of Object.entries(result.modelUsage ?? {})) {
    modelUsage[model] = {
      inputTokens: u.inputTokens ?? 0,
      outputTokens: u.outputTokens ?? 0,
      cacheReadInputTokens: u.cacheReadInputTokens ?? 0,
      cacheCreationInputTokens: u.cacheCreationInputTokens ?? 0,
      costUSD: typeof u.costUSD === 'number' ? u.costUSD : null,
    };
  }
  const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  return {
    subtype: result.subtype,
    isError: result.is_error === true || result.subtype !== 'success',
    numTurns: num(result.num_turns),
    durationMs: num(result.duration_ms),
    durationApiMs: num(result.duration_api_ms),
    totalCostUsd: num(result.total_cost_usd),
    stopReason: result.stop_reason ?? null,
    tokens: {
      input: result.usage?.input_tokens ?? 0,
      output: result.usage?.output_tokens ?? 0,
      cacheRead: result.usage?.cache_read_input_tokens ?? 0,
      cacheCreation: result.usage?.cache_creation_input_tokens ?? 0,
    },
    modelUsage,
  };
}

/**
 * Debug-only thinking switch (T-913). By default the SDK options are untouched, so a debug run
 * behaves exactly like a real one and thinking shows only if the model/router emits it. Set
 * `AGENT_DEBUG_THINKING=on` (adaptive) or `=<budget tokens>` to ask for visible thinking on
 * debug runs — off by default because a router/model that rejects the param would fail the run.
 */
export function debugThinkingFromEnv(
  value: string | undefined = process.env.AGENT_DEBUG_THINKING,
): Options['thinking'] | undefined {
  const v = value?.trim().toLowerCase();
  if (!v || v === 'off' || v === '0' || v === 'false') return undefined;
  const budget = Number(v);
  if (Number.isFinite(budget) && budget > 0) {
    return { type: 'enabled', budgetTokens: Math.trunc(budget), display: 'summarized' };
  }
  return { type: 'adaptive', display: 'summarized' };
}

type AttemptOutcome = {
  ok: boolean;
  finalText: string;
  /** True once the model invoked any MCP tool — retrying after this could double-charge. */
  mcpToolUsed: boolean;
  errors: string[];
  aborted: boolean;
  /** T-920: the stop-after-tool hook ended the session. */
  stopped: boolean;
};

/**
 * Run the agent exactly once per project. Retries only on a router rate limit AND only while
 * no MCP tool has run yet (so generate_video is never issued twice → no 409 GENERATION_EXISTS).
 */
export const runAgent: RunAgent = async (params) => {
  const { ctx, config, logger, systemPrompt } = params;
  const queryImpl = params.queryImpl ?? defaultQuery;
  const sleep = params.sleep ?? defaultSleep;
  // T-937: read per run, so toggling the flag in a SKILL.md needs no restart.
  const disabledSkills = loadDisabledSkills(config.workSpaceDir, logger);
  const skills = (params.skills ?? ctx.template.skills).filter((name) => !disabledSkills.names.has(name.toLowerCase()));

  const env: Record<string, string | undefined> = {
    ...cleanEnv(),
    ANTHROPIC_BASE_URL: config.routerBaseUrl,
    ANTHROPIC_AUTH_TOKEN: config.routerApiKey,
    CLAUDE_CONFIG_DIR: config.claudeConfigDir,
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
  };

  // T-911: the master prompt input (what the agent received) + the final message, once.
  params.debug?.prompt(systemPrompt, 'system');
  params.debug?.prompt(params.prompt, 'user');
  params.debug?.step('query', { systemPromptChars: systemPrompt.length, skills });

  let lastErrors: string[] = [];
  for (let attempt = 1; attempt <= config.maxAttempts; attempt++) {
    const outcome = await runOnce({ params, queryImpl, env, skills, disabledSkills, systemPrompt });
    if (outcome.ok) {
      params.debug?.step('result', { attempts: attempt, model: ctx.agentModel });
      return {
        assistantMessage: outcome.finalText.trim(),
        agentModel: ctx.agentModel,
        ...(outcome.stopped ? { stoppedAfterTool: true } : {}),
      };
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
  disabledSkills: DisabledSkills;
  systemPrompt: string;
}): Promise<AttemptOutcome> {
  const { params, queryImpl, env, skills, disabledSkills, systemPrompt } = args;
  const { ctx, config, logger, mcp } = params;

  const abort = new AbortController();
  const onExternalAbort = (): void => abort.abort();
  if (params.signal) {
    if (params.signal.aborted) abort.abort();
    else params.signal.addEventListener('abort', onExternalAbort, { once: true });
  }
  const timer = setTimeout(() => abort.abort(), config.queryTimeoutMs);

  // T-918: single deny-by-default gate for every tool call (see tool-policy.ts).
  const policy = createToolPolicy({
    allowedTools: [...BASE_TOOLS, ...mcp.allowedTools],
    workSpaceDir: config.workSpaceDir,
    disabledSkills,
    ...(params.guard?.scratchDir ? { scratchDir: params.guard.scratchDir } : {}),
    ...(config.claudeConfigDir ? { claudeConfigDir: config.claudeConfigDir } : {}),
  });
  const toolGate = createPreToolUseHook(policy, (tool, reason) => {
    logger.warn({ tool, reason }, 'tool call denied by policy');
  });
  // T-920: end the session as soon as the video job is accepted (`continue: false` after the tool).
  let stopped = false;
  const stopAfterTool = mcp.stopAfter
    ? createStopAfterToolHook(mcp.stopAfter.tool, mcp.stopAfter.isAccepted, () => {
        stopped = true;
        logger.info({ tool: mcp.stopAfter?.tool }, 'agent session stopped after the video job was accepted');
      })
    : undefined;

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
    // T-918: ignore any MCP server declared in work_space (.mcp.json etc.); only ours exists.
    strictMcpConfig: true,
    hooks: {
      PreToolUse: [{ hooks: [toolGate], onFailure: 'block' }],
      PreSkillShellCommand: [{ hooks: [denySkillShellHook], onFailure: 'block' }],
      // A failing stop hook must not stop the session: `continue` (default) just logs and goes on.
      ...(stopAfterTool ? { PostToolUse: [{ hooks: [stopAfterTool], onFailure: 'continue' as const }] } : {}),
    },
    abortController: abort,
    stderr: (data: string) => {
      const line = data.trimEnd();
      if (line) logger.debug({ sdk: 'stderr' }, line);
    },
    env,
  };
  // T-913: only a debug run may ask for visible thinking (off unless AGENT_DEBUG_THINKING is set).
  if (params.debug) {
    const thinking = debugThinkingFromEnv();
    if (thinking) options.thinking = thinking;
  }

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
            const init = msg as Extract<AgentSdkMessage, { type: 'system' }>;
            logger.info({ tools: init.tools, skills: init.skills, model: init.model }, 'agent sdk init');
            params.debug?.session({
              model: init.model ?? null,
              cwd: init.cwd ?? null,
              tools: init.tools ?? [],
              skills: init.skills ?? [],
              mcpServers: (init.mcp_servers ?? []).map((m) => ({ name: m.name, status: m.status ?? '' })),
              permissionMode: init.permissionMode ?? null,
              claudeCodeVersion: init.claude_code_version ?? null,
              stub: ctx.project.stub === true,
            });
          }
          break;
        case 'assistant': {
          const assistant = msg as Extract<AgentSdkMessage, { type: 'assistant' }>;
          for (const block of assistant.message.content) {
            if (block.type === 'text' && block.text && block.text.trim()) {
              finalText = block.text;
              params.debug?.assistant(block.text);
            } else if (block.type === 'thinking') {
              if (block.thinking && block.thinking.trim()) params.debug?.thinking(block.thinking);
            } else if (block.type === 'redacted_thinking') {
              params.debug?.thinking('[redacted thinking]');
            } else if (block.type === 'tool_use') {
              // Only the paid tools block a retry (T-927: the voice clip costs money too); run_script /
              // write_scratch / get_project_context are idempotent.
              if (
                block.name === `mcp__${MCP_SERVER_NAME}__${TOOL_GENERATE_VIDEO}` ||
                block.name === `mcp__${MCP_SERVER_NAME}__${TOOL_GENERATE_VOICE}`
              ) {
                mcpToolUsed = true;
              }
              if (block.id) toolNames.set(block.id, block.name ?? 'tool');
              params.debug?.toolCall(block.name ?? 'tool', block.input, block.id);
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
          // Tool results arrive as user-role blocks (SDK_NOTES): pair them with the tool_use by id.
          const user = msg as Extract<AgentSdkMessage, { type: 'user' }>;
          if (!Array.isArray(user.message.content)) break;
          for (const block of user.message.content) {
            if (block.type !== 'tool_result') continue;
            const name = (block.tool_use_id && toolNames.get(block.tool_use_id)) || 'tool';
            const text = toolResultText(block.content);
            const failed = block.is_error === true || (name.startsWith('mcp__') && mcpTextIsError(text));
            params.debug?.toolResult(name, text, {
              error: failed,
              ...(block.tool_use_id ? { toolUseId: block.tool_use_id } : {}),
            });
          }
          break;
        }
        case 'result': {
          const result = msg as Extract<AgentSdkMessage, { type: 'result' }>;
          params.debug?.usage(toUsageInfo(result));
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

  return { ok, finalText, mcpToolUsed, errors, aborted, stopped };
}
