// Failure type of the compose pipeline: carries the `code` that goes into the `failed` result.

export type ComposeFailureCode = 'COMPOSE_FAILED' | 'COMPOSE_INPUT_INVALID' | 'COMPOSE_TIMEOUT';

/** A deterministic failure (bad input, ffmpeg error, timeout): reported as a `failed` result, never retried. */
export class ComposeFailure extends Error {
  readonly code: ComposeFailureCode;

  constructor(code: ComposeFailureCode, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'ComposeFailure';
    this.code = code;
  }
}

export function isComposeFailure(err: unknown): err is ComposeFailure {
  return err instanceof ComposeFailure;
}

/** Transient failure (MinIO download/upload, temp I/O): BullMQ may retry the job (attempts <= 2). */
export class TransientComposeError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'TransientComposeError';
  }
}
