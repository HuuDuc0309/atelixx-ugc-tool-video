// @ugc/shared — infra helpers shared by api (and the agent-safe subset via `@ugc/shared/agent`).
// config, logger, redis, storage, events, internal-http (contracts/03, 08, 11).
export const PACKAGE_NAME = '@ugc/shared';
export {
  AgentEnvSchema,
  ApiEnvSchema,
  ConfigError,
  loadConfig,
  type AgentEnv,
  type ApiEnv,
  type EnvSource,
  type LoadConfigOptions,
} from './config.js';
export { createLogger, type LogContext, type Logger, type LoggerOptions } from './logger.js';
export {
  closeRedis,
  createRedis,
  publish,
  subscribe,
  subscribeProjectEvents,
  type CreateRedisOptions,
  type RedisClient,
  type Subscription,
} from './redis.js';
export {
  createStorage,
  keys,
  type Storage,
  type StorageConfig,
  type StorageKeys,
} from './storage.js';
export { emitEvent, toRunEvent, type EmitDeps, type EmitInput } from './events.js';
export type { RunEventDoc } from '@ugc/core';
export {
  createInternalHttp,
  isInternalAppError,
  type InternalHttp,
  type InternalHttpOptions,
  type InternalResponse,
  type RequestOptions,
} from './internal-http.js';
