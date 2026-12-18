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
  vi.spyOn(api.admin, 'createDir').mockImplementation(mock.admin.createDir);
  vi.spyOn(api.admin, 'renamePath').mockImplementation(mock.admin.renamePath);
  vi.spyOn(api.admin, 'deleteFile').mockImplementation(mock.admin.deleteFile);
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
    expect(await screen.findByText('templates')).toBeTruthy();
    expect(screen.getByText('rules')).toBeTruthy();
    // Nested folders are hidden until their parent is open.
    expect(screen.queryByText('review-cua-hang')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'templates' }));
    fireEvent.click(await screen.findByRole('button', { name: 'review-cua-hang' }));
    expect(await screen.findByText('template.json')).toBeTruthy();
    expect(screen.getByText('instructions.md')).toBeTruthy();
  });

  it('opens the context menu and creates a file inside a folder', async () => {
    renderFiles();
    fireEvent.click(await screen.findByRole('button', { name: 'templates' }));
    const folder = await screen.findByRole('button', { name: 'review-cua-hang' });
    fireEvent.contextMenu(folder);
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Tệp mới' }));
    const input = screen.getByLabelText('Tên tệp mới');
    fireEvent.change(input, { target: { value: 'notes.md' } });
    fireEvent.submit(input);
    await waitFor(() =>
      expect(api.admin.writeFile).toHaveBeenCalledWith('templates/review-cua-hang/notes.md', ''),
    );
    expect(await screen.findByText('Đã tạo tệp.')).toBeTruthy();
  });

  it('renames and deletes through the context menu', async () => {
    renderFiles();
    fireEvent.click(await screen.findByRole('button', { name: 'templates' }));
    const folder = await screen.findByRole('button', { name: 'review-cua-hang' });
    fireEvent.contextMenu(folder);
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Đổi tên' }));
    const rename = screen.getByLabelText('Tên mới');
    fireEvent.change(rename, { target: { value: 'review-moi' } });
    fireEvent.submit(rename);
    await waitFor(() =>
      expect(api.admin.renamePath).toHaveBeenCalledWith('templates/review-cua-hang', 'templates/review-moi'),
    );

    window.confirm = vi.fn(() => true);
    fireEvent.contextMenu(await screen.findByRole('button', { name: 'review-moi' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Xoá' }));
    await waitFor(() => expect(api.admin.deleteFile).toHaveBeenCalledWith('templates/review-moi'));
  });

  it('shows a retryable error when the tree cannot load', async () => {
    vi.mocked(api.admin.fileTree).mockRejectedValueOnce(new Error('api down'));
    renderFiles();
    expect(await screen.findByText('Không tải được danh sách file')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Thử lại' })).toBeTruthy();
    // Retry hits the mock again and succeeds.
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByText('templates')).toBeTruthy();
  });
});

describe('file editor — read and write', () => {
  it('opens a file, edits and saves it; dirty state clears after save', async () => {
    renderFiles();
    fireEvent.click(await screen.findByRole('button', { name: 'templates' }));
    fireEvent.click(await screen.findByRole('button', { name: 'review-cua-hang' }));
    fireEvent.click(await screen.findByRole('button', { name: 'template.json' }));
    const textarea = (await screen.findByLabelText('Nội dung file')) as HTMLTextAreaElement;
    expect(textarea.value).toContain('"slug": "review-cua-hang"');
    expect(screen.getByRole('button', { name: 'Lưu' })).toBeDisabled();

    fireEvent.change(textarea, { target: { value: `${textarea.value.trimEnd()}\n` } });
    expect(screen.getByRole('button', { name: 'Lưu' })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Lưu' }));
    await waitFor(() => expect(api.admin.writeFile).toHaveBeenCalledTimes(1));
    const [path, content] = vi.mocked(api.admin.writeFile).mock.calls[0]!;
    expect(path).toBe('templates/review-cua-hang/template.json');
    expect(content.endsWith('\n')).toBe(true);
    expect(await screen.findByText('Đã lưu file.')).toBeTruthy();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Lưu' })).toBeDisabled());
  });

  it('deep-links a file via initialPath', async () => {
    renderFiles('rules/abbott-content.md');
    const textarea = (await screen.findByLabelText('Nội dung file')) as HTMLTextAreaElement;
    expect(textarea.value).toContain('Hướng dẫn');
    expect(api.admin.readFile).toHaveBeenCalledWith('rules/abbott-content.md');
  });
});

describe('file editor — history', () => {
  it('loads versions and restores the picked one', async () => {
    renderFiles('rules/abbott-content.md');
    await screen.findByLabelText('Nội dung file');
    fireEvent.click(screen.getByRole('button', { name: 'Lịch sử' }));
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
