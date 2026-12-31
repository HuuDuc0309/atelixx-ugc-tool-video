// Typed api client for the admin app (contracts/05 admin + GET /api/credit). Responses are validated with the zod
// schemas from @ugc/core; any failure is thrown as `ApiError` with a Vietnamese message.
//
// Usage (client components):  import { api } from '@/lib/api';  await api.admin.listTemplates();
// With NEXT_PUBLIC_USE_MOCK=1 `api` is the in-memory mock (lib/mock) — same interface.
import {
  AddCreditResSchema,
  AdjustCreditResSchema,
  AdminApiPaths,
  CreateDebugRunResSchema,
  CreateDirResSchema,
  CreateTemplateResSchema,
  DebugEventDtoSchema,
  DebugRunStatusDtoSchema,
  DeleteFileResSchema,
  DeleteTemplateResSchema,
  FileHistoryResSchema,
  FileTreeResSchema,
  GenerationDetailDtoSchema,
  GetCreditResSchema,
  ListAdminTemplatesResSchema,
  ListCreditUsersResSchema,
  ListDebugEventsResSchema,
  ListGenerationsResSchema,
  ListLlmModelsResSchema,
  ListTemplateFilesResSchema,
  ListVideoModelsResSchema,
  ListVoicesResSchema,
  ReadFileResSchema,
  VoiceResolutionDtoSchema,
  RenameFileResSchema,
  RestoreFileResSchema,
  SlotExampleResSchema,
  WriteFileResSchema,
  type AddCreditReq,
  type AdjustCreditReq,
  type CreateDebugRunReq,
  type CreateTemplateReq,
  type DebugEventDto,
  type VoicePreviewReq,
} from '@ugc/core';
import { ApiError, NETWORK_ERROR_MESSAGE, apiErrorFromResponse } from './api-error';
import { UNAUTHORIZED_EVENT } from './auth';
import type { ApiClient, DebugRunImage, ListGenerationsParams, VoicePreviewResult } from './api-types';
import { API_URL, USE_MOCK } from './env';
import { createMockApi } from './mock/mock-api';

export type { ApiClient, AdminApi, DebugRunImage, ListGenerationsParams, VoicePreviewResult } from './api-types';
export { ApiError, isApiError, errorMessage } from './api-error';

type FetchLike = typeof fetch;

/** Structural subset of a zod schema (admin does not depend on zod directly). */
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

/** URL of a work_space image (admin GET /api/admin/files returns binary for images). */
export function adminFileUrl(path: string, baseUrl: string = API_URL): string {
  return `${baseUrl}/api/admin/files${buildQuery({ path })}`;
}

/** multipart body of POST /api/admin/debug/runs (contracts/05, T-913). */
export function debugRunForm(req: CreateDebugRunReq, images: DebugRunImage[]): FormData {
  const form = new FormData();
  form.set('templateSlug', req.templateSlug);
  form.set('inputValues', JSON.stringify(req.inputValues ?? {}));
  form.set('note', req.note ?? '');
  form.set('stub', req.stub === false ? 'false' : 'true');
  for (const image of images) {
    const name = image.fileName ?? (image.file instanceof File ? image.file.name : 'image');
    form.append(`images[${image.slot}]`, image.file, name);
  }
  return form;
}

