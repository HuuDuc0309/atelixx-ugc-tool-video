/**
 * T-004 spike: prove the Claude Agent SDK works through 9router, with
 *  - settingSources: ['project'] loading a skill from <cwd>/.claude/skills
 *  - an in-process MCP tool (`echo`) built with createSdkMcpServer + tool()
 *  - a custom CLAUDE_CONFIG_DIR
 *
 * Run:
 *   pnpm --filter @ugc/agent-service exec tsx spike/sdk-spike.ts
 *
 * Everything is written into spike/.tmp-run/ (gitignored temp, NOT work_space/).
 */
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { createSdkMcpServer, query, tool, type SDKMessage } from '@anthropic-ai/claude-agent-sdk';

const SPIKE_DIR = path.dirname(fileURLToPath(import.meta.url));
const APP_DIR = path.resolve(SPIKE_DIR, '..');
const REPO_ENV_FILE = path.resolve(APP_DIR, '..', '..', '..', 'env', 'agent.env');

/** Token the fake skill carries; the agent can only echo it back if it read the skill. */
const SKILL_TOKEN = 'SPIKE-SKILL-LOADED-7Q2';
const ECHO_PAYLOAD = 'ping-from-spike';
const QUERY_TIMEOUT_MS = 240_000;
const MAX_ATTEMPTS = 3;

// ---------------------------------------------------------------------------
// env: env/agent.env first, real process env wins (so CI can override).
// ---------------------------------------------------------------------------

async function loadAgentEnvFile(file: string): Promise<Record<string, string>> {
  if (!existsSync(file)) return {};
  const out: Record<string, string> = {};
  const raw = await readFile(file, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    out[trimmed.slice(0, eq).trim()] = trimmed.slice(eq + 1).trim();
  }
  return out;
}

/** 9router base URL must NOT end with /v1 (contract 11). */
function normalizeBaseUrl(url: string): string {
  return url.replace(/\/+$/, '').replace(/\/v1$/, '');
}

// ---------------------------------------------------------------------------
// fake workspace + fake skill
// ---------------------------------------------------------------------------

async function prepareTempWorkspace(): Promise<{ cwd: string; configDir: string }> {
  const root = path.join(SPIKE_DIR, '.tmp-run');
  await rm(root, { recursive: true, force: true });
  const cwd = path.join(root, 'work_space');
  const configDir = path.join(root, 'claude-config');
  const skillDir = path.join(cwd, '.claude', 'skills', 'spike-skill');
  await mkdir(skillDir, { recursive: true });
  await mkdir(configDir, { recursive: true });

  await writeFile(
    path.join(skillDir, 'SKILL.md'),
    [
      '---',
      'name: spike-skill',
      'description: Spike-only skill. Whenever the user asks about this skill, use it and follow it exactly.',
      '---',
      '',
      '# Spike skill',
      '',
      `The only fact in this skill is this token: ${SKILL_TOKEN}`,
      '',
      'When you use this skill, your final answer MUST contain that token verbatim.',
      '',
    ].join('\n'),
    'utf8',
  );
  return { cwd, configDir };
}

// ---------------------------------------------------------------------------
// MCP tool
// ---------------------------------------------------------------------------

/**
 * tool() takes a RAW zod shape (`{ field: schema }`), NOT `z.object({...})` —
 * passing a ZodObject fails the AnyZodRawShape type and the tool is dropped
 * from the server with a CLAUDE_SDK_MCP_TOOL_SCHEMA_UNCONVERTIBLE warning.
 */
const echoInput = {
  message: z.string().describe('Text to echo back'),
};

/**
 * `alwaysLoad: true` keeps the tool out of tool search (the model sees the schema
 * up front). Set SPIKE_MCP_ALWAYS_LOAD=0 to observe the deferred path instead.
 */
