// ProviderError (contracts/10-video-provider.md).
// Network/5xx/timeout -> retryable: true; 4xx/content blocked -> retryable: false.
import {
  MEDIA_RATE_LIMIT_MAX_DELAY_MS,
  MEDIA_RATE_LIMIT_MIN_DELAY_MS,
  type ProviderErrorCode,
} from '@ugc/core';

/**
 * T-921: set ONLY when the provider answered 429 to a request made BEFORE it accepted any job
 * (reference upload / submit). Nothing was created or charged, so the media worker may defer the
 * generation without spending an attempt and submit it again later. 429 on a status poll or a
 * download never carries this (the job exists and is paid; re-submitting would pay twice).
 */
export type ProviderRateLimit = { retryAfterMs: number | null };

export class ProviderError extends Error {
  /** Present = rejected by a provider rate limit before the job was accepted (see {@link ProviderRateLimit}). */
  public rateLimit?: ProviderRateLimit;

  constructor(
    message: string,
    public code: ProviderErrorCode,
    public retryable: boolean,
    options?: { cause?: unknown; rateLimit?: ProviderRateLimit },
  ) {
    super(message, options?.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = 'ProviderError';
    if (options?.rateLimit) this.rateLimit = options.rateLimit;
  }
}

/**
 * `Retry-After` header -> milliseconds, clamped to [MEDIA_RATE_LIMIT_MIN_DELAY_MS, MEDIA_RATE_LIMIT_MAX_DELAY_MS].
 * Accepts delta-seconds ("30", "1.5") or an HTTP date. Missing/invalid -> null (caller uses its default).
 */
export function parseRetryAfterMs(
  value: string | null | undefined,
  now: number = Date.now(),
): number | null {
  const text = value?.trim();
  if (!text) return null;
  let ms: number;
  if (/^\d+(\.\d+)?$/.test(text)) {
    ms = Number(text) * 1000;
  } else {
    const at = Date.parse(text);
    if (Number.isNaN(at)) return null;
    ms = at - now;
  }
  if (!Number.isFinite(ms)) return null;
  return Math.min(MEDIA_RATE_LIMIT_MAX_DELAY_MS, Math.max(MEDIA_RATE_LIMIT_MIN_DELAY_MS, Math.round(ms)));
}

/** True when the error is a provider 429 raised before the job was accepted (T-921). */
export function isPreAcceptRateLimit(err: unknown): err is ProviderError & { rateLimit: ProviderRateLimit } {
  return isProviderError(err) && err.rateLimit !== undefined;
}

/** instanceof check with a structural fallback (robust to duplicated module copies). */
export function isProviderError(err: unknown): err is ProviderError {
  if (err instanceof ProviderError) return true;
  if (typeof err !== 'object' || err === null) return false;
  const e = err as { name?: unknown; code?: unknown; retryable?: unknown };
  return (
    e.name === 'ProviderError' && typeof e.code === 'string' && typeof e.retryable === 'boolean'
  );
}

/**
 * Map an HTTP status from a provider API to a ProviderError.
 * 408/504 -> retryable TIMEOUT; 429/5xx -> retryable PROVIDER_ERROR; other 4xx -> non-retryable.
 */
export function providerErrorFromHttp(
  status: number,
  message: string,
  options?: {
    cause?: unknown;
    /**
     * true = this request was made BEFORE the provider accepted a job (upload / submit): a 429 is then
     * reported as a deferrable rate limit (`ProviderError.rateLimit`). `retryAfter` = the response's
     * `Retry-After` header value.
     */
    preAccept?: boolean;
    retryAfter?: string | null;
  },
): ProviderError {
  const base = options?.cause !== undefined ? { cause: options.cause } : {};
  if (status === 408 || status === 504) return new ProviderError(message, 'TIMEOUT', true, base);
  if (status === 429 && options?.preAccept) {
    return new ProviderError(message, 'PROVIDER_ERROR', true, {
      ...base,
      rateLimit: { retryAfterMs: parseRetryAfterMs(options.retryAfter) },
    });
  }
  if (status === 429 || status >= 500) return new ProviderError(message, 'PROVIDER_ERROR', true, base);
  return new ProviderError(message, 'PROVIDER_ERROR', false, base);
}
