// Customer-facing formatting helpers (Vietnamese only, no technical terms).
import type { ProjectStatus } from '@ugc/core';

/** Friendly label for a project status. Never exposes technical states. */
export function projectStatusLabel(status: ProjectStatus): string {
  switch (status) {
    case 'draft':
      return 'Chưa tạo';
    case 'running':
      return 'Đang tạo';
    case 'completed':
      return 'Đã có video';
    case 'failed':
      return 'Chưa tạo được';
  }
}

const DAY_MS = 86_400_000;

/** "Hôm nay", "Hôm qua", "12/12/2026" from an ISO string. */
export function formatDate(iso: string, now: number = Date.now()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  const diff = startOfToday.getTime() - date.getTime();
  if (diff <= 0) return 'Hôm nay';
  if (diff <= DAY_MS) return 'Hôm qua';
  return date.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

/** "12 lượt còn lại" / "Còn 12 lượt" — friendly credit text for the header. */
export function formatCredit(balance: number): string {
  const n = Math.max(0, Math.floor(balance));
  return `Còn ${n} lượt`;
}

/** "0:08" clock text for the sample-video badge / player time (no technical wording). */
export function formatClock(seconds: number | null | undefined): string | null {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds < 0) return null;
  const total = Math.round(seconds);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/** "8 giây" for template video duration badges. */
export function formatDuration(seconds: number | null | undefined): string | null {
  if (!seconds || seconds <= 0) return null;
  return `${Math.round(seconds)} giây`;
}

/** Rough estimate shown while a video is being made (contracts/13: estimate, no percent). */
export const VIDEO_ESTIMATE_TEXT = 'Thường mất 1–3 phút';
