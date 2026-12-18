// ApiClient interface (public endpoints only) — implemented by the HTTP client (lib/api.ts) and the mock (lib/mock).
import type {
  CreateProjectRes,
  GetCreditRes,
  GetProjectRes,
  ListProjectsRes,
  ListTemplatesRes,
  SubmitProjectRes,
} from '@ugc/core';

export type ListProjectsParams = { limit?: number; cursor?: string | null };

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

/** The customer app only talks to the public endpoints (contracts/04). Admin lives in apps/admin. */
export type ApiClient = PublicApi;