export function createHttpApi(baseUrl: string = API_URL, fetchImpl?: FetchLike): ApiClient {
  const doFetch: FetchLike = fetchImpl ?? ((...args) => fetch(...args));

  async function request<T>(
    method: string,
    path: string,
    schema: ResponseSchema<T>,
    body?: unknown,
  ): Promise<T> {
    // T-933: the admin session is an httpOnly cookie of the api origin → always send it.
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

  /** POST /api/admin/voices/preview answers audio, not JSON: read it as a Blob (errors are the usual JSON body). */
  async function previewVoice(req: VoicePreviewReq): Promise<VoicePreviewResult> {
    let res: Response;
    try {
      res = await doFetch(`${baseUrl}${AdminApiPaths.voicePreview}`, {
        method: 'POST',
        credentials: 'include',
        headers: { Accept: 'audio/mpeg, application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify(req),
      });
    } catch {
      throw new ApiError('INTERNAL', NETWORK_ERROR_MESSAGE, 0);
    }
    if (!res.ok) {
      const json: unknown = await res.json().catch(() => undefined);
      throw apiErrorFromResponse(res.status, json);
    }
    return { blob: await res.blob(), modelId: res.headers.get('x-voice-model') };
  }

  return {
    // T-933: the admin session cannot call the customer `/api/credit`; this is the shared legacy wallet.
    getCredit: () => request('GET', '/api/admin/credit', GetCreditResSchema),

    admin: {
      listTemplates: () => request('GET', '/api/admin/templates', ListAdminTemplatesResSchema),
      createTemplate: (req: CreateTemplateReq) =>
        request('POST', '/api/admin/templates', CreateTemplateResSchema, req),
      deleteTemplate: (slug, confirmSlug) =>
        request('DELETE', `/api/admin/templates/${enc(slug)}`, DeleteTemplateResSchema, { confirmSlug }),
      listTemplateFiles: (slug) =>
        request('GET', `/api/admin/templates/${enc(slug)}/files`, ListTemplateFilesResSchema),
      readFile: (path) =>
        request('GET', `/api/admin/files${buildQuery({ path })}`, ReadFileResSchema),
      writeFile: (path, content) =>
        request('PUT', `/api/admin/files${buildQuery({ path })}`, WriteFileResSchema, { content }),
      uploadFile: (path, file, fileName) => {
        const form = new FormData();
        form.set('file', file, fileName ?? (file instanceof File ? file.name : 'file'));
        return request('PUT', `/api/admin/files${buildQuery({ path })}`, WriteFileResSchema, form);
      },
      uploadSlotExample: (slug, slotKey, file) => {
        const form = new FormData();
        form.set('file', file, file.name);
        return request('PUT', AdminApiPaths.templateSlotExample(slug, slotKey), SlotExampleResSchema, form);
      },
      deleteSlotExample: (slug, slotKey) =>
        request('DELETE', AdminApiPaths.templateSlotExample(slug, slotKey), SlotExampleResSchema),
      deleteFile: (path) =>
        request('DELETE', `/api/admin/files${buildQuery({ path })}`, DeleteFileResSchema),
      createDir: (path) =>
        request('POST', '/api/admin/files/mkdir', CreateDirResSchema, { path }),
      renamePath: (path, newPath) =>
        request('POST', '/api/admin/files/rename', RenameFileResSchema, { path, newPath }),
      fileTree: () => request('GET', '/api/admin/files/tree', FileTreeResSchema),
      fileHistory: (path) =>
        request('GET', `/api/admin/files/history${buildQuery({ path })}`, FileHistoryResSchema),
      restoreFile: (path, backupPath) =>
        request('POST', '/api/admin/files/restore', RestoreFileResSchema, { path, backupPath }),
      listLlmModels: () => request('GET', '/api/admin/llm-models', ListLlmModelsResSchema),
      listVideoModels: () => request('GET', '/api/admin/video-models', ListVideoModelsResSchema),
      listVoices: () => request('GET', AdminApiPaths.voices, ListVoicesResSchema),
      resolveVoice: (voiceId) => request('GET', AdminApiPaths.voice(voiceId), VoiceResolutionDtoSchema),
      previewVoice: (req: VoicePreviewReq) => previewVoice(req),
      listGenerations: (params: ListGenerationsParams = {}) =>
        request(
          'GET',
          `/api/admin/generations${buildQuery({ ...params })}`,
          ListGenerationsResSchema,
        ),
      getGeneration: (id) =>
        request('GET', `/api/admin/generations/${enc(id)}`, GenerationDetailDtoSchema),
      listCreditUsers: () => request('GET', '/api/admin/credit/users', ListCreditUsersResSchema),
      addCredit: (req: AddCreditReq) =>
        request('POST', '/api/admin/credit/add', AddCreditResSchema, req),
      adjustCredit: (req: AdjustCreditReq) =>
        request('POST', '/api/admin/credit/adjust', AdjustCreditResSchema, req),

      // --- debug E2E (T-911) --------------------------------------------------------
      createDebugRun: (req: CreateDebugRunReq, images?: DebugRunImage[]) =>
        request(
          'POST',
          '/api/admin/debug/runs',
          CreateDebugRunResSchema,
          images === undefined ? req : debugRunForm(req, images),
        ),
      listDebugEvents: (runId) =>
        request('GET', `/api/admin/debug/runs/${enc(runId)}/events`, ListDebugEventsResSchema),
      getDebugRun: (runId) =>
        request('GET', `/api/admin/debug/runs/${enc(runId)}`, DebugRunStatusDtoSchema),
      streamDebugRun: (runId, onEvent, onError) => {
        const source = new EventSource(`${baseUrl}/api/admin/debug/runs/${enc(runId)}/stream`, {
          withCredentials: true,
        });
        source.addEventListener('debug', (event) => {
          const data = (event as MessageEvent).data;
          if (typeof data !== 'string') return;
          try {
            const parsed = DebugEventDtoSchema.safeParse(JSON.parse(data));
            if (parsed.success) onEvent(parsed.data as DebugEventDto);
          } catch {
            // Malformed frame — ignore.
          }
        });
        if (onError) source.addEventListener('error', () => onError());
        return { close: () => source.close() };
      },
    },
  };
}

/** App-wide client: mock when NEXT_PUBLIC_USE_MOCK=1, otherwise HTTP to NEXT_PUBLIC_API_URL. */
export const api: ApiClient = USE_MOCK ? createMockApi() : createHttpApi();