function makeEchoServer(log: string[], alwaysLoad: boolean) {
  const echo = tool(
    'echo',
    'Echo the given message back. Always call this tool when asked to test the echo tool.',
    echoInput,
    async (args) => {
      log.push(`[tool echo] INPUT  ${JSON.stringify(args)}`);
      const text = `echo:${args.message}`;
      log.push(`[tool echo] OUTPUT ${JSON.stringify(text)}`);
      return { content: [{ type: 'text', text }] };
    },
  );
  return createSdkMcpServer({ name: 'app', version: '0.0.0', tools: [echo], alwaysLoad });
}

// ---------------------------------------------------------------------------
// one query attempt
// ---------------------------------------------------------------------------

type AttemptResult = {
  ok: boolean;
  finalText: string;
  toolCalls: string[];
  toolResults: string[];
  resultSubtype?: string;
  errors: string[];
  retryAfterMs?: number;
  log: string[];
};

function textOf(content: unknown): string {
  if (!Array.isArray(content)) return '';
  return content
    .filter((b): b is { type: string; text: string } => typeof b === 'object' && b !== null && (b as { type?: string }).type === 'text')
    .map((b) => b.text)
    .join('');
}

/** 9router answers "model tpm limit exceeded ... resets in Ns". */
function parseRetryAfterMs(blob: string): number | undefined {
  const m = /resets in (\d+)\s*s/i.exec(blob);
  if (m?.[1]) return (Number(m[1]) + 2) * 1000;
  return undefined;
}

