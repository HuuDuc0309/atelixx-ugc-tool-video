// Typed api client (contracts/04 public). Responses are validated with the zod
// schemas from @ugc/core; any failure is thrown as `ApiError` with a Vietnamese message.
//
// Usage (client components):  import { api } from '@/lib/api';  await api.listTemplates();
// With NEXT_PUBLIC_USE_MOCK=1 `api` is the in-memory mock (lib/mock) — same interface.
import {
  CreateProjectResSchema,
  GetCreditResSchema,
  GetProjectResSchema,
  ListProjectsResSchema,
  ListTemplatesResSchema,
  SubmitProjectResSchema,
  submitImageFieldName,
} from '@ugc/core';
import { ApiError, NETWORK_ERROR_MESSAGE, apiErrorFromResponse } from './api-error';
import { UNAUTHORIZED_EVENT } from './auth';
import type { ApiClient, ListProjectsParams } from './api-types';
import { API_URL, USE_MOCK } from './env';
import { createMockApi } from './mock/mock-api';

export type {
  ApiClient,
  PublicApi,
  SubmitProjectInput,
  SubmitImage,
  ListProjectsParams,
} from './api-types';
export { ApiError, isApiError, errorMessage } from './api-error';

type FetchLike = typeof fetch;

/** Structural subset of a zod schema (web does not depend on zod directly). */
type ResponseSchema<T> = {
  safeParse(
    data: unknown,
  ): { success: true; data: T } | { success: false; error: { issues: unknown } };
};

/** Build `?a=1&b=2`, skipping undefined/null/empty values. */
export function buildQuery(params: Record<string, string | number | null | undefined>): string {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '') continue;
    qs.set(k, String(v));
  }
  const s = qs.toString();
  return s ? `?${s}` : '';
}

/**
 * Resolve a URL returned by the api (e.g. `/api/projects/:id/video`, `coverUrl`) to an absolute
 * URL usable in <img>/<video>. Absolute, data: and blob: URLs are returned unchanged.
 */
export function mediaUrl(path: string | null | undefined, baseUrl: string = API_URL): string | null {
  if (!path) return null;
  if (/^(https?:|data:|blob:)/i.test(path)) return path;
  return `${baseUrl}${path.startsWith('/') ? '' : '/'}${path}`;
}

/** URL of the SSE stream for a project (`?after=` is the fallback for Last-Event-ID). */
export function projectEventsUrl(projectId: string, after?: number, baseUrl: string = API_URL): string {
  return `${baseUrl}/api/projects/${encodeURIComponent(projectId)}/events${buildQuery({
    after: after && after > 0 ? after : undefined,
  })}`;
}

export function createHttpApi(baseUrl: string = API_URL, fetchImpl?: FetchLike): ApiClient {
  const doFetch: FetchLike = fetchImpl ?? ((...args) => fetch(...args));

  async function request<T>(
    method: string,
    path: string,
    schema: ResponseSchema<T>,
    body?: unknown,
  ): Promise<T> {
    // T-933: the session is an httpOnly cookie of the api origin → always send it.
    const init: RequestInit = { method, headers: { Accept: 'application/json' }, credentials: 'include' };
    if (body instanceof FormData) {
      init.body = body;
    } else if (body !== undefined) {
      init.headers = { ...init.headers, 'Content-Type': 'application/json' };
      init.body = JSON.stringify(body);
    }

    let res: Response;
    try {
      res = await doFetch(`${baseUrl}${path}`, init);
    } catch {
      throw new ApiError('INTERNAL', NETWORK_ERROR_MESSAGE, 0);
    }

    let json: unknown = undefined;
    const text = await res.text().catch(() => '');
    if (text) {
      try {
        json = JSON.parse(text);
      } catch {
        json = undefined;
      }
    }

    if (res.status === 401 && typeof window !== 'undefined') window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
    if (!res.ok) throw apiErrorFromResponse(res.status, json);

    const parsed = schema.safeParse(json);
    if (!parsed.success) {
      console.error(`[api] unexpected response shape for ${method} ${path}`, parsed.error.issues);
      throw new ApiError('INTERNAL', 'Có lỗi xảy ra, vui lòng thử lại sau.', res.status);
    }
    return parsed.data;
  }

  const enc = encodeURIComponent;

  return {
    listTemplates: () => request('GET', '/api/templates', ListTemplatesResSchema),
    createProject: (templateSlug) =>
      request('POST', '/api/projects', CreateProjectResSchema, { templateSlug }),
    listProjects: (params: ListProjectsParams = {}) =>
      request(
        'GET',
        `/api/projects${buildQuery({ limit: params.limit, cursor: params.cursor })}`,
        ListProjectsResSchema,
      ),
    getProject: (id) => request('GET', `/api/projects/${enc(id)}`, GetProjectResSchema),
    submitProject: (id, input) => {
      const form = new FormData();
      form.set('inputValues', JSON.stringify(input.inputValues));
      if (input.note) form.set('note', input.note);
      for (const img of input.images) {
        const name = img.fileName ?? (img.file instanceof File ? img.file.name : 'image');
        form.append(submitImageFieldName(img.slot), img.file, name);
      }
      return request('POST', `/api/projects/${enc(id)}/submit`, SubmitProjectResSchema, form);
    },
    getCredit: () => request('GET', '/api/credit', GetCreditResSchema),
  };
}

/** App-wide client: mock when NEXT_PUBLIC_USE_MOCK=1, otherwise HTTP to NEXT_PUBLIC_API_URL. */
export const api: ApiClient = USE_MOCK ? createMockApi() : createHttpApi();
