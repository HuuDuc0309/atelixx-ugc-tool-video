import { StrictMode } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ListTemplatesRes } from '@ugc/core';
import HomePage from '@/app/page';
import { api } from '@/lib/api';
import { createMockApi } from '@/lib/mock/mock-api';
import { mockTemplates } from '@/lib/mock/data';
import { resetMockStore } from '@/lib/mock/store';
import { HOVER_PLAY_DELAY_MS } from './template-grid';

const { push } = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

const card = (name: string) => screen.getByRole('button', { name });
const videos = () => document.querySelectorAll('li video');

beforeEach(() => {
  resetMockStore();
  push.mockReset();
  window.history.replaceState(null, '', '/');
  URL.createObjectURL = vi.fn(() => 'blob:picked');
  URL.revokeObjectURL = vi.fn();
  const mock = createMockApi();
  vi.spyOn(api, 'listTemplates').mockImplementation(mock.listTemplates);
  vi.spyOn(api, 'createProject').mockImplementation(mock.createProject);
  vi.spyOn(api, 'submitProject').mockImplementation(mock.submitProject);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  resetMockStore();
});

describe('home — gallery', () => {
  it('shows poster + name (+ sample length) per card, nothing technical, no video yet', async () => {
    render(<HomePage />);
    expect(await screen.findByRole('button', { name: 'Review tại cửa hàng' })).toBeTruthy();
    for (const template of mockTemplates) expect(card(template.name)).toBeTruthy();
    expect(card('Review tại cửa hàng').querySelector('img')?.getAttribute('src')).toBe(mockTemplates[0]!.coverUrl);
    // sample length only where there is a preview video
    expect(within(card('Review tại cửa hàng')).getByText('0:08')).toBeTruthy();
    expect(within(card('Mở hộp sản phẩm')).queryByText(/\d:\d\d/)).toBeNull();
    // no description, no slug, no preview downloaded for the whole grid
    expect(screen.queryByText(mockTemplates[0]!.description)).toBeNull();
    expect(document.body.textContent).not.toContain('review-cua-hang');
    expect(document.querySelector('video')).toBeNull();
    expect(api.createProject).not.toHaveBeenCalled();
  });

  it('hover plays one preview at a time after a short delay, leaving stops it', async () => {
    render(<HomePage />);
    await screen.findByRole('button', { name: 'Review tại cửa hàng' });
    vi.useFakeTimers();
    const first = card('Review tại cửa hàng');
    const second = card('Mẹ và bé');

    fireEvent.pointerEnter(first, { pointerType: 'mouse' });
    expect(videos()).toHaveLength(0); // still inside the hover delay
    act(() => { vi.advanceTimersByTime(HOVER_PLAY_DELAY_MS); });
    expect(videos()).toHaveLength(1);
    const video = first.querySelector('video')!;
    expect(video.getAttribute('src')).toBe(mockTemplates[0]!.previewUrl);
    expect(video.muted).toBe(true);
    expect(video.loop).toBe(true);

    fireEvent.pointerLeave(first, { pointerType: 'mouse' });
    expect(videos()).toHaveLength(0);

    // quick sweep over a card never loads anything
    fireEvent.pointerEnter(second, { pointerType: 'mouse' });
    fireEvent.pointerLeave(second, { pointerType: 'mouse' });
    act(() => { vi.advanceTimersByTime(HOVER_PLAY_DELAY_MS * 2); });
    expect(videos()).toHaveLength(0);

    // entering another card while one plays hands the playback over (never two at once)
    fireEvent.pointerEnter(first, { pointerType: 'mouse' });
    act(() => { vi.advanceTimersByTime(HOVER_PLAY_DELAY_MS); });
    fireEvent.pointerEnter(second, { pointerType: 'mouse' });
    act(() => { vi.advanceTimersByTime(HOVER_PLAY_DELAY_MS); });
    expect(videos()).toHaveLength(1);
    expect(first.querySelector('video')).toBeNull();
    expect(second.querySelector('video')).toBeTruthy();
  });

  it('touch never autoplays; templates without preview only show the poster', async () => {
    render(<HomePage />);
    await screen.findByRole('button', { name: 'Review tại cửa hàng' });
    vi.useFakeTimers();
    fireEvent.pointerEnter(card('Review tại cửa hàng'), { pointerType: 'touch' });
    fireEvent.pointerEnter(card('Mở hộp sản phẩm'), { pointerType: 'mouse' });
    act(() => { vi.advanceTimersByTime(HOVER_PLAY_DELAY_MS * 2); });
    expect(videos()).toHaveLength(0);
  });

  it('prefers-reduced-motion: no autoplay on hover', async () => {
    const matchMedia = vi.fn((query: string) => ({
      matches: query.includes('reduce'),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    vi.stubGlobal('matchMedia', matchMedia);
    render(<HomePage />);
    await screen.findByRole('button', { name: 'Review tại cửa hàng' });
    vi.useFakeTimers();
    fireEvent.pointerEnter(card('Review tại cửa hàng'), { pointerType: 'mouse' });
    act(() => { vi.advanceTimersByTime(HOVER_PLAY_DELAY_MS * 2); });
    expect(videos()).toHaveLength(0);
    vi.unstubAllGlobals();
  });
});

describe('home — modal', () => {
  it('opens with the template inputs, a disabled main button, and closes with Esc / X', async () => {
    render(<HomePage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Review tại cửa hàng' }));
    const dialog = screen.getByRole('dialog', { name: 'Review tại cửa hàng' });
    expect(within(dialog).getByRole('group', { name: 'Hộp sữa' })).toBeTruthy();
    expect(within(dialog).getByLabelText('Tên cửa hàng *')).toBeTruthy();
    const submit = within(dialog).getByRole('button', { name: 'Tạo video' }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    // the sample video is there, but the description/slug are not
    expect(dialog.querySelector('video')?.getAttribute('src')).toBe(mockTemplates[0]!.previewUrl);
    expect(dialog.textContent).not.toContain(mockTemplates[0]!.description);
    // opening a template does not create a project
    expect(api.createProject).not.toHaveBeenCalled();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.click(card('Mẹ và bé'));
    fireEvent.click(screen.getByRole('button', { name: 'Đóng' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('shows only the poster when the template has no preview, arrows switch template', async () => {
    render(<HomePage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Mở hộp sản phẩm' }));
    expect(screen.getByRole('dialog', { name: 'Mở hộp sản phẩm' }).querySelector('video')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Mẫu sau' })); // wraps to the first template
    expect(screen.getByRole('dialog', { name: 'Review tại cửa hàng' })).toBeTruthy();
    fireEvent.keyDown(document, { key: 'ArrowLeft' });
    expect(screen.getByRole('dialog', { name: 'Mở hộp sản phẩm' })).toBeTruthy();
  });

  it('?mau=slug opens that template once and cleans the URL; unknown slug is ignored', async () => {
    window.history.replaceState(null, '', '/?mau=me-va-be');
    const view = render(<HomePage />);
    expect(await screen.findByRole('dialog', { name: 'Mẹ và bé' })).toBeTruthy();
    expect(window.location.search).toBe('');
    view.unmount();

    window.history.replaceState(null, '', '/?mau=khong-co');
    render(<HomePage />);
    await screen.findByRole('button', { name: 'Mẹ và bé' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(window.location.search).toBe('');
  });

  function fillMeVaBe() {
    const dialog = screen.getByRole('dialog', { name: 'Mẹ và bé' });
    const file = new File([new Uint8Array(100)], 'hop.png', { type: 'image/png' });
    fireEvent.change(dialog.querySelector('input[type=file]')!, { target: { files: [file] } });
    return dialog;
  }

  it('submit creates the project, uploads, then goes to /project/[id]', async () => {
    render(<HomePage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Mẹ và bé' }));
    const dialog = fillMeVaBe();
    const submit = within(dialog).getByRole('button', { name: 'Tạo video' }) as HTMLButtonElement;
    await waitFor(() => expect(submit.disabled).toBe(false));
    fireEvent.change(within(dialog).getByLabelText('Lời nhắn'), { target: { value: 'Con cao lớn' } });

    fireEvent.click(submit);
    fireEvent.click(submit); // double click must not create a second project
    await waitFor(() => expect(push).toHaveBeenCalledTimes(1));
    expect(api.createProject).toHaveBeenCalledExactlyOnceWith('me-va-be');
    const { project } = await vi.mocked(api.createProject).mock.results[0]!.value;
    expect(api.submitProject).toHaveBeenCalledExactlyOnceWith(
      project.id,
      expect.objectContaining({ inputValues: { message: 'Con cao lớn' } }),
    );
    expect(push).toHaveBeenCalledWith(`/project/${project.id}`);
  });

  it('a failed submit shows a friendly error and the retry reuses the same project', async () => {
    vi.mocked(api.submitProject).mockRejectedValueOnce(new Error('INTERNAL stack trace secret'));
    render(<HomePage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Mẹ và bé' }));
    const dialog = fillMeVaBe();
    const submit = within(dialog).getByRole('button', { name: 'Tạo video' }) as HTMLButtonElement;
    await waitFor(() => expect(submit.disabled).toBe(false));

    fireEvent.click(submit);
    expect((await screen.findByRole('alert')).textContent).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/INTERNAL|stack trace|secret/);
    expect(push).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeTruthy(); // still open, input kept

    await waitFor(() => expect(submit.disabled).toBe(false));
    fireEvent.click(submit);
    await waitFor(() => expect(push).toHaveBeenCalledTimes(1));
    expect(api.createProject).toHaveBeenCalledTimes(1);
    expect(api.submitProject).toHaveBeenCalledTimes(2);
    expect(vi.mocked(api.submitProject).mock.calls[0]![0]).toBe(vi.mocked(api.submitProject).mock.calls[1]![0]);
  });

  it('cannot be closed while the project is being created', async () => {
    const pending = deferred<Awaited<ReturnType<typeof api.createProject>>>();
    vi.mocked(api.createProject).mockReturnValue(pending.promise);
    render(<HomePage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Mẹ và bé' }));
    const dialog = fillMeVaBe();
    const submit = within(dialog).getByRole('button', { name: 'Tạo video' }) as HTMLButtonElement;
    await waitFor(() => expect(submit.disabled).toBe(false));
    fireEvent.click(submit);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.getByRole('dialog')).toBeTruthy();
    await act(async () => pending.resolve(await createMockApi().createProject('me-va-be')));
    await waitFor(() => expect(push).toHaveBeenCalledTimes(1));
  });
});

describe('home — loading, empty and error states', () => {
  it('shows a skeleton then the gallery', async () => {
    const templates = deferred<ListTemplatesRes>();
    vi.mocked(api.listTemplates).mockReturnValue(templates.promise);
    render(<HomePage />);
    expect(screen.getByRole('status', { name: 'Đang tải mẫu' })).toBeTruthy();
    await act(async () => templates.resolve({ templates: mockTemplates }));
    expect(screen.queryByRole('status', { name: 'Đang tải mẫu' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Mẹ và bé' })).toBeTruthy();
  });

  it('shows an empty state with nothing to click', async () => {
    vi.mocked(api.listTemplates).mockResolvedValue({ templates: [] });
    render(<HomePage />);
    expect(await screen.findByText('Chưa có mẫu video. Bạn quay lại sau nhé.')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('hides technical load errors and retries', async () => {
    vi.mocked(api.listTemplates).mockRejectedValueOnce(new Error('database unavailable'));
    render(<HomePage />);
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Chưa tải được mẫu.');
    expect(document.body.textContent).not.toContain('database unavailable');
    fireEvent.click(within(alert).getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByRole('button', { name: 'Mẹ và bé' })).toBeTruthy();
    expect(api.listTemplates).toHaveBeenCalledTimes(2);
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
