// Entrypoint `@ugc/shared/agent` — the only part agent-service may import.
// MUST NOT pull in @ugc/db, minio or ioredis (agent-service has no storage/redis-key access
// per contracts/12); keep this file's import graph to core + pino only.
export {
  AgentEnvSchema,
  ConfigError,
  loadConfig,
  type AgentEnv,
  type EnvSource,
  type LoadConfigOptions,
} from './config.js';
export { createLogger, type LogContext, type Logger, type LoggerOptions } from './logger.js';
export {
  createInternalHttp,
  isInternalAppError,
  type InternalHttp,
  type InternalHttpOptions,
  type InternalResponse,
  type RequestOptions,
} from './internal-http.js';