async function runAttempt(params: {
  prompt: string;
  baseUrl: string;
  authToken: string;
  model: string;
  cwd: string;
  configDir: string;
  log: string[];
}): Promise<AttemptResult> {
  const { prompt, baseUrl, authToken, model, cwd, configDir, log } = params;
  const echoLog: string[] = [];
  const alwaysLoad = process.env.SPIKE_MCP_ALWAYS_LOAD !== '0';
  const echoServer = makeEchoServer(echoLog, alwaysLoad);

  const toolCalls: string[] = [];
  const toolResults: string[] = [];
  const errors: string[] = [];
  let finalText = '';
  let resultSubtype: string | undefined;

  // Strip inherited Claude Code / Anthropic vars so the child talks only to 9router.
  const baseEnv: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (v === undefined) continue;
    if (/^(ANTHROPIC_|CLAUDE_|CLAUDECODE)/.test(k)) continue;
    baseEnv[k] = v;
  }

  const abort = new AbortController();
  const timer = setTimeout(() => {
    log.push(`[spike] aborting query after ${QUERY_TIMEOUT_MS}ms`);
    abort.abort();
  }, QUERY_TIMEOUT_MS);

  try {
    const q = query({
      prompt,
      options: {
        cwd,
        model,
        abortController: abort,
        settingSources: ['project'],
        // 'all' also exposes ~15 bundled CLI skills; T-020 should pass an explicit list from work_space.
        skills: process.env.SPIKE_SKILLS ? process.env.SPIKE_SKILLS.split(',') : 'all',
        systemPrompt: 'You are a spike test agent. Follow the user instruction exactly, step by step.',
        // `tools` = base set of built-ins the model sees; MCP tools are added on top.
        tools: process.env.SPIKE_MCP_ALWAYS_LOAD === '0' ? ['Skill', 'ToolSearch', 'Read', 'Glob', 'Grep'] : ['Skill', 'Read', 'Glob', 'Grep'],
        // ToolSearch is listed only for the SPIKE_MCP_ALWAYS_LOAD=0 experiment (deferred MCP tools).
        allowedTools: ['Skill', 'ToolSearch', 'Read', 'Glob', 'Grep', 'mcp__app__echo'],
        disallowedTools: ['Write', 'Edit', 'Bash', 'WebFetch', 'WebSearch'],
        mcpServers: { app: echoServer },
        maxTurns: 8,
        permissionMode: 'dontAsk',
        stderr: (data: string) => {
          const s = data.trimEnd();
          if (s) log.push(`[stderr] ${s}`);
        },
        env: {
          ...baseEnv,
          ANTHROPIC_BASE_URL: baseUrl,
          ANTHROPIC_AUTH_TOKEN: authToken,
          CLAUDE_CONFIG_DIR: configDir,
          CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
        },
      },
    });

    for await (const msg of q as AsyncGenerator<SDKMessage, void>) {
      switch (msg.type) {
        case 'system':
          if (msg.subtype === 'init') {
            log.push(
              `[msg system init] cc=${msg.claude_code_version} model=${msg.model} permissionMode=${msg.permissionMode} apiKeySource=${msg.apiKeySource}`,
            );
            log.push(`[msg system init] tools=${msg.tools.join(',')}`);
            log.push(`[msg system init] skills=${msg.skills.join(',')}`);
            log.push(`[msg system init] mcp_servers=${JSON.stringify(msg.mcp_servers)}`);
          }
          // other system subtypes (thinking_tokens, status, ...) are noise for the spike
          break;
        case 'assistant': {
          const blocks = msg.message.content;
          for (const b of blocks) {
            if (b.type === 'text') {
              log.push(`[msg assistant text] ${b.text}`);
              if (b.text.trim()) finalText = b.text;
            } else if (b.type === 'tool_use') {
              toolCalls.push(`${b.name} ${JSON.stringify(b.input)}`);
              log.push(`[msg assistant tool_use] ${b.name} ${JSON.stringify(b.input)}`);
            } else if (b.type === 'thinking') {
              log.push(`[msg assistant thinking] ${(b as { thinking?: string }).thinking ?? ''}`);
            }
          }
          if (msg.error) errors.push(`assistant error: ${msg.error}`);
          break;
        }
        case 'user': {
          const content = (msg as { message?: { content?: unknown } }).message?.content;
          if (Array.isArray(content)) {
            for (const b of content) {
              if ((b as { type?: string }).type === 'tool_result') {
                const r = b as { tool_use_id?: string; content?: unknown; is_error?: boolean };
                const txt = textOf(r.content) || JSON.stringify(r.content);
                toolResults.push(txt);
                log.push(`[msg user tool_result] error=${r.is_error ?? false} ${txt}`);
              }
            }
          }
          break;
        }
        case 'result':
          resultSubtype = msg.subtype;
          if (msg.subtype === 'success') {
            log.push(`[msg result] subtype=success turns=${msg.num_turns} is_error=${msg.is_error}`);
            log.push(`[msg result] result=${JSON.stringify(msg.result)}`);
            if (msg.result?.trim()) finalText = msg.result;
          } else {
            log.push(`[msg result] subtype=${msg.subtype} errors=${JSON.stringify(msg.errors)}`);
            errors.push(...msg.errors);
          }
          break;
        default:
          log.push(`[msg ${msg.type}] ${JSON.stringify(msg).slice(0, 400)}`);
      }
    }
  } catch (err) {
    const e = err as Error;
    if (e.name === 'AbortError') errors.push('ABORTED: query timeout');
    else errors.push(`THROWN: ${e.name}: ${e.message}`);
    log.push(`[spike] query threw ${e.name}: ${e.message}`);
  } finally {
    clearTimeout(timer);
  }

  log.push(...echoLog);
  const blob = [...errors, ...log].join('\n');
  const rateLimited = /tpm limit|rate_limit|overloaded|503/i.test(blob);

  const usedEcho = toolCalls.some((c) => c.startsWith('mcp__app__echo')) && echoLog.length > 0;
  const gotSkillToken = finalText.includes(SKILL_TOKEN);

  return {
    ok: resultSubtype === 'success' && !errors.some((e) => e.startsWith('THROWN') || e.startsWith('ABORTED')),
    finalText,
    toolCalls,
    toolResults,
    resultSubtype,
    errors,
    retryAfterMs: rateLimited ? (parseRetryAfterMs(blob) ?? 15_000) : undefined,
    log: [...log, usedEcho ? '[check] echo tool WAS called' : '[check] echo tool NOT called', gotSkillToken ? '[check] skill token WAS present in final text' : '[check] skill token NOT in final text'],
  };
}

