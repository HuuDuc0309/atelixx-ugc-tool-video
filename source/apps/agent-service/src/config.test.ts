import { ConfigError } from '@ugc/shared/agent';
import { describe, expect, it } from 'vitest';
import { createSdkRuntimeConfig, defaultScriptsConfig, loadAgentConfig, normalizeRouterBaseUrl } from './config.js';

const validEnv = {
  REDIS_URL: 'redis://localhost:6379',
  SERVICE_TOKEN: 'tok',
  API_INTERNAL_URL: 'http://localhost:4000',
  ROUTER_BASE_URL: 'http://router:20128/v1',
  ROUTER_API_KEY: 'key',
  WORK_SPACE_DIR: '/workspace',
  CLAUDE_CONFIG_DIR: '/claude-config',
  WORKER_CONCURRENCY: '2',
};

describe('loadAgentConfig', () => {
  it('parses a valid agent env', () => {
    const config = loadAgentConfig(validEnv);
    expect(config.WORKER_CONCURRENCY).toBe(2);
    expect(config.API_INTERNAL_URL).toBe('http://localhost:4000');
  });

  it('fails fast when a required var is missing', () => {
    const err = (() => {
      try {
        loadAgentConfig({ ...validEnv, API_INTERNAL_URL: '' });
        return undefined;
      } catch (e) {
        return e;
      }
    })();
    expect(err).toBeInstanceOf(ConfigError);
    expect((err as ConfigError).problems.join('\n')).toContain('API_INTERNAL_URL');
  });

  it('does not accept video-provider or storage keys (agent has none)', () => {
    // Extra env vars are ignored by the schema, but the typed config never exposes them.
    const config = loadAgentConfig({ ...validEnv, GEMINI_API_KEY: 'x', MINIO_ENDPOINT: 'minio' });
    expect('GEMINI_API_KEY' in config).toBe(false);
    expect('MINIO_ENDPOINT' in config).toBe(false);
  });
});

describe('normalizeRouterBaseUrl', () => {
  it('strips a trailing /v1 and trailing slashes', () => {
    expect(normalizeRouterBaseUrl('http://router:20128/v1')).toBe('http://router:20128');
    expect(normalizeRouterBaseUrl('http://router:20128/v1/')).toBe('http://router:20128');
    expect(normalizeRouterBaseUrl('http://router:20128')).toBe('http://router:20128');
  });
});

describe('createSdkRuntimeConfig', () => {
  it('derives SDK settings and never exposes /v1', () => {
    const runtime = createSdkRuntimeConfig(loadAgentConfig(validEnv));
    expect(runtime.routerBaseUrl).toBe('http://router:20128');
    expect(runtime.routerApiKey).toBe('key');
    expect(runtime.workSpaceDir).toBe('/workspace');
    expect(runtime.claudeConfigDir).toBe('/claude-config');
    expect(runtime.maxAttempts).toBe(3);
    expect(runtime.queryTimeoutMs).toBeGreaterThan(0);
  });

  it('derives the script sandbox settings with safe defaults and optional env overrides (T-918)', () => {
    const base = createSdkRuntimeConfig(loadAgentConfig(validEnv), {});
    expect(base.scripts?.pythonBin).toBe('python3');
    expect(base.scripts?.scratchRoot).toMatch(/agent-scratch$/);
    const custom = defaultScriptsConfig({ AGENT_PYTHON_BIN: '/usr/bin/python3.11', AGENT_SCRATCH_ROOT: '/data/scratch' });
    expect(custom).toEqual({ pythonBin: '/usr/bin/python3.11', scratchRoot: expect.stringMatching(/scratch$/) });
    expect(defaultScriptsConfig({ AGENT_PYTHON_BIN: '' }).pythonBin).toBe('python3');
  });
});
