// Config validation (no services needed).
import { describe, expect, it } from 'vitest';
import { AgentEnvSchema, ApiEnvSchema, ConfigError, loadConfig } from './config.js';

const API_OK = {
  WEB_ORIGIN: 'http://localhost:3000',
  MONGO_URL: 'mongodb://u:p@localhost:27017/ugc?authSource=admin',
  REDIS_URL: 'redis://localhost:6379',
  MINIO_ENDPOINT: 'minio',
  MINIO_PORT: '9000',
  MINIO_ACCESS_KEY: 'ak',
  MINIO_SECRET_KEY: 'sk',
  WORK_SPACE_DIR: '/workspace',
  SERVICE_TOKEN: 'tok',
  ROUTER_INTERNAL_URL: 'http://llm-router:20128',
  VIDEO_PRICING: '{"gemini:gemini-omni-1.1-flash":{"perSec":0.1}}',
};

const AGENT_OK = {
  REDIS_URL: 'redis://localhost:6379',
  SERVICE_TOKEN: 'tok',
  API_INTERNAL_URL: 'http://api:4000',
  ROUTER_BASE_URL: 'http://llm-router:20128',
  WORK_SPACE_DIR: '/workspace',
};

describe('ApiEnvSchema', () => {
  it('parses a valid env with defaults', () => {
    const env = loadConfig(ApiEnvSchema, { env: API_OK, service: 'api' });
    expect(env.API_PORT).toBe(4000);
    expect(env.MINIO_USE_SSL).toBe(false);
    expect(env.MINIO_BUCKET).toBe('media');
    expect(env.DEFAULT_CREDIT_BALANCE).toBe(100000);
    expect(env.RATE_VIDEO_CONCURRENCY).toBe(1);
    expect(env.RUN_STALE_MS).toBe(1_200_000);
    expect(env.MAX_PROMPT_CHARS).toBe(4000);
    expect(env.MAX_REF_IMAGES).toBe(6);
    expect(env.SSE_HEARTBEAT_MS).toBe(15_000);
    expect(env.VIDEO_PRICING).toEqual({ 'gemini:gemini-omni-1.1-flash': { perSec: 0.1 } });
    expect(env.VIDEO_FAKE).toBe(false);
    expect(env.GEMINI_API_KEY).toBeUndefined();
    expect(env.TEIN_API_KEY).toBeUndefined();
    expect(env.CREDIT_PER_USD).toBe(26_000);
  });

  it('parses the ElevenLabs voice settings (all optional, empty = default)', () => {
    const base = loadConfig(ApiEnvSchema, { env: API_OK });
    expect(base.ELEVENLABS_API_KEY).toBeUndefined();
    expect(base.ELEVENLABS_USD_PER_1K_CHARS).toBe(0.22);
    expect(base.ELEVENLABS_DEFAULT_MODEL).toBe('eleven_v4');
    expect(base.ELEVENLABS_MAX_RETRIES).toBe(3);
    expect(base.ELEVENLABS_LANGUAGE_CODE).toBe('vi');
    expect(base.ELEVENLABS_CONCURRENCY).toBe(2);
    expect(base.SCRIPT_MEMORY_SIZE).toBe(5);
    expect(base.SCRIPT_MEMORY_TTL_DAYS).toBe(7);
    expect(base.VOICE_GENERATE_TIMEOUT_MS).toBe(180_000);
    const blank = loadConfig(ApiEnvSchema, {
      env: { ...API_OK, ELEVENLABS_API_KEY: '', ELEVENLABS_USD_PER_1K_CHARS: '', ELEVENLABS_DEFAULT_MODEL: '', ELEVENLABS_MAX_RETRIES: '' },
    });
    expect(blank).toMatchObject({ ELEVENLABS_USD_PER_1K_CHARS: 0.22, ELEVENLABS_MAX_RETRIES: 3 });
    expect(blank.ELEVENLABS_API_KEY).toBeUndefined();
    const set = loadConfig(ApiEnvSchema, {
      env: {
        ...API_OK,
        ELEVENLABS_API_KEY: 'k',
        ELEVENLABS_USD_PER_1K_CHARS: '0.3',
        ELEVENLABS_DEFAULT_MODEL: 'eleven_flash_v2_5',
        ELEVENLABS_MAX_RETRIES: '1',
      },
    });
    expect(set).toMatchObject({
      ELEVENLABS_API_KEY: 'k',
      ELEVENLABS_USD_PER_1K_CHARS: 0.3,
      ELEVENLABS_DEFAULT_MODEL: 'eleven_flash_v2_5',
      ELEVENLABS_MAX_RETRIES: 1,
    });
    const tuned = loadConfig(ApiEnvSchema, {
      env: { ...API_OK, ELEVENLABS_LANGUAGE_CODE: 'off', ELEVENLABS_CONCURRENCY: '4', VOICE_GENERATE_TIMEOUT_MS: '60000' },
    });
    expect(tuned).toMatchObject({ ELEVENLABS_LANGUAGE_CODE: 'off', ELEVENLABS_CONCURRENCY: 4, VOICE_GENERATE_TIMEOUT_MS: 60_000 });
    expect(() => loadConfig(ApiEnvSchema, { env: { ...API_OK, ELEVENLABS_CONCURRENCY: '0' } })).toThrow(ConfigError);
    // T-934: script memory (0 = off; blank = default; bounds enforced)
    const mem = (env: Record<string, string>) => loadConfig(ApiEnvSchema, { env: { ...API_OK, ...env } });
    expect(mem({ SCRIPT_MEMORY_SIZE: '0' }).SCRIPT_MEMORY_SIZE).toBe(0);
    expect(mem({ SCRIPT_MEMORY_SIZE: '', SCRIPT_MEMORY_TTL_DAYS: '' })).toMatchObject({ SCRIPT_MEMORY_SIZE: 5, SCRIPT_MEMORY_TTL_DAYS: 7 });
    expect(mem({ SCRIPT_MEMORY_SIZE: '3', SCRIPT_MEMORY_TTL_DAYS: '30' })).toMatchObject({ SCRIPT_MEMORY_SIZE: 3, SCRIPT_MEMORY_TTL_DAYS: 30 });
    expect(() => mem({ SCRIPT_MEMORY_SIZE: '-1' })).toThrow(ConfigError);
    expect(() => mem({ SCRIPT_MEMORY_SIZE: '21' })).toThrow(ConfigError);
    expect(() => mem({ SCRIPT_MEMORY_TTL_DAYS: '0' })).toThrow(ConfigError);
    expect(() => mem({ SCRIPT_MEMORY_TTL_DAYS: '91' })).toThrow(ConfigError);
    expect(() => loadConfig(ApiEnvSchema, { env: { ...API_OK, VOICE_GENERATE_TIMEOUT_MS: '100' } })).toThrow(ConfigError);
    expect(() => loadConfig(ApiEnvSchema, { env: { ...API_OK, ELEVENLABS_USD_PER_1K_CHARS: '-1' } })).toThrow(ConfigError);
    expect(() => loadConfig(ApiEnvSchema, { env: { ...API_OK, ELEVENLABS_MAX_RETRIES: '1.5' } })).toThrow(ConfigError);
  });

  it('parses CREDIT_PER_USD and VIDEO_PRICING byResolution', () => {
    const env = loadConfig(ApiEnvSchema, {
      env: {
        ...API_OK,
        CREDIT_PER_USD: '26000',
        VIDEO_PRICING: '{"tein:magi-2":{"perSec":0.089,"byResolution":{"720p":0.048,"1080p":0.089}}}',
      },
    });
    expect(env.CREDIT_PER_USD).toBe(26_000);
    expect(env.VIDEO_PRICING['tein:magi-2']?.byResolution).toEqual({ '720p': 0.048, '1080p': 0.089 });
    expect(loadConfig(ApiEnvSchema, { env: { ...API_OK, CREDIT_PER_USD: '' } }).CREDIT_PER_USD).toBe(26_000);
    // 1 credit = 1 VND: the pre-T-955 value is refused instead of silently mis-billing.
    expect(() => loadConfig(ApiEnvSchema, { env: { ...API_OK, CREDIT_PER_USD: '1000' } })).toThrow(ConfigError);
    expect(() => loadConfig(ApiEnvSchema, { env: { ...API_OK, CREDIT_PER_USD: '0' } })).toThrow(ConfigError);
    // A VIDEO_PRICING left on the old credit scale would charge CREDIT_PER_USD times too much.
    expect(() =>
      loadConfig(ApiEnvSchema, { env: { ...API_OK, VIDEO_PRICING: '{"tein:magi-2":{"perSec":89}}' } }),
    ).toThrow(/VIDEO_PRICING\.tein:magi-2\.perSec.*USD per second/s);
    expect(() =>
      loadConfig(ApiEnvSchema, { env: { ...API_OK, VIDEO_PRICING: '{"tein:m":{}}' } }),
    ).toThrow(ConfigError);
  });

  it('parses VIDEO_LIMITS and RATE_VIDEO_GLOBAL_CONCURRENCY (T-921)', () => {
    const base = loadConfig(ApiEnvSchema, { env: API_OK });
    expect(base.VIDEO_LIMITS).toEqual({});
    expect(base.RATE_VIDEO_GLOBAL_CONCURRENCY).toBeUndefined();
    const env = loadConfig(ApiEnvSchema, {
      env: {
        ...API_OK,
        VIDEO_LIMITS: '{"tein:magi-2":{"concurrency":10,"perMin":60},"gemini:gemini-omni-1.1-flash":{"perMin":8}}',
        RATE_VIDEO_GLOBAL_CONCURRENCY: '12',
      },
    });
    expect(env.VIDEO_LIMITS['tein:magi-2']).toEqual({ concurrency: 10, perMin: 60 });
    expect(env.VIDEO_LIMITS['gemini:gemini-omni-1.1-flash']).toEqual({ perMin: 8 });
    expect(env.RATE_VIDEO_GLOBAL_CONCURRENCY).toBe(12);
    expect(loadConfig(ApiEnvSchema, { env: { ...API_OK, VIDEO_LIMITS: '', RATE_VIDEO_GLOBAL_CONCURRENCY: '' } })).toMatchObject({
      VIDEO_LIMITS: {},
    });
    expect(() => loadConfig(ApiEnvSchema, { env: { ...API_OK, VIDEO_LIMITS: '{oops' } })).toThrow(/VIDEO_LIMITS is not valid JSON/);
    expect(() => loadConfig(ApiEnvSchema, { env: { ...API_OK, VIDEO_LIMITS: '{"tein:magi-2":{}}' } })).toThrow(ConfigError);
    expect(() => loadConfig(ApiEnvSchema, { env: { ...API_OK, VIDEO_LIMITS: '{"tein:magi-2":{"concurrency":0}}' } })).toThrow(ConfigError);
    expect(() => loadConfig(ApiEnvSchema, { env: { ...API_OK, RATE_VIDEO_GLOBAL_CONCURRENCY: '0' } })).toThrow(ConfigError);
  });

  it('ADMIN_ORIGIN is optional (T-909): unset/empty = undefined, set = parsed URL, bad = ConfigError', () => {
    expect(loadConfig(ApiEnvSchema, { env: API_OK }).ADMIN_ORIGIN).toBeUndefined();
    expect(loadConfig(ApiEnvSchema, { env: { ...API_OK, ADMIN_ORIGIN: '' } }).ADMIN_ORIGIN).toBeUndefined();
    expect(
      loadConfig(ApiEnvSchema, { env: { ...API_OK, ADMIN_ORIGIN: 'http://localhost:3001' } }).ADMIN_ORIGIN,
    ).toBe('http://localhost:3001');
    expect(() => loadConfig(ApiEnvSchema, { env: { ...API_OK, ADMIN_ORIGIN: 'not a url' } })).toThrow(ConfigError);
  });

  it('coerces numbers and booleans from strings', () => {
    const env = loadConfig(ApiEnvSchema, {
      env: { ...API_OK, API_PORT: '4001', MINIO_USE_SSL: 'true', VIDEO_FAKE: '1', RATE_VIDEO_PER_MIN: '10' },
    });
    expect(env.API_PORT).toBe(4001);
    expect(env.MINIO_USE_SSL).toBe(true);
    expect(env.VIDEO_FAKE).toBe(true);
  });

  it('rejects bad VIDEO_PRICING JSON with a readable problem', () => {
    const t = () => loadConfig(ApiEnvSchema, { env: { ...API_OK, VIDEO_PRICING: '{oops' } });
    expect(t).toThrow(ConfigError);
    try {
      t();
    } catch (err) {
      expect((err as ConfigError).problems.join('\n')).toMatch(/VIDEO_PRICING is not valid JSON/);
    }
  });

  it('accepts empty-string optional keys (env file placeholders)', () => {
    const env = loadConfig(ApiEnvSchema, {
      env: { ...API_OK, GEMINI_API_KEY: '', HIGGSFIELD_API_KEY: '', TEIN_API_KEY: '', ROUTER_API_KEY: '' },
    });
    expect(env.GEMINI_API_KEY).toBeUndefined();
  });

  it('rejects a non-numeric port', () => {
    expect(() => loadConfig(ApiEnvSchema, { env: { ...API_OK, MINIO_PORT: 'abc' } })).toThrow(ConfigError);
  });
});

