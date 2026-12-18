// In-memory implementation of ApiClient for NEXT_PUBLIC_USE_MOCK=1. Same shape/promises as the
// HTTP client so screens can be built and demoed without api/agent/minio running.
import { validateSubmission } from '@ugc/core';
import { ApiError } from '../api-error';
import type { ApiClient, ListProjectsParams, SubmitProjectInput } from '../api-types';
import { mockTemplates, placeholderImage } from './data';
import {
  createMockProject,
  findMockProject,
  listMockProjects,
  mockSnapshot,
  mockSummary,
  submitMockProject,
  type MockProject,
} from './store';

/** Read a Blob as a data: URL (images shown directly by the mock). */
async function blobToDataUrl(file: Blob, label: string): Promise<string> {
  if (typeof FileReader === 'undefined') return placeholderImage(label);
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () =>
      resolve(typeof reader.result === 'string' ? reader.result : placeholderImage(label));
    reader.onerror = () => resolve(placeholderImage(label));
    reader.readAsDataURL(file);
  });
}

function notFound(message = 'Không tìm thấy nội dung này.'): ApiError {
  return new ApiError('NOT_FOUND', message, 404);
}

// --- Mock credit balance (sessionStorage) ------------------------------------------------

const CREDIT_KEY = 'ugc-web-mock-credit-v1';
const INITIAL_BALANCE = 12;

function readBalance(): number {
  try {
    const raw = globalThis.sessionStorage?.getItem(CREDIT_KEY);
    if (raw !== null && raw !== undefined) return Number(raw);
  } catch {
    // ignore
  }
  return INITIAL_BALANCE;
}

// --- Public ------------------------------------------------------------------------------

function paginate<T>(items: T[], key: (item: T) => string, limit: number, cursor?: string | null): {
  page: T[];
  nextCursor: string | null;
} {
  const start = cursor ? Math.max(0, items.findIndex((i) => key(i) < cursor)) : 0;
  const page = items.slice(start, start + limit);
  const last = page[page.length - 1];
  const nextCursor = page.length === limit && last ? key(last) : null;
  return { page, nextCursor };
}

function projectOrThrow(id: string): MockProject {
  const entry = findMockProject(id);
  if (!entry) throw notFound('Không tìm thấy dự án này.');
  return entry;
}

function submitImageMeta(input: SubmitProjectInput) {
  return input.images.map((img) => ({
    slot: img.slot,
    mime: img.file.type || 'image/jpeg',
    size: img.file.size,
  }));
}

export function createMockApi(): ApiClient {
  return {
    async listTemplates() {
      return { templates: mockTemplates.filter(() => true) };
    },

    async createProject(templateSlug) {
      const entry = createMockProject(templateSlug);
      if (!entry) throw notFound('Mẫu video không tồn tại.');
      return { project: entry.project };
    },

    async listProjects(params: ListProjectsParams = {}) {
      const limit = params.limit ?? 20;
      const summaries = listMockProjects().map(mockSummary);
      const { page, nextCursor } = paginate(summaries, (s) => s.createdAt, limit, params.cursor);
      return { projects: page, nextCursor };
    },

    async getProject(id) {
      return mockSnapshot(projectOrThrow(id));
    },

    async submitProject(id, input) {
      const entry = projectOrThrow(id);
      if (entry.submittedAt !== null) {
        throw new ApiError('PROJECT_LOCKED', 'Video đã được tạo cho dự án này.', 409);
      }
      const template = mockTemplates.find((t) => t.slug === entry.project.templateSlug);
      if (!template) throw notFound('Mẫu video không tồn tại.');

      const note = input.note ?? '';
      const issues = validateSubmission(template.inputSchema, {
        inputValues: input.inputValues,
        note,
        images: submitImageMeta(input),
      });
      if (issues.length > 0) {
        const first = issues[0]!;
        throw new ApiError('INVALID_PARAMS', first.message, 400, {
          errors: issues.map((i) => `${i.field}: ${i.message}`),
        });
      }

      const images = await Promise.all(
        input.images.map(async (img) => ({
          slot: img.slot,
          url: await blobToDataUrl(img.file, template.inputSchema.imageSlots.find((s) => s.key === img.slot)?.label ?? 'Ảnh'),
        })),
      );

      const runId = submitMockProject(id, { inputValues: input.inputValues, note, images });
      return { runId };
    },

    async getCredit() {
      return { accountId: 'default', balance: readBalance() };
    },
  };
}
