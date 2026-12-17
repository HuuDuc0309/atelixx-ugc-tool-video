// /admin/files (mock api): tree, open → edit → save, history + restore.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/lib/api';
import { createMockApi } from '@/lib/mock/mock-api';
import { ToastProvider } from '@/components/ui/toast';
import { FileEditor } from './file-editor';

function renderFiles(initialPath?: string) {
  return render(
    <ToastProvider>
      <FileEditor initialPath={initialPath} />
    </ToastProvider>,
  );
}

beforeEach(() => {
  const mock = createMockApi();
  vi.spyOn(api.admin, 'fileTree').mockImplementation(mock.admin.fileTree);
  vi.spyOn(api.admin, 'listTemplateFiles').mockImplementation(mock.admin.listTemplateFiles);
  vi.spyOn(api.admin, 'readFile').mockImplementation(mock.admin.readFile);
  vi.spyOn(api.admin, 'writeFile').mockImplementation(mock.admin.writeFile);
  vi.spyOn(api.admin, 'fileHistory').mockImplementation(mock.admin.fileHistory);
  vi.spyOn(api.admin, 'restoreFile').mockImplementation(mock.admin.restoreFile);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

/** History rows show `formatAdminTime` (locale/timezone dependent) — match the day instead. */
function versionDate(): HTMLElement {
  return screen.getAllByText(/16\/12\/2026/)[0]!;
}

describe('file editor — tree', () => {
  it('lists work_space folders that expand into the template files', async () => {
    renderFiles();
    expect(await screen.findByText('review-cua-hang')).toBeTruthy();
    expect(screen.getByText('me-va-be')).toBeTruthy();
    // Nothing expanded yet.
    expect(screen.queryByText('template.json')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'review-cua-hang' }));
    expect(await screen.findByText('template.json')).toBeTruthy();
    expect(screen.getByText('instructions.md')).toBeTruthy();
    expect(screen.getByText('skills/video-prompt-writing/SKILL.md')).toBeTruthy();
  });

  it('shows a retryable error when the tree cannot load', async () => {
    vi.mocked(api.admin.fileTree).mockRejectedValueOnce(new Error('api down'));
    renderFiles();
    expect(await screen.findByText('Không tải được danh sách file')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Thử lại' })).toBeTruthy();
    // Retry hits the mock again and succeeds.
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByText('review-cua-hang')).toBeTruthy();
  });
});

describe('file editor — read and write', () => {
  it('opens a file, edits and saves it; dirty state clears after save', async () => {
    renderFiles();
    fireEvent.click(await screen.findByRole('button', { name: 'review-cua-hang' }));
    fireEvent.click(await screen.findByRole('button', { name: 'template.json' }));
    const textarea = (await screen.findByLabelText('Nội dung')) as HTMLTextAreaElement;
    expect(textarea.value).toContain('"slug": "review-cua-hang"');
    expect(screen.getByRole('button', { name: 'Lưu' })).toBeDisabled();

    fireEvent.change(textarea, { target: { value: `${textarea.value.trimEnd()}\n` } });
    expect(screen.getByRole('button', { name: 'Lưu' })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Lưu' }));
    await waitFor(() => expect(api.admin.writeFile).toHaveBeenCalledTimes(1));
    const [path, content] = vi.mocked(api.admin.writeFile).mock.calls[0]!;
    expect(path).toBe('review-cua-hang/template.json');
    expect(content.endsWith('\n')).toBe(true);
    expect(await screen.findByText('Đã lưu file.')).toBeTruthy();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Lưu' })).toBeDisabled());
  });

  it('deep-links a file via initialPath', async () => {
    renderFiles('rules/abbott-content.md');
    const textarea = (await screen.findByLabelText('Nội dung')) as HTMLTextAreaElement;
    expect(textarea.value).toContain('Hướng dẫn');
    expect(api.admin.readFile).toHaveBeenCalledWith('rules/abbott-content.md');
  });
});

describe('file editor — history', () => {
  it('loads versions and restores the picked one', async () => {
    renderFiles('rules/abbott-content.md');
    await screen.findByLabelText('Nội dung');
    fireEvent.click(screen.getByRole('button', { name: 'Tải lịch sử' }));
    await waitFor(() => expect(api.admin.fileHistory).toHaveBeenCalledWith('rules/abbott-content.md'));
    expect(versionDate()).toBeTruthy();
    window.confirm = vi.fn(() => true);
    fireEvent.click(screen.getAllByRole('button', { name: 'Khôi phục' })[0]!);
    await waitFor(() => expect(api.admin.restoreFile).toHaveBeenCalledTimes(1));
    const [path, backupPath] = vi.mocked(api.admin.restoreFile).mock.calls[0]!;
    expect(path).toBe('rules/abbott-content.md');
    expect(backupPath).toContain('.backup/');
    expect(await screen.findByText('Đã khôi phục bản cũ.')).toBeTruthy();
  });
});
