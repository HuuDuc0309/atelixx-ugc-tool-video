// In-memory implementation of ApiClient for NEXT_PUBLIC_USE_MOCK=1. Same shape/promises as the
// HTTP client so screens can be built and demoed without api/api/agent/minio running.
import {
  validateSubmission,
  type AdjustCreditReq,
  type AdminTemplateDto,
  type CreateTemplateReq,
  type FileTreeEntry,
  type FileVersionDto,
  type GenerationDetailDto,
  type GenerationLogDto,
  type Template,
  type WorkspaceFileInfo,
} from '@ugc/core';
import { ApiError } from '../api-error';
import type {
  ApiClient,
  ListGenerationsParams,
  ListProjectsParams,
  SubmitProjectInput,
} from '../api-types';
import {
  mockAdminTemplates,
  mockGenerations,
  mockLlmModels,
  mockTemplates,
  mockVideoModels,
  placeholderImage,
} from './data';
import {
  createMockProject,
  findMockProject,
  listMockProjects,
  mockSnapshot,
  mockSummary,
  submitMockProject,
  type MockProject,
} from './store';

const NOW = () => new Date().toISOString();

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

function writeBalance(balance: number): void {
  try {
    globalThis.sessionStorage?.setItem(CREDIT_KEY, String(balance));
  } catch {
    // ignore
  }
}

// --- Mock work_space ---------------------------------------------------------------------

const ADMIN_TEMPLATES: AdminTemplateDto[] = mockAdminTemplates.map((t) => ({ ...t }));

const WORKSPACE_FILES = ['template.json', 'instructions.md', 'cover.png', 'skills/video-prompt-writing/SKILL.md'];

function fileInfo(path: string): WorkspaceFileInfo {
  return { path, size: 1024, updatedAt: '2026-12-16T09:00:00.000Z' };
}

function fileContent(path: string): string {
  if (path.endsWith('template.json')) {
    const first = mockAdminTemplates[0];
    return JSON.stringify(
      {
        slug: first && 'name' in first ? first.slug : 'review-cua-hang',
        name: first && 'name' in first ? first.name : 'Review tại cửa hàng',
        description: first && 'description' in first ? first.description : '',
        video: first && 'video' in first ? first.video : { provider: 'gemini', model: 'veo-omni', params: { durationSec: 8, aspectRatio: '9:16' } },
        inputSchema: first && 'inputSchema' in first ? first.inputSchema : { textFields: [], imageSlots: [] },
      },
      null,
      2,
    );
  }
  if (path.endsWith('.md')) {
    return '# Hướng dẫn\n\n- Video dọc 9:16, phong cách UGC thật.\n- Giữ đúng bao bì sản phẩm theo ảnh tham chiếu.\n';
  }
  return '';
}

function templateToAdminDto(t: Template): AdminTemplateDto {
  return { ...t, version: NOW(), valid: true, errors: [] };
}

function buildTemplate(req: CreateTemplateReq): Template {
  const source = ADMIN_TEMPLATES.find((t) => t.slug === (req.copyFrom ?? ''));
  const base: Partial<Template> | undefined = source && 'video' in source ? (source as Template) : undefined;
  return {
    slug: req.slug,
    name: req.name,
    description: base?.description ?? '',
    enabled: true,
    order: ADMIN_TEMPLATES.length,
    inputSchema: base?.inputSchema ?? { textFields: [], imageSlots: [] },
    video: base?.video ?? { provider: 'gemini', model: 'veo-omni', params: { durationSec: 8, aspectRatio: '9:16' } },
    agent: { model: null },
    instructionsFile: 'instructions.md',
    skills: base?.skills ?? [],
    rules: base?.rules ?? [],
  };
}

// --- Mock work_space tree (mutable, so the file explorer can be demoed) --------------------

/** Folders + files seeded from the mock templates; mutated by mkdir/rename/delete. */
const MOCK_DIRS = new Set<string>();
const MOCK_FILES = new Set<string>();

function seedTree(): void {
  MOCK_DIRS.clear();
  MOCK_FILES.clear();
  for (const dir of ['templates', 'rules', 'config', '.claude', '.claude/skills', '.claude/skills/video-prompt-writing']) {
    MOCK_DIRS.add(dir);
  }
  for (const t of ADMIN_TEMPLATES) MOCK_DIRS.add(`templates/${t.slug}`);
  MOCK_FILES.add('rules/abbott-content.md');
  MOCK_FILES.add('config/agent.json');
  MOCK_FILES.add('.claude/skills/video-prompt-writing/SKILL.md');
  for (const t of ADMIN_TEMPLATES) {
    for (const f of WORKSPACE_FILES.filter((name) => !name.includes('/'))) {
      MOCK_FILES.add(`templates/${t.slug}/${f}`);
    }
  }
}
seedTree();

function ancestorsOf(path: string): string[] {
  const parts = path.split('/');
  const out: string[] = [];
  for (let i = 1; i < parts.length; i += 1) out.push(parts.slice(0, i).join('/'));
  return out;
}

