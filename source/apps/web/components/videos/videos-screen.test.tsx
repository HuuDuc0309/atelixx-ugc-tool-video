import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ListProjectsRes, ProjectSummaryDto } from '@ugc/core';
import VideosPage from '@/app/videos/page';
import { api } from '@/lib/api';
import { createMockApi } from '@/lib/mock/mock-api';
import { mockTemplates } from '@/lib/mock/data';
import { resetMockStore } from '@/lib/mock/store';

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

function summary(id: string, status: ProjectSummaryDto['status'] = 'completed'): ProjectSummaryDto {
  return {
    id, title: `Video ${id}`, templateSlug: mockTemplates[0]!.slug, status,
    createdAt: '2026-12-01T10:00:00.000Z', thumbnailUrl: null,
  };
}

beforeEach(() => {
  resetMockStore();
  const mock = createMockApi();
  vi.spyOn(api, 'listTemplates').mockImplementation(mock.listTemplates);
  vi.spyOn(api, 'listProjects').mockImplementation(mock.listProjects);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  resetMockStore();
});

describe('videos — history', () => {
  it('renders mock history with friendly statuses and no template slug', async () => {
    render(<VideosPage />);
    expect(await screen.findByText('Đã có video')).toBeTruthy();
    expect(screen.getByText('Chưa tạo được')).toBeTruthy();
    expect(screen.queryByText('review-cua-hang')).toBeNull();
  });

  it('renders Vietnamese statuses, dates and project links; drafts are hidden', async () => {
    vi.mocked(api.listProjects).mockResolvedValue({
      projects: ['draft', 'running', 'completed', 'failed'].map((status) =>
        summary(status, status as ProjectSummaryDto['status'])), nextCursor: null,
    });
    render(<VideosPage />);
    for (const label of ['Đang tạo', 'Đã có video', 'Chưa tạo được']) {
      expect(await screen.findByText(label)).toBeTruthy();
    }
    expect(screen.queryByText('Chưa tạo')).toBeNull();
    expect(screen.queryByRole('link', { name: /Video draft/ })).toBeNull();
    for (const status of ['running', 'completed', 'failed']) {
      const link = screen.getByRole('link', { name: new RegExp(`Video ${status}`) });
      expect(link.getAttribute('href')).toBe(`/project/${status}`);
      expect(link.textContent).toContain('Review tại cửa hàng');
      expect(link.querySelector('time')?.getAttribute('dateTime')).toBe('2026-12-01T10:00:00.000Z');
    }
  });

  it('uses a friendly fallback for unavailable templates, never a slug', async () => {
    vi.mocked(api.listProjects).mockResolvedValue({
      projects: [{ ...summary('archived'), templateSlug: 'internal-disabled-slug' }], nextCursor: null,
    });
    render(<VideosPage />);
    expect(await screen.findByText('Mẫu đã lưu')).toBeTruthy();
    expect(document.body.textContent).not.toContain('internal-disabled-slug');
  });

  it('shows an empty state when there is no video', async () => {
    vi.mocked(api.listProjects).mockResolvedValue({ projects: [], nextCursor: null });
    render(<VideosPage />);
    expect(await screen.findByText('Chưa có video. Chọn một mẫu để bắt đầu.')).toBeTruthy();
  });

  it('appends paginated results, deduplicates and hides Xem thêm at the end', async () => {
    const cursor = '2026-12-01T10:00:00.000Z';
    const pending = deferred<ListProjectsRes>();
    vi.mocked(api.listProjects)
      .mockResolvedValueOnce({ projects: [summary('first')], nextCursor: cursor })
      .mockReturnValueOnce(pending.promise);
    render(<VideosPage />);
    const more = await screen.findByRole('button', { name: 'Xem thêm' });
    fireEvent.click(more);
    fireEvent.click(more);
    expect((more as HTMLButtonElement).disabled).toBe(true);
    expect(api.listProjects).toHaveBeenCalledTimes(2);
    expect(api.listProjects).toHaveBeenLastCalledWith({ limit: 20, cursor });
    await act(async () => pending.resolve({ projects: [summary('first'), summary('second')], nextCursor: null }));
    expect(screen.getAllByRole('link')).toHaveLength(2);
    expect(screen.queryByRole('button', { name: 'Xem thêm' })).toBeNull();
  });

  it('hides technical errors, retains rows after a pagination failure and retries the same cursor', async () => {
    const cursor = '2026-12-01T10:00:00.000Z';
    vi.mocked(api.listProjects)
      .mockResolvedValueOnce({ projects: [summary('first')], nextCursor: cursor })
      .mockRejectedValueOnce(new Error('PRIVATE_INTERNAL_ERROR'))
      .mockResolvedValueOnce({ projects: [summary('second')], nextCursor: null });
    render(<VideosPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Xem thêm' }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Chưa tải được video.');
    expect(screen.getByRole('link', { name: /Video first/ })).toBeTruthy();
    expect(document.body.textContent).not.toContain('PRIVATE_INTERNAL_ERROR');
    fireEvent.click(within(alert).getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByRole('link', { name: /Video second/ })).toBeTruthy();
    expect(api.listProjects).toHaveBeenNthCalledWith(3, { limit: 20, cursor });
  });
});
