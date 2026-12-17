// In-memory mock backend state (persisted to sessionStorage when available so a page reload
// keeps mock projects). Run progress is time-based: events are derived from `submittedAt`,
// so reloading mid-run resumes exactly like the real api (snapshot + replay after lastEventSeq).
import type {
  GetProjectRes,
  MessageDto,
  ProjectDto,
  ProjectSummaryDto,
  RunEvent,
  RunEventPayloads,
  RunEventType,
} from '@ugc/core';
import { STATUS_MESSAGES } from '@ugc/core';
import { MOCK_VIDEO_URL, mockTemplates, placeholderImage } from './data';

/** Event timeline after submit. Ends with a video. */
type TimelineEntry = {
  at: number;
  type: RunEventType;
  payload: (runId: string, generationId: string) => RunEventPayloads[RunEventType];
};

export const MOCK_TIMELINE: TimelineEntry[] = [
  { at: 0, type: 'run.started', payload: (runId) => ({ runId }) },
  {
    at: 800,
    type: 'status',
    payload: () => ({ step: 'agent', state: 'running', message: STATUS_MESSAGES.agent.running }),
  },
  {
    at: 2500,
    type: 'status',
    payload: () => ({ step: 'prompt', state: 'running', message: STATUS_MESSAGES.prompt.running }),
  },
  {
    at: 4500,
    type: 'status',
    payload: () => ({ step: 'prompt', state: 'done', message: STATUS_MESSAGES.prompt.done }),
  },
  {
    at: 5000,
    type: 'status',
    payload: () => ({ step: 'video', state: 'running', message: STATUS_MESSAGES.video.running }),
  },
  {
    at: 11000,
    type: 'status',
    payload: () => ({ step: 'video', state: 'done', message: STATUS_MESSAGES.video.done }),
  },
  {
    at: 11000,
    type: 'artifact.created',
    payload: (_runId, generationId) => ({ generationId, videoUrl: MOCK_VIDEO_URL, durationSec: 8 }),
  },
  {
    at: 11200,
    type: 'assistant.message',
    payload: () => ({ text: 'Video của bạn đã sẵn sàng.' }),
  },
  { at: 11300, type: 'run.completed', payload: (runId) => ({ runId }) },
  { at: 11400, type: 'run.locked', payload: () => ({}) },
];

export const MOCK_RUN_DURATION_MS = MOCK_TIMELINE[MOCK_TIMELINE.length - 1]!.at;

export type MockProject = {
  project: ProjectDto;
  runId: string | null;
  /** epoch ms of submit; null = draft. */
  submittedAt: number | null;
  /** Force a failed run (seeded demo). */
  fail?: boolean;
};

type StoreShape = { projects: MockProject[] };

const STORAGE_KEY = 'ugc-web-mock-store-v1';

function uuid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () =>
    Math.floor(Math.random() * 16).toString(16),
  );
}

function seed(now: number): StoreShape {
  const iso = (ms: number) => new Date(ms).toISOString();
  const base = (id: string, slug: string, title: string, createdAt: number): ProjectDto => ({
    id,
    title,
    templateSlug: slug,
    status: 'draft',
    inputValues: {},
    note: '',
    referenceImages: [],
    createdAt: iso(createdAt),
    updatedAt: iso(createdAt),
    completedAt: null,
  });
  const day = 86_400_000;
  return {
    projects: [
      {
        project: {
          ...base('mock-done', 'review-cua-hang', 'Review tại cửa hàng', now - day),
          inputValues: { storeName: 'Cửa hàng sữa Minh Anh' },
          referenceImages: [
            { id: 'img-1', slot: 'product', url: placeholderImage('Hộp sữa', '#3ddc97', '#171922') },
          ],
        },
        runId: '0b6a0c3e-0000-4000-8000-000000000001',
        submittedAt: now - day,
      },
      {
        project: base('mock-failed', 'me-va-be', 'Mẹ và bé', now - 2 * day),
        runId: '0b6a0c3e-0000-4000-8000-000000000002',
        submittedAt: now - 2 * day,
        fail: true,
      },
    ],
  };
}

let memory: StoreShape | null = null;

function load(): StoreShape {
  if (memory) return memory;
  try {
    const raw = globalThis.sessionStorage?.getItem(STORAGE_KEY);
    if (raw) memory = JSON.parse(raw) as StoreShape;
  } catch {
    memory = null;
  }
  memory ??= seed(Date.now());
  return memory;
}

function save(): void {
  try {
    globalThis.sessionStorage?.setItem(STORAGE_KEY, JSON.stringify(memory));
  } catch {
    // sessionStorage unavailable (SSR, private mode) — in-memory only.
  }
}

