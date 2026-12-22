import { describe, expect, it } from 'vitest';
import { ConfigError } from '@ugc/shared';
import { DEFAULT_COMPOSE_TIMEOUT_MS, loadVideoServiceConfig } from './config.js';

const base = {
  REDIS_URL: 'redis://redis:6379',
  MINIO_ENDPOINT: 'minio',
  MINIO_ACCESS_KEY: 'access',
  MINIO_SECRET_KEY: 'secret',
};

describe('loadVideoServiceConfig', () => {
  it('applies the documented defaults', () => {
    const c = loadVideoServiceConfig(base);
    expect(c).toMatchObject({
      MINIO_PORT: 9000,
      MINIO_USE_SSL: false,
      MINIO_BUCKET: 'media',
      FFMPEG_BIN: 'ffmpeg',
      FFPROBE_BIN: 'ffprobe',
      COMPOSE_CONCURRENCY: 2,
      HEALTH_PORT: 3002,
      COMPOSE_TIMEOUT_MS: DEFAULT_COMPOSE_TIMEOUT_MS,
    });
  });

  it('treats empty values from an env file (`COMPOSE_TIMEOUT_MS=`) as unset', () => {
    const c = loadVideoServiceConfig({ ...base, COMPOSE_TIMEOUT_MS: '', FFMPEG_BIN: '', LOG_LEVEL: '', HEALTH_PORT: '' });
    expect(c.COMPOSE_TIMEOUT_MS).toBe(DEFAULT_COMPOSE_TIMEOUT_MS);
    expect(c.FFMPEG_BIN).toBe('ffmpeg');
    expect(c.HEALTH_PORT).toBe(3002);
    expect(c.LOG_LEVEL).toBeUndefined();
  });

  it('reads overrides and coerces numbers/booleans', () => {
    const c = loadVideoServiceConfig({ ...base, COMPOSE_CONCURRENCY: '4', COMPOSE_TIMEOUT_MS: '90000', MINIO_USE_SSL: 'true', FFMPEG_BIN: '/usr/bin/ffmpeg' });
    expect(c).toMatchObject({ COMPOSE_CONCURRENCY: 4, COMPOSE_TIMEOUT_MS: 90000, MINIO_USE_SSL: true, FFMPEG_BIN: '/usr/bin/ffmpeg' });
  });

  it('fails fast naming the missing variables', () => {
    expect(() => loadVideoServiceConfig({ REDIS_URL: 'redis://x:6379' })).toThrow(ConfigError);
    try {
      loadVideoServiceConfig({});
    } catch (err) {
      expect((err as ConfigError).problems.join('\n')).toMatch(/MINIO_ACCESS_KEY/);
      expect((err as ConfigError).problems.join('\n')).toMatch(/REDIS_URL/);
    }
  });
});
