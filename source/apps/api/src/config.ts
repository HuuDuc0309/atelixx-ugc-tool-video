// api config (contracts/11-env-and-compose.md). Every other module receives the parsed
// config from bootstrap — nothing reads process.env on its own.
import { ApiEnvSchema, ConfigError, createLogger, loadConfig, type ApiEnv } from '@ugc/shared';

export type ApiConfig = ApiEnv;

/**
 * Validate `env` against the api contract and return the typed config.
 * @throws ConfigError listing every missing/invalid variable (names only, never values).
 */
export function loadApiConfig(env: Record<string, string | undefined> = process.env): ApiConfig {
  return loadConfig(ApiEnvSchema, { env, service: 'api' });
}

/**
 * Boot-time variant: on an invalid environment, log the offending variable names and exit(1)
 * so docker restarts us with a clear message instead of crashing later at first request.
 */
export function loadApiConfigOrExit(
  env: Record<string, string | undefined> = process.env,
  logger = createLogger({ service: 'api' }),
): ApiConfig {
  try {
    return loadApiConfig(env);
  } catch (err) {
    if (err instanceof ConfigError) {
      logger.fatal({ problems: err.problems }, 'Invalid api environment — fix env/api.env');
    } else {
      logger.fatal({ err }, 'Failed to load api config');
    }
    process.exit(1);
  }
}