/** Reset mock state (tests). */
export function resetMockStore(): void {
  memory = null;
  try {
    globalThis.sessionStorage?.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function findMockProject(id: string): MockProject | undefined {
  return load().projects.find((p) => p.project.id === id);
}

export function listMockProjects(): MockProject[] {
  return [...load().projects].sort((a, b) => b.project.createdAt.localeCompare(a.project.createdAt));
}

export function createMockProject(templateSlug: string): MockProject | null {
  const template = mockTemplates.find((t) => t.slug === templateSlug);
  if (!template) return null;
  const now = new Date().toISOString();
  const entry: MockProject = {
    project: {
      id: uuid(),
      title: template.name,
      templateSlug,
      status: 'draft',
      inputValues: {},
      note: '',
      referenceImages: [],
      createdAt: now,
      updatedAt: now,
      completedAt: null,
    },
    runId: null,
    submittedAt: null,
  };
  load().projects.push(entry);
  save();
  return entry;
}

export function submitMockProject(
  id: string,
  data: { inputValues: Record<string, string>; note: string; images: { slot: string; url: string }[] },
): string {
  const entry = findMockProject(id);
  if (!entry) throw new Error('not found');
  const runId = uuid();
  entry.runId = runId;
  entry.submittedAt = Date.now();
  entry.project = {
    ...entry.project,
    status: 'running',
    inputValues: data.inputValues,
    note: data.note,
    referenceImages: data.images.map((img, i) => ({ id: `img-${i + 1}`, slot: img.slot, url: img.url })),
    updatedAt: new Date().toISOString(),
  };
  save();
  return runId;
}

function generationIdFor(entry: MockProject): string {
  return `gen-${entry.project.id}`;
}

/** All events of a project that have "happened" by `now`. */
export function mockEventsFor(entry: MockProject, now: number = Date.now()): RunEvent[] {
  if (entry.submittedAt === null || entry.runId === null) return [];
  const elapsed = now - entry.submittedAt;
  const runId = entry.runId;
  const generationId = generationIdFor(entry);
  const timeline: TimelineEntry[] = entry.fail
    ? [
        MOCK_TIMELINE[0]!,
        MOCK_TIMELINE[1]!,
        {
          at: 3000,
          type: 'run.error',
          payload: (rid) => ({
            runId: rid,
            code: 'PROVIDER_ERROR',
            message: 'Chưa tạo được video. Vui lòng thử lại.',
          }),
        },
        { at: 3100, type: 'run.locked', payload: () => ({}) },
      ]
    : MOCK_TIMELINE;

  return timeline
    .filter((t) => t.at <= elapsed)
    .map((t, i) => {
      const createdAt = new Date(entry.submittedAt! + t.at).toISOString();
      return {
        id: uuid(),
        projectId: entry.project.id,
        runId,
        seq: i + 1,
        type: t.type,
        payload: t.payload(runId, generationId),
        createdAt,
      } as RunEvent;
    });
}

/** Offsets (ms after submit) at which this project's events occur. */
export function mockEventOffsets(entry: MockProject): number[] {
  return entry.fail ? [0, 800, 3000, 3100] : MOCK_TIMELINE.map((t) => t.at);
}

/** Project DTO with status derived from elapsed time. */
function currentProject(entry: MockProject, events: RunEvent[]): ProjectDto {
  const last = events[events.length - 1];
  const finished = events.some((e) => e.type === 'run.completed' || e.type === 'run.error');
  const failed = events.some((e) => e.type === 'run.error');
  if (!finished) return entry.project;
  return {
    ...entry.project,
    status: failed ? 'failed' : 'completed',
    completedAt: last?.createdAt ?? null,
    updatedAt: last?.createdAt ?? entry.project.updatedAt,
  };
}

export function mockSnapshot(entry: MockProject, now: number = Date.now()): GetProjectRes {
  const events = mockEventsFor(entry, now);
  const project = currentProject(entry, events);
  const template = mockTemplates.find((t) => t.slug === project.templateSlug) ?? mockTemplates[0]!;
  const artifact = events.find((e) => e.type === 'artifact.created');
  const error = events.find((e) => e.type === 'run.error');
  const finished = project.status === 'completed' || project.status === 'failed';

  const messages: MessageDto[] = [];
  if (project.note) {
    messages.push({ id: `${project.id}-m1`, role: 'user', text: project.note, createdAt: project.updatedAt });
  }
  for (const e of events) {
    if (e.type === 'assistant.message') {
      messages.push({ id: e.id, role: 'assistant', text: e.payload.text, createdAt: e.createdAt });
    }
  }

  return {
    project,
    template,
    messages,
    run:
      entry.runId && entry.submittedAt !== null
        ? {
            id: entry.runId,
            status: error ? 'failed' : finished ? 'completed' : 'running',
            error:
              error && error.type === 'run.error'
                ? { code: error.payload.code, message: error.payload.message }
                : null,
            createdAt: new Date(entry.submittedAt).toISOString(),
            finishedAt: finished ? project.completedAt : null,
          }
        : null,
    result:
      artifact && artifact.type === 'artifact.created'
        ? {
            generationId: artifact.payload.generationId,
            status: 'succeeded',
            videoUrl: artifact.payload.videoUrl,
            durationSec: artifact.payload.durationSec,
            error: null,
          }
        : null,
    lastEventSeq: events.length ? events[events.length - 1]!.seq : 0,
  };
}

export function mockSummary(entry: MockProject): ProjectSummaryDto {
  const snap = mockSnapshot(entry);
  const template = mockTemplates.find((t) => t.slug === snap.project.templateSlug);
  return {
    id: snap.project.id,
    title: snap.project.title,
    templateSlug: snap.project.templateSlug,
    status: snap.project.status,
    createdAt: snap.project.createdAt,
    thumbnailUrl: snap.result ? (template?.coverUrl ?? null) : null,
  };
}
