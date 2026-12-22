// @ugc/agent-service entry: consume the `agent.run` queue and run one Claude Agent SDK
// query per project through 9router (contracts/07, 09, 11). Graceful SIGTERM/SIGINT:
// stop taking new jobs, let the in-flight job finish.
import { createLogger } from '@ugc/shared/agent';
import { fileURLToPath } from 'node:url';
import { Worker, type ConnectionOptions } from 'bullmq';
import { createSdkRuntimeConfig, defaultScriptsConfig, loadAgentConfig, type AgentServiceConfig } from './config.js';
import { createInternalClient } from './internal-client.js';
import { sweepStaleScratch } from './scratch.js';
import { createAgentRunWorker } from './worker.js';

export const PACKAGE_NAME = '@ugc/agent-service';

export { loadAgentConfig, createSdkRuntimeConfig } from './config.js';
export { createInternalClient } from './internal-client.js';
export { buildUserPrompt } from './user-prompt.js';
export { runAgent, APP_MCP_TOOLS } from './sdk.js';
export {
  createAppMcpServer,
  createAppTools,
  createAppMcp,
  APP_ALLOWED_TOOLS,
  GENERATE_VIDEO_TOOL,
  GENERATE_VOICE_TOOL,
  GET_PROJECT_CONTEXT_TOOL,
  VOICE_ALLOWED_TOOLS,
} from './mcp-tools.js';
export {
  createDebugEmitter,
  createDebugObserver,
  type DebugEmitter,
  type DebugContext,
  type DebugLimits,
} from './debug-events.js';
export { SYSTEM_PROMPT, VOICE_SYSTEM_PROMPT, buildSystemPrompt } from './prompts.js';
export { createScriptSandbox, type ScriptSandbox, type ScriptSandboxConfig } from './script-sandbox.js';
export { createToolPolicy, createPreToolUseHook } from './tool-policy.js';
export { processAgentRun, createAgentRunWorker } from './worker.js';
export type { AgentServiceConfig, SdkRuntimeConfig } from './config.js';
export type { InternalClient } from './internal-client.js';
export type { AgentMcp, RunAgent, RunAgentParams, RunAgentResult, AgentDebugObserver } from './sdk.js';
export type { AgentRunDeps, JobContext } from './worker.js';

type Signal = 'SIGTERM' | 'SIGINT';

export type BootedAgentService = {
  config: AgentServiceConfig;
  worker: Worker;
  /** Idempotent graceful shutdown: close the worker (waits for the active job). */
  close(): Promise<void>;
};

/** Boot the worker. Fails fast on invalid env before opening any connection. */
export async function main(
  env: NodeJS.ProcessEnv = process.env,
  signals: readonly Signal[] = ['SIGTERM', 'SIGINT'],
): Promise<BootedAgentService> {
  const config = loadAgentConfig(env);
  const logger = createLogger({ service: 'agent-service', ...(config.LOG_LEVEL ? { level: config.LOG_LEVEL } : {}) });

  const client = createInternalClient({
    baseUrl: config.API_INTERNAL_URL,
    serviceToken: config.SERVICE_TOKEN,
  });
  const runtime = createSdkRuntimeConfig(config, env);

  // T-918: drop scratch dirs a crashed run left behind (a live run's dir is far younger than 6 h).
  const swept = sweepStaleScratch((runtime.scripts ?? defaultScriptsConfig(env)).scratchRoot, 6 * 3600_000);
  if (swept > 0) logger.info({ swept }, 'removed stale scratch dirs');

  // BullMQ workers require maxRetriesPerRequest = null on their connection.
  const connection: ConnectionOptions = { url: config.REDIS_URL, maxRetriesPerRequest: null };
  const worker = createAgentRunWorker({
    client,
    config: runtime,
    logger,
    connection,
    concurrency: config.WORKER_CONCURRENCY,
  });

  let closing: Promise<void> | null = null;
  const close = (): Promise<void> => {
    closing ??= (async () => {
      logger.info('agent-service shutting down');
      await worker.close().catch((err: unknown) => logger.warn({ err }, 'worker close failed'));
      logger.info('agent-service stopped');
    })();
    return closing;
  };
  for (const signal of signals) {
    process.on(signal, (received) => {
      logger.info({ signal: received }, 'signal received');
      void close().finally(() => process.exit(0));
    });
  }

  logger.info({ concurrency: config.WORKER_CONCURRENCY }, 'agent-service worker started');
  return { config, worker, close };
}

// Run only when executed directly (not when imported by tests).
if (process.argv[1] && process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err: unknown) => {
    // eslint-disable-next-line no-console
    console.error('[agent-service] failed to start:', err);
    process.exit(1);
  });
}
