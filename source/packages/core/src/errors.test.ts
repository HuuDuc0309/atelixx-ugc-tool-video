import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  AppError,
  ERROR_HTTP_STATUS,
  ErrorBodySchema,
  ErrorCode,
  appErrorFromBody,
  buildErrorBody,
  formatZodIssues,
  isAppError,
} from './errors.js';

describe('errors', () => {
  it('maps every ErrorCode to the HTTP status in contract 00', () => {
    expect(ERROR_HTTP_STATUS).toEqual({
      INVALID_PARAMS: 400,
      UNAUTHORIZED: 401,
      FORBIDDEN: 403,
      NOT_FOUND: 404,
      PROJECT_LOCKED: 409,
      RUN_NOT_ACTIVE: 409,
      GENERATION_EXISTS: 409,
      INSUFFICIENT_CREDIT: 402,
      RATE_LIMITED: 429,
      TEMPLATE_INVALID: 422,
      PROVIDER_ERROR: 502,
      TIMEOUT: 504,
      INTERNAL: 500,
    });
    expect(Object.keys(ERROR_HTTP_STATUS).sort()).toEqual([...ErrorCode].sort());
  });

  it('AppError carries code, httpStatus, retryAfterSec and builds standard body', () => {
    const err = new AppError('RATE_LIMITED', 'Thử lại sau', { retryAfterSec: 30 });
    expect(err).toBeInstanceOf(Error);
    expect(isAppError(err)).toBe(true);
    expect(err.code).toBe('RATE_LIMITED');
    expect(err.httpStatus).toBe(429);
    expect(err.retryAfterSec).toBe(30);
    expect(err.toBody()).toEqual({
      error: { code: 'RATE_LIMITED', message: 'Thử lại sau', retryAfterSec: 30 },
    });
    expect(ErrorBodySchema.safeParse(err.toBody()).success).toBe(true);
  });

  it('AppError uses a Vietnamese default message and omits retryAfterSec when absent', () => {
    const err = new AppError('NOT_FOUND');
    expect(err.message.length).toBeGreaterThan(0);
    expect(err.toBody()).toEqual({ error: { code: 'NOT_FOUND', message: err.message } });
    expect('retryAfterSec' in err.toBody().error).toBe(false);
  });

  it('buildErrorBody includes errors[] for TEMPLATE_INVALID', () => {
    expect(buildErrorBody('TEMPLATE_INVALID', 'Sai', { errors: ['slug: bad'] })).toEqual({
      error: { code: 'TEMPLATE_INVALID', message: 'Sai', errors: ['slug: bad'] },
    });
  });

  it('appErrorFromBody round-trips and falls back on garbage', () => {
    const e = appErrorFromBody({ error: { code: 'GENERATION_EXISTS', message: 'x' } });
    expect(e.code).toBe('GENERATION_EXISTS');
    expect(e.httpStatus).toBe(409);
    expect(appErrorFromBody('<html>', 'PROVIDER_ERROR').code).toBe('PROVIDER_ERROR');
    expect(appErrorFromBody({ error: { code: 'NOPE', message: 'x' } }).code).toBe('INTERNAL');
  });

  it('formatZodIssues renders path: message', () => {
    const r = z.object({ a: z.object({ b: z.number() }) }).safeParse({ a: { b: 'x' } });
    expect(r.success).toBe(false);
    if (!r.success) expect(formatZodIssues(r.error)[0]).toMatch(/^a\.b: /);
  });
});
