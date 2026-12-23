// Error codes, AppError and the standard HTTP error body (contracts/00-glossary.md).
import { z } from 'zod';

export const ErrorCode = [
  'INVALID_PARAMS', // 400 – body/params do not match schema
  'UNAUTHORIZED', // 401 – missing/invalid X-Service-Token, or no/expired login session (T-933)
  'FORBIDDEN', // 403 – logged in but not allowed: not an admin, cross-site Origin (T-933)
  'NOT_FOUND', // 404
  'PROJECT_LOCKED', // 409 – project is not draft
  'RUN_NOT_ACTIVE', // 409 – run is not in the expected state
  'GENERATION_EXISTS', // 409 – run already has a generation
  'INSUFFICIENT_CREDIT', // 402
  'RATE_LIMITED', // 429 – with retryAfterSec
  'TEMPLATE_INVALID', // 422 – template.json invalid
  'PROVIDER_ERROR', // 502 – video model failed
  'TIMEOUT', // 504
  'INTERNAL', // 500
] as const;
export type ErrorCode = (typeof ErrorCode)[number];
export const ErrorCodeSchema = z.enum(ErrorCode);

export const ERROR_HTTP_STATUS: Readonly<Record<ErrorCode, number>> = {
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
};

/** Default Vietnamese customer-facing messages (used when no specific message is given). */
export const DEFAULT_ERROR_MESSAGES: Readonly<Record<ErrorCode, string>> = {
  INVALID_PARAMS: 'Thông tin chưa hợp lệ, vui lòng kiểm tra lại.',
  UNAUTHORIZED: 'Không có quyền truy cập.',
  FORBIDDEN: 'Bạn không có quyền truy cập.',
  NOT_FOUND: 'Không tìm thấy dữ liệu.',
  PROJECT_LOCKED: 'Video này đã được tạo, vui lòng tạo dự án mới.',
  RUN_NOT_ACTIVE: 'Lượt tạo video không còn hoạt động.',
  GENERATION_EXISTS: 'Video đã được tạo cho lượt này.',
  INSUFFICIENT_CREDIT: 'Không đủ credit để tạo video.',
  RATE_LIMITED: 'Hệ thống đang bận, vui lòng thử lại sau ít phút.',
  TEMPLATE_INVALID: 'Mẫu video chưa hợp lệ.',
  PROVIDER_ERROR: 'Tạo video không thành công, vui lòng thử lại sau.',
  TIMEOUT: 'Tạo video quá lâu, vui lòng thử lại sau.',
  INTERNAL: 'Có lỗi xảy ra, vui lòng thử lại sau.',
};

/** `{ code, message }` stored on runs/generations and returned in DTOs. */
export const ErrorInfoSchema = z.object({
  code: ErrorCodeSchema,
  message: z.string(),
});
export type ErrorInfo = z.infer<typeof ErrorInfoSchema>;

/** Standard error body for every HTTP endpoint. */
export const ErrorBodySchema = z.object({
  error: z.object({
    code: ErrorCodeSchema,
    message: z.string(),
    retryAfterSec: z.number().int().nonnegative().optional(),
    /** Optional detail list (e.g. TEMPLATE_INVALID `errors[]` from admin PUT /files). */
    errors: z.array(z.string()).optional(),
  }),
});
export type ErrorBody = z.infer<typeof ErrorBodySchema>;

export type AppErrorOptions = {
  retryAfterSec?: number;
  errors?: string[];
  cause?: unknown;
};

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly httpStatus: number;
  readonly retryAfterSec?: number;
  readonly errors?: string[];

  constructor(code: ErrorCode, message?: string, options: AppErrorOptions = {}) {
    super(
      message ?? DEFAULT_ERROR_MESSAGES[code],
      options.cause !== undefined ? { cause: options.cause } : undefined,
    );
    this.name = 'AppError';
    this.code = code;
    this.httpStatus = ERROR_HTTP_STATUS[code];
    if (options.retryAfterSec !== undefined) this.retryAfterSec = options.retryAfterSec;
    if (options.errors !== undefined) this.errors = options.errors;
  }

  toBody(): ErrorBody {
    return buildErrorBody(this.code, this.message, {
      ...(this.retryAfterSec !== undefined ? { retryAfterSec: this.retryAfterSec } : {}),
      ...(this.errors !== undefined ? { errors: this.errors } : {}),
    });
  }
}

/** instanceof check, with a structural fallback (robust to duplicated module copies / bundlers). */
export function isAppError(err: unknown): err is AppError {
  if (err instanceof AppError) return true;
  if (typeof err !== 'object' || err === null) return false;
  const e = err as { name?: unknown; code?: unknown; httpStatus?: unknown };
  return (
    e.name === 'AppError' &&
    typeof e.code === 'string' &&
    e.code in ERROR_HTTP_STATUS &&
    typeof e.httpStatus === 'number'
  );
}

export function httpStatusForCode(code: ErrorCode): number {
  return ERROR_HTTP_STATUS[code];
}

export function buildErrorBody(
  code: ErrorCode,
  message?: string,
  extra: { retryAfterSec?: number; errors?: string[] } = {},
): ErrorBody {
  const error: ErrorBody['error'] = { code, message: message ?? DEFAULT_ERROR_MESSAGES[code] };
  if (extra.retryAfterSec !== undefined) error.retryAfterSec = extra.retryAfterSec;
  if (extra.errors !== undefined) error.errors = extra.errors;
  return { error };
}

/** Rebuild an AppError from a parsed HTTP error body (e.g. internal-http client). */
export function appErrorFromBody(body: unknown, fallbackCode: ErrorCode = 'INTERNAL'): AppError {
  const parsed = ErrorBodySchema.safeParse(body);
  if (!parsed.success) return new AppError(fallbackCode);
  const { code, message, retryAfterSec, errors } = parsed.data.error;
  return new AppError(code, message, {
    ...(retryAfterSec !== undefined ? { retryAfterSec } : {}),
    ...(errors !== undefined ? { errors } : {}),
  });
}

/** Format zod issues into short "path: message" strings (for INVALID_PARAMS / TEMPLATE_INVALID). */
export function formatZodIssues(error: z.ZodError): string[] {
  return error.issues.map((i) => {
    const path = i.path.map(String).join('.');
    return path ? `${path}: ${i.message}` : i.message;
  });
}
