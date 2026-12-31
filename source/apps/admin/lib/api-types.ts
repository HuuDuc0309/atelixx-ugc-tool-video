// ApiClient interface for the admin app — implemented by the HTTP client (lib/api.ts) and the mock (lib/mock).
// Only the endpoints admin uses (contracts/05) plus `GET /api/credit` for the balance.
import type {
  AddCreditReq,
  AddCreditRes,
  AdjustCreditReq,
  AdjustCreditRes,
  ListCreditUsersRes,
  CreateDebugRunReq,
  CreateDebugRunRes,
  CreateDirRes,
  CreateTemplateReq,
  CreateTemplateRes,
  DebugEventDto,
  DebugRunStatusDto,
  DeleteFileRes,
  DeleteTemplateRes,
  FileHistoryRes,
  FileTreeRes,
  GenerationDetailDto,
  GetCreditRes,
  ListAdminTemplatesRes,
  ListDebugEventsRes,
  ListGenerationsRes,
  ListLlmModelsRes,
  ListTemplateFilesRes,
  ListVideoModelsRes,
  ListVoicesRes,
  VoicePreviewReq,
  VoiceResolutionDto,
  ReadFileRes,
  SlotExampleRes,
  RenameFileRes,
  RestoreFileRes,
  WriteFileRes,
} from '@ugc/core';

/** One reference image picked on the debug screen (multipart `images[<slot>]`, T-913). */
export type DebugRunImage = { slot: string; file: Blob; fileName?: string };

/** Result of the voice preview: the audio and the model that really spoke (response header), for the editor. */
export type VoicePreviewResult = { blob: Blob; modelId: string | null };

export type ListGenerationsParams = {
  templateSlug?: string;
  model?: string;
  agentModel?: string;
  status?: 'queued' | 'running' | 'succeeded' | 'failed';
  limit?: number;
  cursor?: string | null;
};

export interface AdminApi {
  /** GET /api/admin/templates */
  listTemplates(): Promise<ListAdminTemplatesRes>;
  /** POST /api/admin/templates */
  createTemplate(req: CreateTemplateReq): Promise<CreateTemplateRes>;
  /** DELETE /api/admin/templates/:slug (T-916) — `confirmSlug` must equal `slug`; 409 while a video of it is running. */
  deleteTemplate(slug: string, confirmSlug: string): Promise<DeleteTemplateRes>;
  /** GET /api/admin/templates/:slug/files */
  listTemplateFiles(slug: string): Promise<ListTemplateFilesRes>;
  /** GET /api/admin/files?path= (text files) */
  readFile(path: string): Promise<ReadFileRes>;
  /** PUT /api/admin/files?path= with `{ content }` (422 TEMPLATE_INVALID → ApiError.errors) */
  writeFile(path: string, content: string): Promise<WriteFileRes>;
  /** PUT /api/admin/files?path= multipart `file` (cover images) */
  uploadFile(path: string, file: Blob, fileName?: string): Promise<WriteFileRes>;
  /** PUT /api/admin/templates/:slug/slots/:slotKey/example (T-936, multipart `file`). */
  uploadSlotExample(slug: string, slotKey: string, file: File): Promise<SlotExampleRes>;
  /** DELETE /api/admin/templates/:slug/slots/:slotKey/example (T-936). */
  deleteSlotExample(slug: string, slotKey: string): Promise<SlotExampleRes>;
  /** DELETE /api/admin/files?path= (file or empty folder) */
  deleteFile(path: string): Promise<DeleteFileRes>;
  /** POST /api/admin/files/mkdir (T-905) */
  createDir(path: string): Promise<CreateDirRes>;
  /** POST /api/admin/files/rename (T-905, file or folder) */
  renamePath(path: string, newPath: string): Promise<RenameFileRes>;
  /** GET /api/admin/files/tree */
  fileTree(): Promise<FileTreeRes>;
  /** GET /api/admin/files/history?path= */
  fileHistory(path: string): Promise<FileHistoryRes>;
  /** POST /api/admin/files/restore */
  restoreFile(path: string, backupPath: string): Promise<RestoreFileRes>;
  /** GET /api/admin/llm-models */
  listLlmModels(): Promise<ListLlmModelsRes>;
  /** GET /api/admin/video-models */
  listVideoModels(): Promise<ListVideoModelsRes>;
  /** GET /api/admin/voices (T-922) — ElevenLabs voices; an unconfigured key comes back as an ApiError (PROVIDER_ERROR). */
  listVoices(): Promise<ListVoicesRes>;
  /** GET /api/admin/voices/:voiceId (T-928) — the model to auto-fill for a voice (+ its saved settings). */
  resolveVoice(voiceId: string): Promise<VoiceResolutionDto>;
  /**
   * POST /api/admin/voices/preview (T-928, "Nghe thử đúng cấu hình") — a short clip made through the SAME path as a
   * real one (model order, language, only the overridden settings). Billed by ElevenLabs and rate limited.
   */
  previewVoice(req: VoicePreviewReq): Promise<VoicePreviewResult>;
  /** GET /api/admin/generations */
  listGenerations(params?: ListGenerationsParams): Promise<ListGenerationsRes>;
  /** GET /api/admin/generations/:id */
  getGeneration(id: string): Promise<GenerationDetailDto>;
  /** GET /api/admin/credit/users */
  listCreditUsers(): Promise<ListCreditUsersRes>;
  /** POST /api/admin/credit/add */
  addCredit(req: AddCreditReq): Promise<AddCreditRes>;
  /** POST /api/admin/credit/adjust */
  adjustCredit(req: AdjustCreditReq): Promise<AdjustCreditRes>;

  // --- debug E2E (T-911) ------------------------------------------------------------
  /**
   * POST /api/admin/debug/runs — create + submit a debug project. With `images` it is sent as
   * multipart (slot without an upload falls back to the template's sample image); without it, JSON.
   */
  createDebugRun(req: CreateDebugRunReq, images?: DebugRunImage[]): Promise<CreateDebugRunRes>;
  /** GET /api/admin/debug/runs/:runId/events — stored timeline. */
  listDebugEvents(runId: string): Promise<ListDebugEventsRes>;
  /** GET /api/admin/debug/runs/:runId — project/run/generation status. */
  getDebugRun(runId: string): Promise<DebugRunStatusDto>;
  /**
   * SSE stream of one debug run (`/api/admin/debug/runs/:id/stream`). `onEvent` receives
   * each timeline entry; returns a close handle. Admin-only endpoint.
   */
  streamDebugRun(
    runId: string,
    onEvent: (event: DebugEventDto) => void,
    onError?: () => void,
  ): { close(): void };
}

export interface ApiClient {
  /** GET /api/credit */
  getCredit(): Promise<GetCreditRes>;
  admin: AdminApi;
}
