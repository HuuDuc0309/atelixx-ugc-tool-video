// In-memory implementation of the admin ApiClient for NEXT_PUBLIC_USE_MOCK=1. Same shape/promises as the
// HTTP client so screens can be built and demoed without api/agent/minio running.
import type {
  AdjustCreditReq,
  AdminTemplateDto,
  CreateTemplateReq,
  DebugEventDto,
  FileTreeEntry,
  FileVersionDto,
  GenerationDetailDto,
  GenerationLogDto,
  Template,
  WorkspaceFileInfo,
} from '@ugc/core';
import { ApiError } from '../api-error';
import type { ApiClient, ListGenerationsParams } from '../api-types';
import {
  mockAdminTemplates,
  mockGenerations,
  mockLlmModels,
  mockVideoModels,
} from './data';

const NOW = () => new Date().toISOString();

function notFound(message = 'Không tìm thấy nội dung này.'): ApiError {
  return new ApiError('NOT_FOUND', message, 404);
}

// --- Mock credit balance (sessionStorage) ------------------------------------------------

const CREDIT_KEY = 'ugc-admin-mock-credit-v1';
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
    fixedReferences: base?.fixedReferences ?? [],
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

// --- Pagination --------------------------------------------------------------------------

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

export function createMockApi(): ApiClient {
  // A fresh client is a fresh demo: undo any tree mutations of a previous test/visit.
  seedTree();
  return {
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

      async deleteTemplate(slug, confirmSlug) {
        if (confirmSlug !== slug) {
          throw new ApiError('INVALID_PARAMS', 'Mã xác nhận chưa khớp với mã mẫu. Nhập lại đúng mã để xoá.', 400);
        }
        const index = ADMIN_TEMPLATES.findIndex((t) => t.slug === slug);
        if (index < 0) throw notFound('Không tìm thấy mẫu này.');
        const found = ADMIN_TEMPLATES[index];
        const prefix = `templates/${slug}`;
        const files = [...MOCK_FILES].filter((p) => p.startsWith(`${prefix}/`));
        for (const p of files) MOCK_FILES.delete(p);
        MOCK_DIRS.delete(prefix);
        ADMIN_TEMPLATES.splice(index, 1);
        const refs = found as { skills?: string[]; rules?: string[] } | undefined;
        return {
          slug,
          removedFiles: files.length,
          removedBackups: 0,
          sharedRefs: { skills: refs?.skills ?? [], rules: refs?.rules ?? [] },
        };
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
        const detail: GenerationDetailDto = {
          ...log,
          inputValues: {},
          note: '',
          messages: [],
        };
        return detail;
      },

      async adjustCredit(req: AdjustCreditReq) {
        const balance = readBalance() + req.amount;
        writeBalance(balance);
        return { balance };
      },

      // --- debug E2E (T-911): in-memory demo timeline ---------------------------------
      async createDebugRun(req) {
        return { projectId: `debug-${Date.now()}`, runId: `debug-run-${Date.now()}` };
      },

      async listDebugEvents(runId) {
        return { events: mockDebugEvents(runId) };
      },

      async getDebugRun(runId) {
        return {
          projectId: `debug-${runId}`,
          runId,
          videoUrl: null,
          projectStatus: 'running',
          runStatus: 'running',
          error: null,
          generation: {
            id: 'mock-gen',
            status: 'running',
            stub: true,
            provider: 'gemini',
            model: 'veo-omni',
            estimatedCost: 0,
            actualCost: null,
            providerCost: null,
            videoUrl: null,
            error: null,
          },
        };
      },

      streamDebugRun(runId, onEvent) {
        const timers = mockDebugEvents(runId).map((event, i) =>
          setTimeout(() => onEvent(event), 400 * (i + 1)),
        );
        return { close: () => timers.forEach(clearTimeout) };
      },
    },
  };
}

/** A small demo timeline so the /debug screen can be demoed without the api (T-913 shapes). */
function mockDebugEvents(runId: string): DebugEventDto[] {
  const start = Date.now();
  type Entry = Pick<DebugEventDto, 'kind'> & Partial<Omit<DebugEventDto, 'kind'>>;
  const entries: Entry[] = [
    { kind: 'step', name: 'run_started', output: '{"agentModel":"chang-chanh","stub":true}' },
    { kind: 'prompt', name: 'system', input: 'You are the master-prompt engine for the video model…' },
    { kind: 'prompt', name: 'user', input: 'Template: Review tại cửa hàng (counter-promo)\nThông tin khách:\n- Tên cửa hàng: Shop A' },
    {
      kind: 'session',
      name: 'init',
      output: JSON.stringify({
        model: 'chang-chanh',
        cwd: '/workspace',
        tools: ['Skill', 'Read', 'Glob', 'Grep', 'mcp__app__generate_video'],
        skills: ['video-prompt-writing'],
        mcpServers: [{ name: 'app', status: 'connected' }],
        permissionMode: 'dontAsk',
        claudeCodeVersion: '2.1.0',
        stub: true,
      }),
    },
    { kind: 'thinking', output: 'I need the template instructions first, then write one prompt.' },
    { kind: 'tool_call', name: 'Read', input: '{"file_path":"templates/counter-promo/instructions.md"}', toolUseId: 'toolu_mock_1' },
    { kind: 'tool_result', name: 'Read', output: '# Hướng dẫn\nQuay cảnh nhân viên giới thiệu sản phẩm…', toolUseId: 'toolu_mock_1' },
    { kind: 'assistant', output: 'Writing the master prompt now.' },
    { kind: 'tool_call', name: 'mcp__app__generate_video', input: '{"prompt":"Vertical UGC…","referenceImageIds":["img-1"]}', toolUseId: 'toolu_mock_2' },
    { kind: 'step', name: 'media_job_created', output: '{"jobId":"gen1","estimatedCost":0,"stub":true}' },
    { kind: 'step', name: 'media_job_status', output: '{"jobId":"gen1","status":"succeeded","stub":true}' },
    { kind: 'tool_result', name: 'mcp__app__generate_video', output: '{"ok":true,"videoUrl":"/api/projects/p/video","durationSec":8}', toolUseId: 'toolu_mock_2' },
    { kind: 'assistant', output: 'Video của bạn đã sẵn sàng.' },
    {
      kind: 'usage',
      name: 'result',
      output: JSON.stringify({
        subtype: 'success',
        isError: false,
        numTurns: 3,
        durationMs: 8400,
        durationApiMs: 7600,
        totalCostUsd: 0.0123,
        stopReason: 'end_turn',
        tokens: { input: 5200, output: 640, cacheRead: 1200, cacheCreation: 300 },
        modelUsage: {},
      }),
    },
    { kind: 'step', name: 'run_finished', output: '{"status":"completed"}' },
  ];
  return entries.map((entry, i) => ({
    id: `${runId}-${i}`,
    projectId: 'mock',
    runId,
    seq: i + 1,
    name: null,
    input: null,
    output: null,
    toolUseId: null,
    isError: false,
    createdAt: new Date(start + i * 400).toISOString(),
    ...entry,
  }));
}
