// agent-service config: validate env (contracts/11) and derive the SDK runtime settings.
// Only `@ugc/shared/agent` is imported here — no @ugc/db / minio / ioredis (contracts/12).
import os from 'node:os';
import path from 'node:path';
import { AgentEnvSchema, loadConfig, type AgentEnv } from '@ugc/shared/agent';
import { z } from 'zod';

export type AgentServiceConfig = AgentEnv;

/** Validate process env against the agent-service schema (fail fast with ConfigError). */
export function loadAgentConfig(env: NodeJS.ProcessEnv = process.env): AgentServiceConfig {
  return loadConfig(AgentEnvSchema, { env, service: 'agent-service' });
}

/**
 * Runtime settings the SDK wrapper (`sdk.ts`) needs. Derived from env; the per-run
 * model/maxTurns/skills come from the project context, not from here.
 */
export type SdkRuntimeConfig = {
  /** 9router base URL, guaranteed WITHOUT a trailing `/v1` (contract 11). */
  routerBaseUrl: string;
  routerApiKey: string | undefined;
  /** work_space mount (read-only); SDK reads `<cwd>/.claude/skills` from here. */
  workSpaceDir: string;
  claudeConfigDir: string | undefined;
  /** Hard wall-clock limit for the whole query (covers generate_video polling + margin). */
  queryTimeoutMs: number;
  /** Max query attempts on a router rate-limit before any MCP tool ran (see sdk.ts). */
  maxAttempts: number;
  /** T-918: script sandbox (python interpreter + scratch root). Absent → built from defaults. */
  scripts?: { pythonBin: string; scratchRoot: string };
};

/** Optional T-918 env (contracts/11): not part of the shared AgentEnv schema, all have defaults. */
const ScriptEnvSchema = z.object({
  AGENT_PYTHON_BIN: z.string().trim().min(1).optional(),
  AGENT_SCRATCH_ROOT: z.string().trim().min(1).optional(),
});

export function defaultScriptsConfig(env: NodeJS.ProcessEnv = process.env): { pythonBin: string; scratchRoot: string } {
  const parsed = ScriptEnvSchema.parse({
    AGENT_PYTHON_BIN: env.AGENT_PYTHON_BIN || undefined,
    AGENT_SCRATCH_ROOT: env.AGENT_SCRATCH_ROOT || undefined,
  });
  return {
    pythonBin: parsed.AGENT_PYTHON_BIN ?? 'python3',
    scratchRoot: path.resolve(parsed.AGENT_SCRATCH_ROOT ?? path.join(os.tmpdir(), 'agent-scratch')),
  };
}

/** 9router base URL must not end with `/v1` (contract 11); also trim trailing slashes. */
export function normalizeRouterBaseUrl(url: string): string {
  return url.replace(/\/+$/, '').replace(/\/v1$/, '');
}

/** Hard wall-clock cap of one agent query (T-920: no longer includes the video render). */
export const AGENT_QUERY_TIMEOUT_MS = 600_000;

export function createSdkRuntimeConfig(
  config: AgentServiceConfig,
  env: NodeJS.ProcessEnv = process.env,
): SdkRuntimeConfig {
  return {
    routerBaseUrl: normalizeRouterBaseUrl(config.ROUTER_BASE_URL),
    routerApiKey: config.ROUTER_API_KEY,
    workSpaceDir: config.WORK_SPACE_DIR,
    claudeConfigDir: config.CLAUDE_CONFIG_DIR,
    // T-920: the session ends right after generate_video accepts the job (no video wait any more), so
    // the hard cap only has to cover LLM turns + skill scripts: 10 minutes.
    queryTimeoutMs: AGENT_QUERY_TIMEOUT_MS,
    maxAttempts: 3,
    scripts: defaultScriptsConfig(env),
  };
}
