// Typed error for every api call. `message` is always Vietnamese and safe to show to customers.
import { DEFAULT_ERROR_MESSAGES, ErrorBodySchema, type ErrorCode } from '@ugc/core';

/** Shown when the api cannot be reached at all (network down, CORS, server off). */
export const NETWORK_ERROR_MESSAGE = 'Không kết nối được máy chủ. Vui lòng thử lại.';

export class ApiError extends Error {
  readonly code: ErrorCode;
  /** HTTP status, 0 for network errors. */
  readonly status: number;
  readonly retryAfterSec?: number;
  /** Detail list (admin: TEMPLATE_INVALID errors[]). Technical — admin screens only. */
  readonly errors?: string[];

  constructor(
    code: ErrorCode,
    message: string,
    status: number,
    extra: { retryAfterSec?: number; errors?: string[] } = {},
  ) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    if (extra.retryAfterSec !== undefined) this.retryAfterSec = extra.retryAfterSec;
    if (extra.errors !== undefined) this.errors = extra.errors;
  }
}

export function isApiError(err: unknown): err is ApiError {
  return err instanceof ApiError;
}

/** Best-effort code for a non-JSON / unknown error response. */
export function codeForHttpStatus(status: number): ErrorCode {
  switch (status) {
    case 400:
      return 'INVALID_PARAMS';
    case 401:
    case 403:
      return 'UNAUTHORIZED';
    case 402:
      return 'INSUFFICIENT_CREDIT';
    case 404:
      return 'NOT_FOUND';
    case 409:
      return 'PROJECT_LOCKED';
    case 422:
      return 'TEMPLATE_INVALID';
    case 429:
      return 'RATE_LIMITED';
    case 502:
      return 'PROVIDER_ERROR';
    case 504:
      return 'TIMEOUT';
    default:
      return 'INTERNAL';
  }
}

/** Build an ApiError from an HTTP status + (maybe) standard error body `{ error: {...} }`. */
export function apiErrorFromResponse(status: number, body: unknown): ApiError {
  const parsed = ErrorBodySchema.safeParse(body);
  if (parsed.success) {
    const { code, message, retryAfterSec, errors } = parsed.data.error;
    return new ApiError(code, message || DEFAULT_ERROR_MESSAGES[code], status, {
      ...(retryAfterSec !== undefined ? { retryAfterSec } : {}),
      ...(errors !== undefined ? { errors } : {}),
    });
  }
  const code = codeForHttpStatus(status);
  return new ApiError(code, DEFAULT_ERROR_MESSAGES[code], status);
}

/** Vietnamese message for anything thrown by the api client (or other unknown errors). */
export function errorMessage(err: unknown): string {
  if (isApiError(err)) return err.message;
  return DEFAULT_ERROR_MESSAGES.INTERNAL;
}