describe('AgentEnvSchema', () => {
  it('parses a valid env with defaults', () => {
    const env = loadConfig(AgentEnvSchema, { env: AGENT_OK, service: 'agent-service' });
    expect(env.WORKER_CONCURRENCY).toBe(1);
    expect(env.MONGO_URL).toBeUndefined();
    expect(env.AGENT_MODEL).toBeUndefined();
    expect(env.CLAUDE_CONFIG_DIR).toBeUndefined();
  });

  it('has no MINIO_*, GEMINI_*, HIGGSFIELD_* keys (contract 11)', () => {
    const keys = Object.keys(AgentEnvSchema.shape);
    expect(keys.some((k) => k.startsWith('MINIO_'))).toBe(false);
    expect(keys.some((k) => k.startsWith('GEMINI_'))).toBe(false);
    expect(keys.some((k) => k.startsWith('HIGGSFIELD_'))).toBe(false);
    expect(keys.some((k) => k.startsWith('VERTEX_'))).toBe(false);
  });
});

describe('loadConfig error reporting', () => {
  it('lists every missing variable in one error', () => {
    try {
      loadConfig(ApiEnvSchema, { env: { NODE_ENV: 'development', SERVICE_TOKEN: 't' }, service: 'api' });
      expect.unreachable();
    } catch (err) {
      const msg = (err as ConfigError).message;
      for (const v of ['WEB_ORIGIN', 'MONGO_URL', 'REDIS_URL', 'MINIO_ACCESS_KEY']) {
        expect(msg).toContain(v);
      }
      expect(msg).toMatch(/api/);
    }
  });
});

