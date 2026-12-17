// ProviderError (contracts/10-video-provider.md).
// Network/5xx/timeout -> retryable: true; 4xx/content blocked -> retryable: false.
import type { ProviderErrorCode } from '@ugc/core';

export class ProviderError extends Error {
  constructor(
    message: string,
    public code: ProviderErrorCode,
    public retryable: boolean,
    options?: { cause?: unknown },
  ) {
    super(message, options?.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = 'ProviderError';
  }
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
  options?: { cause?: unknown },
): ProviderError {
  if (status === 408 || status === 504) return new ProviderError(message, 'TIMEOUT', true, options);
  if (status === 429 || status >= 500)
    return new ProviderError(message, 'PROVIDER_ERROR', true, options);
  return new ProviderError(message, 'PROVIDER_ERROR', false, options);
}
