// Shared GetProjectRes fixtures for the project-screen tests (counter-promo template).
import type { GetProjectRes, RunEvent } from '@ugc/core';
import { STATUS_MESSAGES } from '@ugc/core';
import { inputFromSnapshot } from './project-input';

const BASE_TEMPLATE: GetProjectRes['template'] = {
  slug: 'counter-promo',
  name: 'Video giới thiệu tại quầy',
  description: '',
  coverUrl: null,
  previewUrl: null,
  previewDurationSec: null,
  inputSchema: {
    textFields: [
      { key: 'storeName', label: 'Tên cửa hàng', type: 'text', required: true, maxLength: 60, multiline: false },
      { key: 'deal', label: 'Ưu đãi muốn nói trong video', type: 'text', required: false, maxLength: 120, multiline: false },
    ],
    imageSlots: [
      { key: 'product', label: 'Ảnh sản phẩm', min: 1, max: 3 },
      { key: 'character', label: 'Ảnh nhân viên', min: 1, max: 2 },
      { key: 'store', label: 'Ảnh quầy / cửa hàng', min: 0, max: 1 },
    ],
  },
};

export const counterPromoSnapshot: GetProjectRes = {
  project: {
    id: 'p-draft',
    title: 'Video giới thiệu tại quầy',
    templateSlug: 'counter-promo',
    status: 'draft',
    inputValues: {},
    note: '',
    referenceImages: [],
    createdAt: '2026-12-17T09:00:00.000Z',
    updatedAt: '2026-12-17T09:00:00.000Z',
    completedAt: null,
  },
  template: BASE_TEMPLATE,
  messages: [],
  run: null,
  result: null,
  lastEventSeq: 0,
};

const SUBMITTED: GetProjectRes = {
  ...counterPromoSnapshot,
  project: {
    ...counterPromoSnapshot.project,
    id: 'p-running',
    status: 'running',
    inputValues: { storeName: 'Shop A' },
    note: 'Quay cận cảnh mặt hộp.',
    referenceImages: [{ id: 'img-1', slot: 'product', url: '/api/projects/p-running/images/img-1' }],
  },
};

export const runningSnapshot: GetProjectRes = {
  ...SUBMITTED,
  run: { id: 'r1', status: 'running', error: null, createdAt: '2026-12-17T09:05:00.000Z', finishedAt: null },
  lastEventSeq: 2,
};

export const doneSnapshot: GetProjectRes = {
  ...SUBMITTED,
  project: { ...SUBMITTED.project, id: 'p-done', status: 'completed', completedAt: '2026-12-17T09:12:00.000Z' },
  run: { id: 'r1', status: 'completed', error: null, createdAt: '2026-12-17T09:05:00.000Z', finishedAt: '2026-12-17T09:12:00.000Z' },
  result: {
    generationId: 'g1',
    status: 'succeeded',
    videoUrl: '/api/projects/p-done/video',
    durationSec: 8,
    error: null,
  },
  messages: [{ id: 'm1', role: 'assistant', text: 'Video của bạn đã sẵn sàng.', createdAt: '2026-12-17T09:12:00.000Z' }],
  lastEventSeq: 9,
};

export const failedSnapshot: GetProjectRes = {
  ...SUBMITTED,
  project: { ...SUBMITTED.project, id: 'p-failed', status: 'failed' },
  run: {
    id: 'r1',
    status: 'failed',
    error: { code: 'PROVIDER_ERROR', message: 'Tạo video không thành công, vui lòng thử lại sau.' },
    createdAt: '2026-12-17T09:05:00.000Z',
    finishedAt: '2026-12-17T09:08:00.000Z',
  },
  lastEventSeq: 4,
};

/** Deterministic uuid (RunEvent.id must be a uuid). */
export function eventId(n: number): string {
  return `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
}

export function runEvent(seq: number, type: RunEvent['type'], payload: unknown): RunEvent {
  return {
    id: eventId(seq),
    projectId: 'p-running',
    runId: 'r1',
    seq,
    type,
    payload,
    createdAt: '2026-12-17T09:05:00.000Z',
  } as RunEvent;
}

/** Reload mid-run: the screen seeds the bubble from the snapshot, not from replayed events. */
export const reloadMidRunInput = inputFromSnapshot(runningSnapshot);

export const SAMPLE_STATUS_MESSAGES = STATUS_MESSAGES;