describe('ApiEnvSchema: Google sign-in settings (T-933)', () => {
  const SECRET = 'x'.repeat(40);
  const PROD = {
    ...API_OK,
    NODE_ENV: 'production',
    SESSION_SECRET: SECRET,
    GOOGLE_CLIENT_ID: 'id',
    GOOGLE_CLIENT_SECRET: 'secret',
    GOOGLE_CALLBACK_URL: 'https://api.example.com/api/auth/google/callback',
  };

  it('has safe defaults in development and nothing mandatory', () => {
    const env = loadConfig(ApiEnvSchema, { env: API_OK });
    expect(env.AUTH_REQUIRED).toBe(true);
    expect(env.COOKIE_SECURE).toBe(false);
    expect(env.SESSION_TTL_DAYS).toBe(14);
    expect(env.NEW_USER_CREDIT).toBe(5000);
    expect(env.ADMIN_EMAILS).toEqual([]);
    expect(env.SESSION_SECRET).toBeUndefined();
    expect(env.GOOGLE_CLIENT_ID).toBeUndefined();
    expect(env.FRONTEND_URL).toBeUndefined();
  });

  it('parses ADMIN_EMAILS (lower-cased, unique) and treats empty values as unset', () => {
    const env = loadConfig(ApiEnvSchema, {
      env: { ...API_OK, ADMIN_EMAILS: 'Thien@Example.com, duc@example.com ,thien@example.com', SESSION_TTL_DAYS: '', NEW_USER_CREDIT: '', GOOGLE_CLIENT_ID: '' },
    });
    expect(env.ADMIN_EMAILS).toEqual(['thien@example.com', 'duc@example.com']);
    expect(env.SESSION_TTL_DAYS).toBe(14);
    expect(env.GOOGLE_CLIENT_ID).toBeUndefined();
    expect(() => loadConfig(ApiEnvSchema, { env: { ...API_OK, ADMIN_EMAILS: 'not-an-email' } })).toThrow(/ADMIN_EMAILS/);
  });

  it('rejects a SESSION_SECRET shorter than 32 characters, without echoing it', () => {
    try {
      loadConfig(ApiEnvSchema, { env: { ...API_OK, SESSION_SECRET: 'short-secret-value' } });
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(ConfigError);
      const text = (err as ConfigError).problems.join('\n');
      expect(text).toContain('SESSION_SECRET');
      expect(text).not.toContain('short-secret-value');
    }
  });

  it('production accepts a complete configuration', () => {
    const env = loadConfig(ApiEnvSchema, { env: { ...PROD, COOKIE_SECURE: 'true', ADMIN_EMAILS: 'a@b.co' } });
    expect(env.COOKIE_SECURE).toBe(true);
    expect(env.AUTH_REQUIRED).toBe(true);
  });

  it.each(['SESSION_SECRET', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_CALLBACK_URL'])(
    'production fails clearly when %s is missing',
    (name) => {
      const env: Record<string, string> = { ...PROD };
      delete env[name];
      expect(() => loadConfig(ApiEnvSchema, { env })).toThrow(new RegExp(`${name} is required`));
    },
  );

  it('production refuses AUTH_REQUIRED=false; development allows it', () => {
    expect(() => loadConfig(ApiEnvSchema, { env: { ...PROD, AUTH_REQUIRED: 'false' } })).toThrow(/AUTH_REQUIRED/);
    expect(loadConfig(ApiEnvSchema, { env: { ...API_OK, AUTH_REQUIRED: 'false' } }).AUTH_REQUIRED).toBe(false);
  });
});