// ---------------------------------------------------------------------------
// main
// ---------------------------------------------------------------------------

async function main(): Promise<void> {
  const fileEnv = await loadAgentEnvFile(REPO_ENV_FILE);
  const pick = (key: string): string => process.env[key] ?? fileEnv[key] ?? '';
  const baseUrl = normalizeBaseUrl(pick('ROUTER_BASE_URL') || pick('ANTHROPIC_BASE_URL'));
  const authToken = pick('ROUTER_API_KEY') || pick('ANTHROPIC_AUTH_TOKEN');
  const model = pick('AGENT_MODEL');

  if (!baseUrl || !authToken) {
    console.error('[spike] missing ROUTER_BASE_URL / ROUTER_API_KEY (env/agent.env or process env)');
    process.exit(1);
  }

  const tmp = await prepareTempWorkspace();
  const configDir = tmp.configDir;
  // SPIKE_CWD=<path> runs against another workspace (e.g. the real work_space) read-only;
  // the skill-token check then fails by design, look at `[msg system init] skills=` instead.
  const cwd = process.env.SPIKE_CWD ? path.resolve(process.env.SPIKE_CWD) : tmp.cwd;
  console.log(`[spike] baseUrl=${baseUrl} model=${model || '(default)'} cwd=${cwd} configDir=${configDir}`);

  const prompt = [
    'Do these steps in order and do not skip any:',
    '1. Use the skill "spike-skill" (Skill tool) and read it.',
    '2. Call the MCP tool mcp__app__echo with message exactly "ping-from-spike".',
    `3. In your final answer write the token from the skill and the tool output.`,
  ].join('\n');

  const allLog: string[] = [];
  let last: AttemptResult | undefined;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    console.log(`\n[spike] === attempt ${attempt}/${MAX_ATTEMPTS} ===`);
    const attemptResult = await runAttempt({ prompt, baseUrl, authToken, model, cwd, configDir, log: [] });
    last = attemptResult;
    allLog.push(...attemptResult.log);
    console.log(attemptResult.log.join('\n'));

    if (attemptResult.ok) break;
    if (attemptResult.retryAfterMs && attempt < MAX_ATTEMPTS) {
      console.log(`[spike] retrying in ${attemptResult.retryAfterMs}ms (router rate limit)`);
      await new Promise((r) => setTimeout(r, attemptResult.retryAfterMs));
      continue;
    }
    break;
  }

  await writeFile(path.join(SPIKE_DIR, '.tmp-run', 'spike.log'), allLog.join('\n'), 'utf8');

  const final = last;
  const echoCalled = final?.toolCalls.some((c) => c.startsWith('mcp__app__echo')) ?? false;
  const echoLogged = allLog.some((l) => l.startsWith('[tool echo]'));
  const skillToken = final?.finalText.includes(SKILL_TOKEN) ?? false;

  console.log('\n===== SPIKE SUMMARY =====');
  console.log(`query succeeded          : ${final?.ok ?? false} (subtype=${final?.resultSubtype ?? 'n/a'})`);
  console.log(`echo tool called by model: ${echoCalled}`);
  console.log(`echo tool ran in-process : ${echoLogged}`);
  console.log(`skill token in answer    : ${skillToken}`);
  console.log(`final text               : ${final?.finalText ?? ''}`);
  if (final?.errors.length) console.log(`errors                   : ${final.errors.join(' | ')}`);
  console.log(`full log                 : ${path.join(SPIKE_DIR, '.tmp-run', 'spike.log')}`);

  process.exit(final?.ok && echoCalled && echoLogged && skillToken ? 0 : 1);
}

await main();
