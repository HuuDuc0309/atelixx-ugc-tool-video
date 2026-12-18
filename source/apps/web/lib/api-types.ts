// ApiClient interface — implemented by the HTTP client (lib/api.ts) and the mock (lib/mock).
import type {
  AdjustCreditReq,
  AdjustCreditRes,
  CreateDirRes,
  CreateProjectRes,
  CreateTemplateReq,
  CreateTemplateRes,
  DeleteFileRes,
  FileHistoryRes,
  FileTreeRes,
  GenerationDetailDto,
  GetCreditRes,
  GetProjectRes,
  ListAdminTemplatesRes,
  ListGenerationsRes,
  ListLlmModelsRes,
  ListProjectsRes,
  ListTemplateFilesRes,
  ListTemplatesRes,
  ListVideoModelsRes,
  ReadFileRes,
  RenameFileRes,
  RestoreFileRes,
  SubmitProjectRes,
  WriteFileRes,
} from '@ugc/core';

export type ListProjectsParams = { limit?: number; cursor?: string | null };

export type ListGenerationsParams = {
  templateSlug?: string;
  model?: string;
  agentModel?: string;
  status?: 'queued' | 'running' | 'succeeded' | 'failed';
  limit?: number;
  cursor?: string | null;
};

/** One uploaded image for `submitProject`. Repeat entries for several images in the same slot. */
export type SubmitImage = { slot: string; file: Blob; fileName?: string };

export type SubmitProjectInput = {
  inputValues: Record<string, string>;
  note?: string;
  images: SubmitImage[];
};

export interface PublicApi {
  /** GET /api/templates */
  listTemplates(): Promise<ListTemplatesRes>;
  /** POST /api/projects */
  createProject(templateSlug: string): Promise<CreateProjectRes>;
  /** GET /api/projects?limit=&cursor= */
  listProjects(params?: ListProjectsParams): Promise<ListProjectsRes>;
  /** GET /api/projects/:id */
  getProject(id: string): Promise<GetProjectRes>;
  /** POST /api/projects/:id/submit (multipart) */
  submitProject(id: string, input: SubmitProjectInput): Promise<SubmitProjectRes>;
  /** GET /api/credit */
  getCredit(): Promise<GetCreditRes>;
}

export interface AdminApi {
  /** GET /api/admin/templates */
  listTemplates(): Promise<ListAdminTemplatesRes>;
  /** POST /api/admin/templates */
  createTemplate(req: CreateTemplateReq): Promise<CreateTemplateRes>;
  /** GET /api/admin/templates/:slug/files */
  listTemplateFiles(slug: string): Promise<ListTemplateFilesRes>;
  /** GET /api/admin/files?path= (text files) */
  readFile(path: string): Promise<ReadFileRes>;
  /** PUT /api/admin/files?path= with `{ content }` (422 TEMPLATE_INVALID → ApiError.errors) */
  writeFile(path: string, content: string): Promise<WriteFileRes>;
  /** PUT /api/admin/files?path= multipart `file` (cover images) */
  uploadFile(path: string, file: Blob, fileName?: string): Promise<WriteFileRes>;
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
  /** GET /api/admin/generations */
  listGenerations(params?: ListGenerationsParams): Promise<ListGenerationsRes>;
  /** GET /api/admin/generations/:id */
  getGeneration(id: string): Promise<GenerationDetailDto>;
  /** POST /api/admin/credit/adjust */
  adjustCredit(req: AdjustCreditReq): Promise<AdjustCreditRes>;
}

export interface ApiClient extends PublicApi {
  admin: AdminApi;
}
