import { afterEach, describe, expect, it, vi } from 'vitest';
import { isAppError } from '@ugc/core';
import { estimateCost, getPricePerSec, hasPricing, loadVideoPricing } from './pricing.js';

const PRICING = {
  'gemini:gemini-omni-1.1-flash-preview': { perSec: 100 },
  'higgsfield:alibaba/wan-3.0/reference-to-video': { perSec: 80 },
};

describe('pricing', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('parses VIDEO_PRICING from env', () => {
    vi.stubEnv('VIDEO_PRICING', JSON.stringify(PRICING));
    expect(loadVideoPricing()).toEqual(PRICING);
    expect(estimateCost('gemini', 'gemini-omni-1.1-flash-preview', 8)).toBe(800);
    expect(estimateCost('higgsfield', 'alibaba/wan-3.0/reference-to-video', 15)).toBe(1200);
  });

  it('treats unset/empty env as no prices', () => {
    vi.stubEnv('VIDEO_PRICING', '');
    expect(loadVideoPricing()).toEqual({});
    expect(loadVideoPricing(undefined)).toEqual({});
  });

  it('throws config error on malformed JSON or bad shape', () => {
    expect(() => loadVideoPricing('{not json')).toThrow(/not valid JSON/);
    expect(() => loadVideoPricing('{"gemini:x":{"perSec":-1}}')).toThrow(/VIDEO_PRICING invalid/);
    expect(() => loadVideoPricing('{"gemini:x":{"price":1}}')).toThrow(/VIDEO_PRICING invalid/);
  });

  it('accepts an explicit pricing object', () => {
    expect(getPricePerSec('gemini', 'gemini-omni-1.1-flash-preview', PRICING)).toBe(100);
    expect(getPricePerSec('gemini', 'other', PRICING)).toBeNull();
    expect(hasPricing('higgsfield', 'alibaba/wan-3.0/reference-to-video', PRICING)).toBe(true);
    expect(estimateCost('gemini', 'gemini-omni-1.1-flash-preview', 3, PRICING)).toBe(300);
  });

  it('model without price -> AppError INVALID_PARAMS (400)', () => {
    try {
      estimateCost('higgsfield', 'unknown-model', 5, PRICING);
      expect.unreachable();
    } catch (err) {
      expect(isAppError(err)).toBe(true);
      if (!isAppError(err)) return;
      expect(err.code).toBe('INVALID_PARAMS');
      expect(err.httpStatus).toBe(400);
      expect(err.errors?.[0]).toContain('higgsfield:unknown-model');
    }
  });

  it('rejects non-positive / non-integer duration', () => {
    expect(() => estimateCost('gemini', 'gemini-omni-1.1-flash-preview', 0, PRICING)).toThrow();
    expect(() => estimateCost('gemini', 'gemini-omni-1.1-flash-preview', 2.5, PRICING)).toThrow();
  });

  it('price 0 is a valid price', () => {
    expect(estimateCost('gemini', 'free', 5, { 'gemini:free': { perSec: 0 } })).toBe(0);
  });
});
