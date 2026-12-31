// In-memory implementation of the admin ApiClient for NEXT_PUBLIC_USE_MOCK=1. Same shape/promises as the
// HTTP client so screens can be built and demoed without api/agent/minio running.
import type {
  AdjustCreditReq,
  AdminTemplateDto,
  CreateTemplateReq,
  DebugEventDto,
  DebugRunStatusDto,
  FileTreeEntry,
  FileVersionDto,
  GenerationDetailDto,
  GenerationLogDto,
  Template,
  WorkspaceFileInfo,
} from '@ugc/core';
import { ApiError } from '../api-error';
import { withSlotExample } from '../template-slot-example';
import type { ApiClient, ListGenerationsParams } from '../api-types';
import {
  MOCK_VIDEO_URL,
  mockAdminTemplates,
  mockGenerations,
  mockLlmModels,
  mockToneDataUri,
  mockVideoModels,
  mockVoiceModels,
  mockVoices,
  mockToneBlob,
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

// --- Mock customer wallets (in-memory) ---------------------------------------------------

const mockCreditUsers = () => [
  { id: 'u-mai', email: 'mai@example.com', name: 'Mai Nguyễn', accountId: 'user:u-mai', balance: 5000 },
  { id: 'u-long', email: 'long@example.com', name: 'Long Trần', accountId: 'user:u-long', balance: 120 },
];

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

function setMockExample(slug: string, slotKey: string, example: string | undefined): void {
  const index = ADMIN_TEMPLATES.findIndex((t) => t.slug === slug);
  const template = ADMIN_TEMPLATES[index];
  if (!template || template.valid !== true) throw notFound('Không tìm thấy mẫu này.');
  const imageSlots = template.inputSchema.imageSlots.map((slot) =>
    slot.key === slotKey ? withSlotExample(slot, example) : slot,
  );
  ADMIN_TEMPLATES[index] = { ...template, inputSchema: { ...template.inputSchema, imageSlots } };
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

// --- Debug run scenarios (T-925): a template with voice gets a V2 timeline -------------------------

/** plain = no voice; voice = VO + compose ok; voice-failed / compose-failed = fallback to the original video. */
type DebugScenario = 'plain' | 'voice' | 'voice-failed' | 'compose-failed';
const RUN_SCENARIOS = new Map<string, DebugScenario>();

function scenarioFor(slug: string, note: string | undefined): DebugScenario {
  const template = ADMIN_TEMPLATES.find((t) => t.slug === slug);
  if (!template || template.valid !== true || !template.voice) return 'plain';
  const text = (note ?? '').toLowerCase();
  if (text.includes('loi-voice')) return 'voice-failed';
  if (text.includes('loi-ghep')) return 'compose-failed';
  return 'voice';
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
  const creditUsers = mockCreditUsers();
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

      async uploadSlotExample(slug, slotKey) {
        const example = `example-${slotKey}.png`;
        setMockExample(slug, slotKey, example);
        return { slug, slotKey, example };
      },

      async deleteSlotExample(slug, slotKey) {
        setMockExample(slug, slotKey, undefined);
        return { slug, slotKey, example: null };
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

      async listVoices() {
        return { voices: mockVoices, models: mockVoiceModels, defaultModelId: 'eleven_v4' };
      },

      async resolveVoice(voiceId: string) {
        const voice = mockVoices.find((v) => v.voiceId === voiceId);
        return {
          voiceId,
          ...(voice ? { name: voice.name } : {}),
          verifiedModels: voice?.verifiedModels ?? [],
          suggestedModelId: voice?.suggestedModelId ?? 'eleven_v4',
          source: voice?.verifiedModels?.length ? ('voice_verified' as const) : ('default' as const),
          settings: voice ? { stability: 0.5, similarityBoost: 0.75, style: 0, speed: 1, useSpeakerBoost: true } : null,
        };
      },

      async previewVoice(req: { voice: { voiceId: string; modelId?: string | undefined } }) {
        const voice = mockVoices.find((v) => v.voiceId === req.voice.voiceId);
        return { blob: mockToneBlob(330), modelId: req.voice.modelId ?? voice?.suggestedModelId ?? 'eleven_v4' };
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

      async listCreditUsers() {
        return { users: creditUsers.map((user) => ({ ...user })) };
      },

      async addCredit(req) {
        const user = creditUsers.find((u) => u.id === req.userId);
        if (!user) throw notFound('Không tìm thấy người dùng.');
        user.balance += req.amount;
        return { userId: user.id, accountId: user.accountId, balance: user.balance };
      },

      async adjustCredit(req: AdjustCreditReq) {
        const balance = readBalance() + req.amount;
        writeBalance(balance);
        return { balance };
      },

      // --- debug E2E (T-911): in-memory demo timeline ---------------------------------
      async createDebugRun(req) {
        const runId = `debug-run-${Date.now()}`;
        RUN_SCENARIOS.set(runId, scenarioFor(req.templateSlug, req.note));
        return { projectId: `debug-${Date.now()}`, runId };
      },

      async listDebugEvents(runId) {
        return { events: mockDebugEvents(runId, RUN_SCENARIOS.get(runId) ?? 'plain') };
      },

      async getDebugRun(runId) {
        const scenario = RUN_SCENARIOS.get(runId) ?? 'plain';
        if (scenario !== 'plain') return mockVoiceRunStatus(runId, scenario);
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
            estimatedCostUsd: 0,
            actualCostUsd: null,
            providerCost: null,
            videoUrl: null,
            error: null,
          },
        };
      },

      streamDebugRun(runId, onEvent) {
        const timers = mockDebugEvents(runId, RUN_SCENARIOS.get(runId) ?? 'plain').map((event, i) =>
          setTimeout(() => onEvent(event), 400 * (i + 1)),
        );
        return { close: () => timers.forEach(clearTimeout) };
      },
    },
  };
}

