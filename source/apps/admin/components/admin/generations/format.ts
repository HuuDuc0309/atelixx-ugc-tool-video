// Admin-only formatting for the generation log (technical data is allowed here, contracts/13 §6).
import type { GenerationStatus } from '@ugc/core';
import { fmtUsdAmount } from '../debug/run-outputs';

export const GENERATION_STATUSES: readonly GenerationStatus[] = [
  'queued',
  'running',
  'succeeded',
  'failed',
];

/** Vietnamese label for a generation status (admin screens). */
export function generationStatusLabel(status: GenerationStatus): string {
  switch (status) {
    case 'queued':
      return 'Đang chờ';
    case 'running':
      return 'Đang tạo';
    case 'succeeded':
      return 'Xong';
    case 'failed':
      return 'Lỗi';
  }
}

export function generationStatusTone(
  status: GenerationStatus,
): 'neutral' | 'primary' | 'success' | 'danger' {
  switch (status) {
    case 'queued':
      return 'neutral';
    case 'running':
      return 'primary';
    case 'succeeded':
      return 'success';
    case 'failed':
      return 'danger';
  }
}

/** Video cost in USD, `~` while only the estimate exists. */
export function formatCost(actualUsd: number | null | undefined, estimatedUsd: number | undefined): string {
  if (actualUsd === null || actualUsd === undefined) {
    return estimatedUsd === undefined ? '—' : `~${fmtUsdAmount(estimatedUsd)}`;
  }
  return fmtUsdAmount(actualUsd);
}

/** `142000` → `2 phút 22 giây`. */
export function formatElapsed(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms) || ms < 0) return '—';
  const totalSec = Math.round(ms / 1000);
  if (totalSec < 60) return `${totalSec} giây`;
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return sec === 0 ? `${min} phút` : `${min} phút ${sec} giây`;
}

/** 4, 6, 8 / 3–10 → short label for the video-model table. */
export function formatDurations(durations: number[] | { min: number; max: number }): string {
  return Array.isArray(durations)
    ? durations.map((d) => `${d}s`).join(', ')
    : `${durations.min}–${durations.max}s`;
}
