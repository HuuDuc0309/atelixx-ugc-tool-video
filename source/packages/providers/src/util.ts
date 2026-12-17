// Small helpers shared by adapters (poll loops) and the fake provider.
import { ProviderError } from './errors.js';

/** Sleep that rejects with a retryable TIMEOUT ProviderError when `signal` aborts. */
export function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(abortError(signal));
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(abortError(signal!));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/** Throw a retryable TIMEOUT ProviderError if `signal` is already aborted. */
export function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw abortError(signal);
}

function abortError(signal: AbortSignal): ProviderError {
  return new ProviderError('video generation aborted', 'TIMEOUT', true, { cause: signal.reason });
}