/** A small demo timeline so the /debug screen can be demoed without the api (T-913 shapes). */
function mockDebugEvents(runId: string, scenario: DebugScenario = 'plain'): DebugEventDto[] {
  const start = Date.now();
  type Entry = Pick<DebugEventDto, 'kind'> & Partial<Omit<DebugEventDto, 'kind'>>;
  const entries: Entry[] = scenario === 'plain' ? plainEntries() : voiceEntries(scenario);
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

type MockEntry = Pick<DebugEventDto, 'kind'> & Partial<Omit<DebugEventDto, 'kind'>>;

const MOCK_VO_SEGMENTS = [
  { text: 'Mình mở hộp sữa Grow này cho bé nhé.', pauseAfterSec: 0.4 },
  { text: 'Bé uống rất thích, mẹ yên tâm hơn nhiều.' },
  { text: 'Ghé cửa hàng nhận ưu đãi hôm nay!' },
];

function voiceEntries(scenario: Exclude<DebugScenario, 'plain'>): MockEntry[] {
  const voiceOk = scenario !== 'voice-failed';
  return [
    { kind: 'step', name: 'run_started', output: '{"agentModel":"chang-chanh","stub":true}' },
    { kind: 'prompt', name: 'user', input: 'Template: Mở hộp sản phẩm (mo-hop) — có giọng đọc (VO)' },
    {
      kind: 'session',
      name: 'init',
      output: JSON.stringify({
        model: 'chang-chanh',
        cwd: '/workspace',
        tools: ['Skill', 'Read', 'mcp__app__generate_voice', 'mcp__app__generate_video'],
        skills: ['video-prompt-writing'],
        mcpServers: [{ name: 'app', status: 'connected' }],
        permissionMode: 'dontAsk',
        claudeCodeVersion: '2.1.0',
        stub: true,
      }),
    },
    { kind: 'thinking', output: 'Script has a VO column: write the lines, call generate_voice, then generate_video (no speech in the video prompt).' },
    {
      kind: 'tool_call',
      name: 'mcp__app__generate_voice',
      input: JSON.stringify({ segments: MOCK_VO_SEGMENTS }),
      toolUseId: 'toolu_mock_voice',
    },
    // T-928: the tool only accepts; the api worker makes the clip afterwards (queued -> started -> generated|failed).
    { kind: 'step', name: 'voice_queued', output: '{"audioId":"mock-audio","segments":3,"characters":112,"voiceId":"mock-voice-mai","templateModelId":null,"stub":true}' },
    // Accepted in both scenarios: a failure shows up later as `voice_failed` from the worker.
    {
      kind: 'tool_result',
      name: 'mcp__app__generate_voice',
      output: '{"ok":true,"accepted":true,"audioId":"mock-audio"}',
      toolUseId: 'toolu_mock_voice',
    },
    { kind: 'tool_call', name: 'mcp__app__generate_video', input: '{"prompt":"Vertical UGC, background music only, nobody speaks…","referenceImageIds":["img-1"]}', toolUseId: 'toolu_mock_video' },
    { kind: 'step', name: 'media_job_created', output: '{"jobId":"gen1","estimatedCost":0,"stub":true}' },
    { kind: 'tool_result', name: 'mcp__app__generate_video', output: '{"ok":true,"status":"accepted"}', toolUseId: 'toolu_mock_video' },
    { kind: 'step', name: 'agent_finished', output: '{"error":false}' },
    { kind: 'step', name: 'voice_started', output: '{"audioId":"mock-audio","characters":112,"stub":true,"voiceId":"mock-voice-mai","modelId":"eleven_v4","modelSource":"voice_verified","languageCode":"vi","voiceSettingsSent":[],"costMultiplier":1}' },
    voiceOk
      ? { kind: 'step', name: 'voice_generated', output: '{"audioId":"mock-audio","voiceId":"mock-voice-mai","modelId":"eleven_v4","durationSec":9.4,"characters":112,"costMultiplier":1,"costUsd":0.02464,"stub":true}' }
      : { kind: 'step', name: 'voice_failed', output: '{"error":{"code":"PROVIDER_ERROR","message":"Chưa cấu hình giọng đọc."}}' },
    { kind: 'step', name: 'media_job_status', output: '{"jobId":"gen1","status":"succeeded","stub":true}' },
    ...(voiceOk
      ? ([
          { kind: 'step', name: 'compose_started', output: '{"generationId":"mock-gen"}' },
          scenario === 'compose-failed'
            ? { kind: 'step', name: 'compose_failed', output: '{"error":{"code":"COMPOSE_TIMEOUT","message":"ffmpeg quá thời gian chờ."}}' }
            : { kind: 'step', name: 'compose_succeeded', output: '{"fitApplied":{"removedSec":1.2,"gaps":5,"tempoApplied":1.04}}' },
          ...(scenario === 'compose-failed'
            ? ([{ kind: 'step', name: 'compose_fallback', output: '{"reason":"COMPOSE_FAILED"}' }] satisfies MockEntry[])
            : []),
        ] satisfies MockEntry[])
      : ([{ kind: 'step', name: 'compose_fallback', output: '{"reason":"VOICE_FAILED"}' }] satisfies MockEntry[])),
    { kind: 'assistant', output: 'Video của bạn đã sẵn sàng.' },
    { kind: 'step', name: 'run_finished', output: '{"status":"completed"}' },
  ];
}

/** Completed status of a voice scenario: V2 fields of `DebugRunStatusDto` (T-922). */
function mockVoiceRunStatus(runId: string, scenario: Exclude<DebugScenario, 'plain'>): DebugRunStatusDto {
  const voiceOk = scenario !== 'voice-failed';
  const composed = scenario === 'voice';
  return {
    projectId: `debug-${runId}`,
    runId,
    videoUrl: MOCK_VIDEO_URL,
    projectStatus: 'completed',
    runStatus: 'completed',
    error: null,
    generation: {
      id: 'mock-gen',
      status: 'succeeded',
      stub: true,
      provider: 'gemini',
      model: 'veo-omni',
      estimatedCost: 0,
      actualCost: 0,
      estimatedCostUsd: 0,
      actualCostUsd: 0,
      providerCost: null,
      videoUrl: MOCK_VIDEO_URL,
      error: null,
      rawVideoUrl: composed ? MOCK_VIDEO_URL : null,
      costs: { videoUsd: 0.4, voiceUsd: voiceOk ? 0.02464 : 0, totalUsd: voiceOk ? 0.42464 : 0.4 },
      warnings: voiceOk
        ? composed
          ? []
          : [{ code: 'COMPOSE_FAILED', message: 'COMPOSE_TIMEOUT: ffmpeg quá thời gian chờ.' }]
        : [{ code: 'VOICE_FAILED', message: 'PROVIDER_ERROR: Chưa cấu hình giọng đọc.' }],
      ...(voiceOk
        ? composed
          ? { compose: { status: 'succeeded' as const, fitApplied: { removedSec: 1.2, gaps: 5, tempoApplied: 1.04 } } }
          : { compose: { status: 'failed' as const, error: { code: 'COMPOSE_TIMEOUT', message: 'ffmpeg quá thời gian chờ.' } } }
        : {}),
    },
    voiceUrl: voiceOk ? mockToneDataUri(330, 1.5) : null,
    voice: {
      id: 'mock-audio',
      status: voiceOk ? 'succeeded' : 'failed',
      durationSec: voiceOk ? 9.4 : null,
      characters: voiceOk ? 112 : 0,
      costUsd: voiceOk ? 0.02464 : 0,
      voiceId: 'mock-voice-mai',
      modelId: 'eleven_v4',
      segments: MOCK_VO_SEGMENTS,
      error: voiceOk ? null : { code: 'PROVIDER_ERROR', message: 'Chưa cấu hình giọng đọc.' },
      stub: true,
    },
  };
}

function plainEntries(): MockEntry[] {
  type Entry = MockEntry;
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
  return entries;
}
