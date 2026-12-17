import { StrictMode } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CreateProjectRes, ListProjectsRes, ListTemplatesRes, ProjectSummaryDto } from '@ugc/core';
import HomePage from '@/app/page';
import { api, createHttpApi } from '@/lib/api';
import { createMockApi } from '@/lib/mock/mock-api';
import { mockTemplates } from '@/lib/mock/data';
import { resetMockStore } from '@/lib/mock/store';

const { push } = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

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
  push.mockReset();
  const mock = createMockApi();
  vi.spyOn(api, 'listTemplates').mockImplementation(mock.listTemplates);
  vi.spyOn(api, 'listProjects').mockImplementation(mock.listProjects);
  vi.spyOn(api, 'createProject').mockImplementation(mock.createProject);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  resetMockStore();
});

describe('home — template selection', () => {
  it('renders real mock templates, covers, short descriptions and history', async () => {
    render(<HomePage />);
    expect(await screen.findByRole('button', { name: 'Review tại cửa hàng' })).toBeTruthy();
    for (const template of mockTemplates) {
      expect(screen.getByRole('button', { name: template.name })).toBeTruthy();
      expect(screen.getByText(template.description)).toBeTruthy();
    }
    const card = screen.getByRole('button', { name: 'Review tại cửa hàng' });
    expect(card.querySelector('img')?.getAttribute('src')).toBe(mockTemplates[0]!.coverUrl);
    expect(await screen.findByText('Đã có video')).toBeTruthy();
    expect(screen.getByText('Chưa tạo được')).toBeTruthy();
    expect(api.createProject).not.toHaveBeenCalled();
    expect(screen.queryByText('review-cua-hang')).toBeNull();
  });

  it('creates exactly one project with the selected slug then navigates', async () => {
    render(<HomePage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Mẹ và bé' }));
    await waitFor(() => expect(push).toHaveBeenCalledTimes(1));
    expect(api.createProject).toHaveBeenCalledExactlyOnceWith('me-va-be');
    const result = await vi.mocked(api.createProject).mock.results[0]!.value as CreateProjectRes;
    expect(push).toHaveBeenCalledWith(`/project/${result.project.id}`);
    expect(result.project.templateSlug).toBe('me-va-be');
  });

  it('locks all cards while creating, including rapid clicks and navigation wait', async () => {
    const pending = deferred<CreateProjectRes>();
    vi.mocked(api.createProject).mockReturnValue(pending.promise);
    render(<HomePage />);
    const first = await screen.findByRole('button', { name: 'Review tại cửa hàng' });
    fireEvent.click(first);
    fireEvent.click(first);
    fireEvent.click(screen.getByRole('button', { name: 'Mẹ và bé' }));
    expect(api.createProject).toHaveBeenCalledTimes(1);
    for (const button of screen.getAllByRole('button')) {
      expect((button as HTMLButtonElement).disabled).toBe(true);
    }
    expect(screen.getByText('Đang mở mẫu…')).toBeTruthy();
    const result = await createMockApi().createProject('review-cua-hang');
    await act(async () => pending.resolve(result));
    expect(push).toHaveBeenCalledWith(`/project/${result.project.id}`);
    expect((first as HTMLButtonElement).disabled).toBe(true);
  });

  it('hides technical create errors and retries the same selected template', async () => {
    vi.mocked(api.createProject).mockRejectedValueOnce(new Error('INTERNAL stack trace secret'));
    render(<HomePage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Mở hộp sản phẩm' }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Chưa mở được mẫu.');
    expect(document.body.textContent).not.toMatch(/INTERNAL|stack trace|secret/);
    expect(push).not.toHaveBeenCalled();
    expect((screen.getByRole('button', { name: 'Mẹ và bé' }) as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(within(alert).getByRole('button', { name: 'Thử lại' }));
    await waitFor(() => expect(push).toHaveBeenCalledTimes(1));
    expect(api.createProject).toHaveBeenNthCalledWith(1, 'mo-hop');
    expect(api.createProject).toHaveBeenNthCalledWith(2, 'mo-hop');
  });

  it('never navigates after unmount while create is pending', async () => {
    const pending = deferred<CreateProjectRes>();
    vi.mocked(api.createProject).mockReturnValue(pending.promise);
    const view = render(<HomePage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Mẹ và bé' }));
    view.unmount();
    await act(async () => pending.resolve(await createMockApi().createProject('me-va-be')));
    expect(push).not.toHaveBeenCalled();
  });
});

describe('home — loading, empty and error states', () => {
  it('loads templates and projects independently', async () => {
    const templates = deferred<ListTemplatesRes>();
    const projects = deferred<ListProjectsRes>();
    vi.mocked(api.listTemplates).mockReturnValue(templates.promise);
    vi.mocked(api.listProjects).mockReturnValue(projects.promise);
    render(<HomePage />);
    expect(screen.getByRole('status', { name: 'Đang tải mẫu' })).toBeTruthy();
    expect(screen.getByRole('status', { name: 'Đang tải video' })).toBeTruthy();
    await act(async () => templates.resolve({ templates: mockTemplates }));
    expect(screen.queryByRole('status', { name: 'Đang tải mẫu' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Mẹ và bé' })).toBeTruthy();
    expect(screen.getByRole('status', { name: 'Đang tải video' })).toBeTruthy();
    await act(async () => projects.resolve({ projects: [], nextCursor: null }));
    expect(screen.queryByRole('status', { name: 'Đang tải video' })).toBeNull();
  });

  it('shows empty states with no path to create without a template', async () => {
    vi.mocked(api.listTemplates).mockResolvedValue({ templates: [] });
    vi.mocked(api.listProjects).mockResolvedValue({ projects: [], nextCursor: null });
    render(<HomePage />);
    expect(await screen.findByText('Chưa có mẫu video. Bạn quay lại sau nhé.')).toBeTruthy();
    expect(await screen.findByText('Chưa có video. Chọn một mẫu ở trên để bắt đầu.')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
    expect(api.createProject).not.toHaveBeenCalled();
  });

  it('retries template loading without hiding existing history', async () => {
    vi.mocked(api.listTemplates).mockRejectedValueOnce(new Error('database unavailable'));
    render(<HomePage />);
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Chưa tải được mẫu.');
    expect(await screen.findByText('Đã có video')).toBeTruthy();
    expect(document.body.textContent).not.toContain('database unavailable');
    fireEvent.click(within(alert).getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByRole('button', { name: 'Mẹ và bé' })).toBeTruthy();
    expect(api.listTemplates).toHaveBeenCalledTimes(2);
    expect(api.listProjects).toHaveBeenCalledTimes(1);
  });

  it('retries history loading without disabling templates', async () => {
    vi.mocked(api.listProjects).mockRejectedValueOnce(new Error('HTTP 500'));
    render(<HomePage />);
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Chưa tải được video.');
    expect((screen.getByRole('button', { name: 'Mẹ và bé' }) as HTMLButtonElement).disabled).toBe(false);
    expect(document.body.textContent).not.toContain('HTTP 500');
    fireEvent.click(within(alert).getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByText('Đã có video')).toBeTruthy();
    expect(api.listTemplates).toHaveBeenCalledTimes(1);
  });

  it('ignores stale mount requests under StrictMode', async () => {
    const stale = deferred<ListTemplatesRes>();
    vi.mocked(api.listTemplates).mockReturnValueOnce(stale.promise);
    render(<StrictMode><HomePage /></StrictMode>);
    expect(await screen.findByRole('button', { name: 'Mẹ và bé' })).toBeTruthy();
    await act(async () => stale.resolve({ templates: [] }));
    expect(screen.getByRole('button', { name: 'Mẹ và bé' })).toBeTruthy();
  });
});

describe('home — project history', () => {
  it('renders all Vietnamese statuses, dates, names and project links', async () => {
    vi.mocked(api.listProjects).mockResolvedValue({
      projects: ['draft', 'running', 'completed', 'failed'].map((status) =>
        summary(status, status as ProjectSummaryDto['status'])), nextCursor: null,
    });
    render(<HomePage />);
    for (const label of ['Chưa tạo', 'Đang tạo', 'Đã có video', 'Chưa tạo được']) {
      expect(await screen.findByText(label)).toBeTruthy();
    }
    for (const status of ['draft', 'running', 'completed', 'failed']) {
      const link = screen.getByRole('link', { name: new RegExp(`Video ${status}`) });
      expect(link.getAttribute('href')).toBe(`/project/${status}`);
      expect(link.textContent).toContain('Review tại cửa hàng');
      expect(link.querySelector('time')?.getAttribute('dateTime')).toBe('2026-12-01T10:00:00.000Z');
    }
    expect(api.createProject).not.toHaveBeenCalled();
  });

  it('uses a friendly fallback for unavailable templates, never a slug', async () => {
    vi.mocked(api.listProjects).mockResolvedValue({
      projects: [{ ...summary('archived'), templateSlug: 'internal-disabled-slug' }], nextCursor: null,
    });
    render(<HomePage />);
    expect(await screen.findByText('Mẫu đã lưu')).toBeTruthy();
    expect(document.body.textContent).not.toContain('internal-disabled-slug');
  });

  it('appends paginated results, deduplicates and hides Xem thêm at the end', async () => {
    const cursor = '2026-12-01T10:00:00.000Z';
    const pending = deferred<ListProjectsRes>();
    vi.mocked(api.listProjects)
      .mockResolvedValueOnce({ projects: [summary('first')], nextCursor: cursor })
      .mockReturnValueOnce(pending.promise);
    render(<HomePage />);
    const more = await screen.findByRole('button', { name: 'Xem thêm' });
    fireEvent.click(more);
    fireEvent.click(more);
    expect((more as HTMLButtonElement).disabled).toBe(true);
    expect(api.listProjects).toHaveBeenCalledTimes(2);
    expect(api.listProjects).toHaveBeenLastCalledWith({ limit: 20, cursor });
    expect(screen.getByRole('link', { name: /Video first/ })).toBeTruthy();
    await act(async () => pending.resolve({ projects: [summary('first'), summary('second')], nextCursor: null }));
    expect(screen.getAllByRole('link')).toHaveLength(2);
    expect(screen.getByRole('link', { name: /Video second/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Xem thêm' })).toBeNull();
  });

  it('retains existing rows after pagination failure and retries the same cursor', async () => {
    const cursor = '2026-12-01T10:00:00.000Z';
    vi.mocked(api.listProjects)
      .mockResolvedValueOnce({ projects: [summary('first')], nextCursor: cursor })
      .mockRejectedValueOnce(new Error('PRIVATE_INTERNAL_ERROR'))
      .mockResolvedValueOnce({ projects: [summary('second')], nextCursor: null });
    render(<HomePage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Xem thêm' }));
    const alert = await screen.findByRole('alert');
    expect(screen.getByRole('link', { name: /Video first/ })).toBeTruthy();
    expect(document.body.textContent).not.toContain('PRIVATE_INTERNAL_ERROR');
    fireEvent.click(within(alert).getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByRole('link', { name: /Video second/ })).toBeTruthy();
    expect(api.listProjects).toHaveBeenNthCalledWith(2, { limit: 20, cursor });
    expect(api.listProjects).toHaveBeenNthCalledWith(3, { limit: 20, cursor });
  });

  it('works with the schema-validating HTTP client through a stub transport', async () => {
    const project = (await createMockApi().createProject('me-va-be')).project;
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/api/templates')) return new Response(JSON.stringify({ templates: mockTemplates }));
      if (init?.method === 'POST') return new Response(JSON.stringify({ project }), { status: 201 });
      return new Response(JSON.stringify({ projects: [summary('http')], nextCursor: null }));
    });
    const http = createHttpApi('http://localhost:4000', fetcher);
    vi.mocked(api.listTemplates).mockImplementation(http.listTemplates);
    vi.mocked(api.listProjects).mockImplementation(http.listProjects);
    vi.mocked(api.createProject).mockImplementation(http.createProject);
    render(<HomePage />);
    expect(await screen.findByRole('link', { name: /Video http/ })).toBeTruthy();
    fireEvent.click(await screen.findByRole('button', { name: 'Mẹ và bé' }));
    await waitFor(() => expect(push).toHaveBeenCalledWith(`/project/${project.id}`));
    expect(fetcher).toHaveBeenCalledWith('http://localhost:4000/api/projects', expect.objectContaining({
      method: 'POST', body: JSON.stringify({ templateSlug: 'me-va-be' }),
    }));
  });
});