function mockTree(): FileTreeEntry[] {
  const entries: FileTreeEntry[] = [
    ...[...MOCK_DIRS].map((path) => ({ path, type: 'dir' as const })),
    ...[...MOCK_FILES].map((path) => ({ path, type: 'file' as const })),
  ];
  return entries.sort((a, b) => a.path.localeCompare(b.path));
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
  // A fresh client is a fresh demo: undo any tree mutations of a previous test/visit.
  seedTree();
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

    admin: {
      async listTemplates() {
        return { templates: ADMIN_TEMPLATES };
      },

      async createTemplate(req) {
        const template = buildTemplate(req);
        ADMIN_TEMPLATES.push(templateToAdminDto(template));
        return { template };
      },

      async listTemplateFiles() {
        return { files: WORKSPACE_FILES.map(fileInfo) };
      },

      async readFile(path) {
        return { path, content: fileContent(path), updatedAt: '2026-12-16T09:00:00.000Z' };
      },

      async writeFile(path) {
        return { path, updatedAt: NOW(), backupPath: `.backup/${Date.now()}-${path.replace(/\//g, '_')}` };
      },

      async uploadFile(path) {
        return { path, updatedAt: NOW(), backupPath: `.backup/${Date.now()}-${path.replace(/\//g, '_')}` };
      },

      async deleteFile(path) {
        MOCK_FILES.delete(path);
        MOCK_DIRS.delete(path);
        return { path, backupPath: `.backup/${Date.now()}-${path.replace(/\//g, '_')}` };
      },

      async fileTree() {
        return { tree: mockTree() };
      },

      async createDir(path) {
        if (MOCK_DIRS.has(path) || MOCK_FILES.has(path)) throw new ApiError('INVALID_PARAMS', 'Thư mục này đã có rồi.', 400);
        const parts = path.split('/');
        for (let i = 1; i < parts.length; i += 1) MOCK_DIRS.add(parts.slice(0, i).join('/'));
        MOCK_DIRS.add(path);
        return { path };
      },

      async renamePath(path, newPath) {
        if (!MOCK_FILES.has(path) && !MOCK_DIRS.has(path)) throw notFound('Không tìm thấy tệp này.');
        if (MOCK_FILES.has(newPath) || MOCK_DIRS.has(newPath)) {
          throw new ApiError('INVALID_PARAMS', 'Đã có tệp hoặc thư mục cùng tên.', 400);
        }
        const files = [...MOCK_FILES].filter((p) => p === path || p.startsWith(`${path}/`));
        const dirs = [...MOCK_DIRS].filter((p) => p === path || p.startsWith(`${path}/`));
        const move = (p: string): string => `${newPath}${p.slice(path.length)}`;
        for (const p of files) {
          MOCK_FILES.delete(p);
          MOCK_FILES.add(move(p));
        }
        for (const p of dirs) {
          MOCK_DIRS.delete(p);
          MOCK_DIRS.add(move(p));
        }
        for (const ancestor of ancestorsOf(newPath)) MOCK_DIRS.add(ancestor);
        return { path, newPath };
      },

      async fileHistory(path) {
        const versions: FileVersionDto[] = [
          { backupPath: `.backup/20261216-090000-${path.replace(/\//g, '_')}`, createdAt: '2026-12-16T09:00:00.000Z' },
          { backupPath: `.backup/20261215-150000-${path.replace(/\//g, '_')}`, createdAt: '2026-12-15T15:00:00.000Z' },
        ];
        return { versions };
      },

      async restoreFile(path) {
        return { path, updatedAt: NOW(), backupPath: `.backup/${Date.now()}-${path.replace(/\//g, '_')}` };
      },

      async listLlmModels() {
        return { models: mockLlmModels };
      },

      async listVideoModels() {
        return { models: mockVideoModels };
      },

      async listGenerations(params: ListGenerationsParams = {}) {
        const limit = params.limit ?? 50;
        const filtered: GenerationLogDto[] = mockGenerations.filter(
          (g) =>
            (!params.templateSlug || g.templateSlug === params.templateSlug) &&
            (!params.model || g.model === params.model) &&
            (!params.agentModel || g.agentModel === params.agentModel) &&
            (!params.status || g.status === params.status),
        );
        const { page, nextCursor } = paginate(filtered, (g) => g.createdAt, limit, params.cursor);
        return { items: page, nextCursor };
      },

      async getGeneration(id) {
        const log = mockGenerations.find((g) => g.id === id);
        if (!log) throw notFound('Không tìm thấy lượt tạo video này.');
        const entry = findMockProject(log.projectId);
        const detail: GenerationDetailDto = {
          ...log,
          inputValues: entry?.project.inputValues ?? {},
          note: entry?.project.note ?? '',
          messages: entry?.project.note
            ? [{ id: `${log.projectId}-m1`, role: 'user', text: entry.project.note, createdAt: log.createdAt }]
            : [],
        };
        return detail;
      },

      async adjustCredit(req: AdjustCreditReq) {
        const balance = readBalance() + req.amount;
        writeBalance(balance);
        return { balance };
      },
    },
  };
}
