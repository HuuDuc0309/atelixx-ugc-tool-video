// Internal HTTP client for agent-service → api (contracts/06-internal-api.md).
// Adds `X-Service-Token`, parses the standard error body back into an `AppError`.
// No Node-only deps beyond `fetch` — safe for `@ugc/shared/agent`.
import {
  AppError,
  SERVICE_TOKEN_HEADER,
  appErrorFromBody,
  isAppError,
  type ErrorCode,
} from '@ugc/core';

export type InternalHttpOptions = {
  /** api base url, e.g. `http://api:4000` (no trailing slash needed). */
  baseUrl: string;
  serviceToken: string;
  /** Per-request timeout, default 30s. */
  timeoutMs?: number;
  /** Injected for tests. */
  fetch?: typeof globalThis.fetch;
};

export type RequestOptions = {
  /** JSON body (serialized) — use for POST/PUT. */
  body?: unknown;
  /** Extra headers. */
  headers?: Record<string, string>;
  /** Abort after this many ms (overrides the client default). */
  timeoutMs?: number;
  /** Validate successful JSON using the endpoint's @ugc/core schema. */
  responseSchema?: { parse(value: unknown): unknown };
  /** Code used when the error body cannot be parsed (default INTERNAL). */
  fallbackCode?: ErrorCode;
};

export type InternalResponse<T> = {
  status: number;
  data: T;
};

export type InternalHttp = {
  /** `GET <baseUrl><path>` → parsed JSON body. */
  get<T = unknown>(path: string, options?: RequestOptions): Promise<T>;
  /** `POST <path>` with a JSON body → parsed JSON body (empty body → `undefined`). */
  post<T = unknown>(path: string, body?: unknown, options?: RequestOptions): Promise<T>;
  /** Like `post` but returns `{ status, data }` (e.g. 202 Accepted). */
  request<T = unknown>(
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    path: string,
    options?: RequestOptions,
  ): Promise<InternalResponse<T>>;
};

/** Build an internal api client bound to the service token. */
export function createInternalHttp(options: InternalHttpOptions): InternalHttp {
  const baseUrl = options.baseUrl.replace(/\/+$/, '');
  const doFetch = options.fetch ?? globalThis.fetch;
  const defaultTimeout = options.timeoutMs ?? 30_000;

  async function request<T>(
    method: string,
    path: string,
    opts: RequestOptions = {},
  ): Promise<InternalResponse<T>> {
    const url = `${baseUrl}${path.startsWith('/') ? path : `/${path}`}`;
    const headers = new Headers({ accept: 'application/json', ...opts.headers });
    headers.set(SERVICE_TOKEN_HEADER, options.serviceToken);
    // Never forward the service token to a redirected host.
    const init: RequestInit = { method, headers, redirect: 'error' };
    if (opts.body !== undefined) {
      headers.set('content-type', 'application/json');
      init.body = JSON.stringify(opts.body);
    }
    const timeoutMs = opts.timeoutMs ?? defaultTimeout;
    if (timeoutMs > 0) init.signal = AbortSignal.timeout(timeoutMs);

    let res: Response;
    let text: string;
    try {
      res = await doFetch(url, init);
      text = await res.text();
    } catch (err) {
      const aborted = (err as Error)?.name === 'AbortError' || (err as Error)?.name === 'TimeoutError';
      throw new AppError(
        aborted ? 'TIMEOUT' : 'INTERNAL',
        aborted
          ? `Gọi api quá thời gian chờ (${method} ${path}).`
          : `Không kết nối được api (${method} ${path}).`,
        { cause: err },
      );
    }

    let data = parseJson(text);

    // Any 2xx is success (200/202/204); anything else must carry the standard error body.
    if (res.status < 200 || res.status >= 300) {
      throw appErrorFromBody(data, opts.fallbackCode ?? 'INTERNAL');
    }
    if (opts.responseSchema) data = opts.responseSchema.parse(data);
    return { status: res.status, data: data as T };
  }

  return {
    async get<T>(path: string, opts?: RequestOptions) {
      return (await request<T>('GET', path, opts)).data;
    },
    async post<T>(path: string, body?: unknown, opts?: RequestOptions) {
      return (await request<T>('POST', path, { ...opts, body })).data;
    },
    request: request as InternalHttp['request'],
  };
}

function parseJson(text: string): unknown {
  if (text.trim() === '') return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** True when `err` is an api-side AppError (as opposed to a network/parse failure). */
export function isInternalAppError(err: unknown): err is AppError {
  return isAppError(err);
}
