import { afterEach, describe, expect, it, vi } from 'vitest';
import { isAppError } from '@ugc/core';
import {
  estimateCost,
  getPricePerSec,
  hasPricing,
  loadVideoPricing,
  parseProviderCost,
  providerCostToCredit,
} from './pricing.js';

const PRICING = {
  'gemini:gemini-omni-1.1-flash': { perSec: 0.1 },
  'higgsfield:alibaba/wan-3.0/reference-to-video': { perSec: 0.08 },
};

describe('pricing', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('parses VIDEO_PRICING from env', () => {
    vi.stubEnv('VIDEO_PRICING', JSON.stringify(PRICING));
    expect(loadVideoPricing()).toEqual(PRICING);
    expect(estimateCost('gemini', 'gemini-omni-1.1-flash', 8)).toBe(20_800);
    expect(estimateCost('higgsfield', 'alibaba/wan-3.0/reference-to-video', 15)).toBe(31_200);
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
    expect(getPricePerSec('gemini', 'gemini-omni-1.1-flash', PRICING)).toBe(0.1);
    expect(getPricePerSec('gemini', 'other', PRICING)).toBeNull();
    expect(hasPricing('higgsfield', 'alibaba/wan-3.0/reference-to-video', PRICING)).toBe(true);
    expect(estimateCost('gemini', 'gemini-omni-1.1-flash', 3, PRICING)).toBe(7800);
  });

  it('converts the USD price to credit with the given CREDIT_PER_USD', () => {
    const rapid = { 'rapidstory:happywan/video': { byResolution: { '480p': 0.0675 } } };
    expect(estimateCost('rapidstory', 'happywan/video', 15, rapid, '480p')).toBe(26_325);
    expect(estimateCost('rapidstory', 'happywan/video', 15, rapid, '480p', 25_000)).toBe(25_312.5);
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
    expect(() => estimateCost('gemini', 'gemini-omni-1.1-flash', 0, PRICING)).toThrow();
    expect(() => estimateCost('gemini', 'gemini-omni-1.1-flash', 2.5, PRICING)).toThrow();
  });

  describe('byResolution', () => {
    const MIXED = {
      'tein:magi-2': { perSec: 0.089, byResolution: { '720p': 0.048, '1080p': 0.089 } },
      'higgsfield:happy': { byResolution: { '480p': 0.05, '720p': 0.1 } },
      'gemini:old': { perSec: 0.1 },
    };

    it('uses byResolution when the resolution is listed', () => {
      expect(getPricePerSec('tein', 'magi-2', MIXED, '720p')).toBe(0.048);
      expect(estimateCost('tein', 'magi-2', 10, MIXED, '1080p')).toBe(23_140);
    });

    it('falls back to perSec for a missing or unknown resolution', () => {
      expect(getPricePerSec('tein', 'magi-2', MIXED)).toBe(0.089);
      expect(getPricePerSec('tein', 'magi-2', MIXED, null)).toBe(0.089);
      expect(getPricePerSec('tein', 'magi-2', MIXED, '480p')).toBe(0.089);
      expect(getPricePerSec('tein', 'magi-2', MIXED, 'constructor')).toBe(0.089);
    });

    it('old-style {perSec} entries ignore the resolution', () => {
      expect(estimateCost('gemini', 'old', 5, MIXED, '1080p')).toBe(13_000);
      expect(hasPricing('gemini', 'old', MIXED, '720p')).toBe(true);
    });

    it('is unpriced when neither a matching resolution nor perSec exists', () => {
      expect(hasPricing('higgsfield', 'happy', MIXED, '720p')).toBe(true);
      expect(hasPricing('higgsfield', 'happy', MIXED, '1080p')).toBe(false);
      expect(hasPricing('higgsfield', 'happy', MIXED)).toBe(false);
      expect(() => estimateCost('higgsfield', 'happy', 5, MIXED, '1080p')).toThrow('chưa sẵn sàng');
      expect(getPricePerSec('__proto__', 'x', MIXED)).toBeNull();
    });

    it('loads byResolution from env JSON and rejects an empty entry', () => {
      const loaded = loadVideoPricing(JSON.stringify(MIXED));
      expect(estimateCost('tein', 'magi-2', 2, loaded, '720p')).toBe(2496);
      expect(() => loadVideoPricing('{"tein:x":{}}')).toThrow(/VIDEO_PRICING invalid/);
    });
  });

  describe('provider cost', () => {
    it('converts USD to credit and removes float noise', () => {
      expect(providerCostToCredit({ amount: 0.2, currency: 'USD' }, 1000)).toBe(200);
      expect(providerCostToCredit({ amount: 0.07, currency: 'USD' }, 1000)).toBe(70);
      expect(providerCostToCredit({ amount: 0.0123, currency: 'USD' }, 1000)).toBe(12.3);
      expect(providerCostToCredit({ amount: 1, currency: 'USD' })).toBe(26_000);
      expect(providerCostToCredit({ amount: 0, currency: 'USD' }, 1000)).toBe(0);
    });

    it('parseProviderCost drops malformed reports', () => {
      expect(parseProviderCost({ amount: 1.5, currency: 'USD' })).toEqual({ amount: 1.5, currency: 'USD' });
      expect(parseProviderCost(null)).toBeNull();
      expect(parseProviderCost(undefined)).toBeNull();
      expect(parseProviderCost({ amount: -1, currency: 'USD' })).toBeNull();
      expect(parseProviderCost({ amount: Number.NaN, currency: 'USD' })).toBeNull();
      expect(parseProviderCost({ amount: 1, currency: 'EUR' })).toBeNull();
    });
  });

  it('price 0 is a valid price', () => {
    expect(estimateCost('gemini', 'free', 5, { 'gemini:free': { perSec: 0 } })).toBe(0);
  });
});
