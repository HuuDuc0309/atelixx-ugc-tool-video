// agent-service config: validate env (contracts/11) and derive the SDK runtime settings.
// Only `@ugc/shared/agent` is imported here — no @ugc/db / minio / ioredis (contracts/12).
import { MEDIA_JOB_TIMEOUT_MS } from '@ugc/core';
import { AgentEnvSchema, loadConfig, type AgentEnv } from '@ugc/shared/agent';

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
};

/** 9router base URL must not end with `/v1` (contract 11); also trim trailing slashes. */
export function normalizeRouterBaseUrl(url: string): string {
  return url.replace(/\/+$/, '').replace(/\/v1$/, '');
}

export function createSdkRuntimeConfig(config: AgentServiceConfig): SdkRuntimeConfig {
  return {
    routerBaseUrl: normalizeRouterBaseUrl(config.ROUTER_BASE_URL),
    routerApiKey: config.ROUTER_API_KEY,
    workSpaceDir: config.WORK_SPACE_DIR,
    claudeConfigDir: config.CLAUDE_CONFIG_DIR,
    // generate_video may poll up to MEDIA_JOB_TIMEOUT_MS; give the query a 2-minute margin on top.
    queryTimeoutMs: MEDIA_JOB_TIMEOUT_MS + 120_000,
    maxAttempts: 3,
  };
}
