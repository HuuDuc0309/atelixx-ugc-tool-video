import { describe, expect, it } from 'vitest';
import { PACKAGE_NAME, main } from './index.js';

const validEnv = {
  NODE_ENV: 'test',
  LOG_LEVEL: 'silent',
  REDIS_URL: 'redis://127.0.0.1:6379',
  SERVICE_TOKEN: 'tok',
  API_INTERNAL_URL: 'http://localhost:4000',
  ROUTER_BASE_URL: 'http://router:20128',
  ROUTER_API_KEY: 'key',
  WORK_SPACE_DIR: '/workspace',
  CLAUDE_CONFIG_DIR: '/claude-config',
};

describe('@ugc/agent-service', () => {
  it('exports the package name', () => {
    expect(PACKAGE_NAME).toBe('@ugc/agent-service');
  });

  it('boots a worker and shuts it down gracefully (no real redis needed)', async () => {
    // No signal handlers here: `main` still returns a close() that stops the worker.
    const booted = await main(validEnv, []);
    try {
      expect(booted.config.WORKER_CONCURRENCY).toBe(1);
      expect(booted.worker.name).toBe('agent.run');
    } finally {
      await booted.close();
    }
  });

  it('close() is idempotent', async () => {
    const booted = await main(validEnv, []);
    await booted.close();
    await booted.close();
  });
});
