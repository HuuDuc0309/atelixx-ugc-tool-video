// Template editor (mock api): save flow, per-field 422 errors, unsaved-changes guard,
// version restore. Contract: contracts/05-rest-api-admin.md.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api-error';
import { api } from '@/lib/api';
import { createMockApi } from '@/lib/mock/mock-api';
import { ToastProvider } from '@/components/ui/toast';
import { TemplateEditor } from './template-editor';

function renderEditor(slug = 'review-cua-hang') {
  return render(
    <ToastProvider>
      <TemplateEditor slug={slug} />
    </ToastProvider>,
  );
}

beforeEach(() => {
  const mock = createMockApi();
  vi.spyOn(api.admin, 'listTemplates').mockImplementation(mock.admin.listTemplates);
  vi.spyOn(api.admin, 'listVideoModels').mockImplementation(mock.admin.listVideoModels);
  vi.spyOn(api.admin, 'listLlmModels').mockImplementation(mock.admin.listLlmModels);
  vi.spyOn(api.admin, 'readFile').mockImplementation(mock.admin.readFile);
  vi.spyOn(api.admin, 'listTemplateFiles').mockImplementation(mock.admin.listTemplateFiles);
  vi.spyOn(api.admin, 'writeFile').mockImplementation(mock.admin.writeFile);
  vi.spyOn(api.admin, 'uploadFile').mockImplementation(mock.admin.uploadFile);
  vi.spyOn(api.admin, 'fileHistory').mockImplementation(mock.admin.fileHistory);
  vi.spyOn(api.admin, 'restoreFile').mockImplementation(mock.admin.restoreFile);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

async function openEditor(slug?: string) {
  const view = renderEditor(slug);
  await screen.findByLabelText('Tên mẫu'); // load finished
  return view;
}

function change(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

function savedJson(): Record<string, unknown> {
  const call = vi.mocked(api.admin.writeFile).mock.calls.find(([path]) => path.endsWith('template.json'));
  if (!call) throw new Error('template.json was not written');
  return JSON.parse(call[1]);
}

async function openInstructions() {
  fireEvent.click(screen.getByRole('button', { name: 'Hướng dẫn' }));
  return (await screen.findByLabelText('Nội dung file hướng dẫn')) as HTMLTextAreaElement;
}

describe('template editor — load', () => {
  it('fills the form from the template, its skills and the instructions file', async () => {
    await openEditor();
    expect((screen.getByLabelText('Tên mẫu') as HTMLInputElement).value).toBe('Review tại cửa hàng');
    expect((screen.getByLabelText('Mã mẫu') as HTMLInputElement).value).toBe('review-cua-hang');
    expect(screen.getByLabelText('Mã mẫu')).toBeDisabled();
    expect((screen.getByLabelText('Skills') as HTMLInputElement).value).toBe('video-prompt-writing');
    expect((screen.getByLabelText('Model viết prompt') as HTMLSelectElement).value).toBe('__default__');

    const instructions = await openInstructions();
    expect(instructions.value).toContain('Video dọc 9:16');
  });

  it('recovers through Thử lại after a failed load', async () => {
    vi.mocked(api.admin.listTemplates).mockRejectedValueOnce(new ApiError('INTERNAL', 'Lỗi bất ngờ.', 500));
    renderEditor();
    expect(await screen.findByText('Không mở được mẫu này')).toBeTruthy();
    expect(screen.getByText('Lỗi bất ngờ.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByLabelText('Tên mẫu')).toBeTruthy();
  });
});

describe('template editor — save', () => {
  it('writes template.json and instructions.md, then clears the unsaved state', async () => {
    await openEditor();
    change('Tên mẫu', 'Review mới');
    expect(screen.getByText('Chưa lưu')).toBeTruthy();
    const instructions = await openInstructions();
    fireEvent.change(instructions, { target: { value: '# Hướng dẫn mới\n' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu' }));

    await waitFor(() => expect(api.admin.writeFile).toHaveBeenCalledTimes(2));
    expect(savedJson()).toMatchObject({ slug: 'review-cua-hang', name: 'Review mới' });
    expect(api.admin.writeFile).toHaveBeenCalledWith('review-cua-hang/instructions.md', '# Hướng dẫn mới\n');
    await waitFor(() => expect(screen.queryByText('Chưa lưu')).toBeNull());
    expect(screen.getByText('Đã lưu thay đổi.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Lưu' })).toBeDisabled();
  });

  it('writes only template.json when the instructions did not change', async () => {
    await openEditor();
    change('Tên mẫu', 'Review mới');
    fireEvent.click(screen.getByRole('button', { name: 'Lưu' }));
    await waitFor(() => expect(api.admin.writeFile).toHaveBeenCalledTimes(1));
    expect(vi.mocked(api.admin.writeFile).mock.calls[0]![0]).toBe('review-cua-hang/template.json');
  });

  it('disables Lưu again when the change is reverted', async () => {
    await openEditor();
    change('Tên mẫu', 'Review mới');
    expect(screen.getByText('Chưa lưu')).toBeTruthy();
    change('Tên mẫu', 'Review tại cửa hàng');
    expect(screen.queryByText('Chưa lưu')).toBeNull();
    expect(screen.getByRole('button', { name: 'Lưu' })).toBeDisabled();
    expect(api.admin.writeFile).not.toHaveBeenCalled();
  });

  it('blocks the save client-side when the draft is invalid, writing nothing', async () => {
    await openEditor();
    change('Tên mẫu', '   ');
    fireEvent.click(screen.getByRole('button', { name: 'Lưu' }));
    expect(api.admin.writeFile).not.toHaveBeenCalled();
    expect(screen.getByText('Còn lỗi cần sửa trước khi lưu.')).toBeTruthy();
    expect(screen.getByText('Tên mẫu không được để trống.')).toBeTruthy();
    expect(screen.getByText('Chưa lưu')).toBeTruthy();
  });
});

describe('template editor — server 422 shows per field', () => {
  it('maps TEMPLATE_INVALID errors[] onto the offending field; file not written', async () => {
    await openEditor();
    change('Tên mẫu', 'Review 2');
    vi.mocked(api.admin.writeFile).mockRejectedValueOnce(
      new ApiError('TEMPLATE_INVALID', 'Mẫu chưa hợp lệ.', 422, {
        errors: [
          'inputSchema.textFields.0.label: Too small: expected string to have >=1 characters',
          'video.params.durationSec: durationSec 5 not allowed for gemini/veo-omni (allowed: 4, 6, 8)',
        ],
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Lưu' }));

    expect(
      await screen.findByText('Mẫu chưa hợp lệ nên chưa được lưu. Sửa các mục báo đỏ.'),
    ).toBeTruthy();
    // Both messages land under their own field, translated, without the raw zod text.
    expect(screen.getByText('Không được để trống.')).toBeTruthy();
    expect(screen.getByText('Thông số không hợp lệ cho model đã chọn.')).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/Too small|not allowed/);
    // Nothing was persisted: only the rejected call exists and the form stays dirty.
    expect(api.admin.writeFile).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Chưa lưu')).toBeTruthy();
  });
});

describe('template editor — model limits', () => {
  it('re-clamps duration choices when switching video model', async () => {
    await openEditor();
    const duration = (screen.getByLabelText('Thời lượng') as HTMLSelectElement);
    expect([...duration.options].map((o) => o.value)).toEqual(['4', '6', '8']);

    change('Model video', 'higgsfield|wan-3'); // durations 3..10
    const after = (screen.getByLabelText('Thời lượng') as HTMLSelectElement);
    expect([...after.options].map((o) => o.value)).toEqual(['3', '4', '5', '6', '7', '8', '9', '10']);
    expect(after.value).toBe('8');

    fireEvent.click(screen.getByRole('button', { name: 'Lưu' }));
    await waitFor(() => expect(api.admin.writeFile).toHaveBeenCalled());
    expect(savedJson()).toMatchObject({
      video: { provider: 'higgsfield', model: 'wan-3', params: { durationSec: 8, aspectRatio: '9:16' } },
    });
  });
});

describe('template editor — versions', () => {
  async function openVersions() {
    fireEvent.click(screen.getByRole('button', { name: 'Phiên bản' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Tải lịch sử' }));
    await waitFor(() => expect(api.admin.fileHistory).toHaveBeenCalled());
  }

  it('restores an old version and reloads the editor', async () => {
    await openEditor();
    await openVersions();
    // template.json + instructions.md, 2 backups each.
    const rows = screen.getAllByRole('button', { name: 'Khôi phục' });
    expect(rows).toHaveLength(4);
    expect(api.admin.fileHistory).toHaveBeenCalledWith('review-cua-hang/template.json');
    expect(api.admin.fileHistory).toHaveBeenCalledWith('review-cua-hang/instructions.md');

    window.confirm = vi.fn(() => true);
    fireEvent.click(rows[0]!);
    await waitFor(() => expect(api.admin.restoreFile).toHaveBeenCalledTimes(1));
    const [path, backupPath] = vi.mocked(api.admin.restoreFile).mock.calls[0]!;
    expect(['review-cua-hang/template.json', 'review-cua-hang/instructions.md']).toContain(path);
    expect(backupPath).toContain('.backup/');
    // Reloaded from the api after the restore.
    await waitFor(() => expect(api.admin.listTemplates).toHaveBeenCalledTimes(2));
  });

  it('blocks restoring while there are unsaved changes', async () => {
    await openEditor();
    change('Tên mẫu', 'Chưa lưu bản này');
    await openVersions();
    expect(
      await screen.findByText('Lưu hoặc bỏ thay đổi hiện tại trước khi khôi phục.'),
    ).toBeTruthy();
    const enabled = screen
      .getAllByRole('button', { name: 'Khôi phục' })
      .filter((b) => !(b as HTMLButtonElement).disabled);
    expect(enabled).toHaveLength(0);
  });
});

describe('template editor — input schema', () => {
  it('adds a text field and writes it to template.json', async () => {
    await openEditor();
    change('Mã mục mới', 'promo2');
    change('Nhãn mới', 'Ưu đãi thêm');
    fireEvent.click(screen.getByRole('button', { name: 'Thêm ô chữ' }));

    change('Tên mẫu', 'Review mới');
    fireEvent.click(screen.getByRole('button', { name: 'Lưu' }));
    await waitFor(() => expect(api.admin.writeFile).toHaveBeenCalled());
    const fields = (savedJson() as { inputSchema: { textFields: unknown[] } }).inputSchema.textFields;
    expect(fields).toHaveLength(3);
    expect(fields.at(-1)).toMatchObject({ key: 'promo2', label: 'Ưu đãi thêm' });
  });

  it('rejects a duplicate key inline without adding the field', async () => {
    await openEditor();
    const before = screen.getAllByLabelText('Mã mục').length;
    change('Mã mục mới', 'storeName');
    change('Nhãn mới', 'Trùng mã');
    fireEvent.click(screen.getByRole('button', { name: 'Thêm ô chữ' }));
    expect(screen.getByText('Mã này đã dùng.')).toBeTruthy();
    expect(screen.getAllByLabelText('Mã mục')).toHaveLength(before);
  });

  it('refuses to save once the last image slot is removed', async () => {
    await openEditor();
    // review-cua-hang has 2 image slots.
    fireEvent.click(screen.getAllByRole('button', { name: 'Xoá ô ảnh' })[0]!);
    fireEvent.click(screen.getAllByRole('button', { name: 'Xoá ô ảnh' })[0]!);
    expect(screen.queryAllByRole('button', { name: 'Xoá ô ảnh' })).toHaveLength(0);

    change('Tên mẫu', 'Không còn ảnh');
    fireEvent.click(screen.getByRole('button', { name: 'Lưu' }));
    expect(api.admin.writeFile).not.toHaveBeenCalled();
    expect(screen.getAllByText('Cần ít nhất 1 ô ảnh.').length).toBeGreaterThan(0);
  });
});

describe('template editor — preview video', () => {
  it('uploads preview.mp4 and applies it to template.json at once (no Lưu needed)', async () => {
    await openEditor();
    await openInstructions();
    const input = screen.getByLabelText(/Chọn video xem trước/) as HTMLInputElement;
    Object.defineProperty(input, 'files', {
      value: [new File([new Uint8Array(10)], 'demo.MP4', { type: 'video/mp4' })],
    });
    fireEvent.change(input);
    await waitFor(() => expect(api.admin.writeFile).toHaveBeenCalled());
    expect(vi.mocked(api.admin.uploadFile).mock.calls[0]![0]).toBe('review-cua-hang/preview.mp4');
    expect(savedJson()).toMatchObject({ preview: 'preview.mp4' });
    // Already stored: the editor is not dirty because of it.
    expect((screen.getByRole('button', { name: 'Lưu' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('rejects a file that is not mp4/webm without uploading', async () => {
    await openEditor();
    await openInstructions();
    const input = screen.getByLabelText(/Chọn video xem trước/) as HTMLInputElement;
    Object.defineProperty(input, 'files', {
      value: [new File([new Uint8Array(10)], 'demo.mov', { type: 'video/quicktime' })],
    });
    fireEvent.change(input);
    expect(await screen.findByText('Chỉ nhận video MP4 hoặc WEBM.')).toBeTruthy();
    expect(api.admin.uploadFile).not.toHaveBeenCalled();
  });
});

describe('template editor — cover', () => {
  it('uploads a cover and includes it in template.json after save', async () => {
    await openEditor();
    await openInstructions();
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    Object.defineProperty(input, 'files', {
      value: [new File([new Uint8Array(10)], 'me.png', { type: 'image/png' })],
    });
    fireEvent.change(input);
    await waitFor(() => expect(api.admin.uploadFile).toHaveBeenCalledTimes(1));
    expect(vi.mocked(api.admin.uploadFile).mock.calls[0]![0]).toBe('review-cua-hang/cover.png');

    fireEvent.click(screen.getByRole('button', { name: 'Nội dung' }));
    change('Tên mẫu', 'Review mới');
    fireEvent.click(screen.getByRole('button', { name: 'Lưu' }));
    await waitFor(() => expect(api.admin.writeFile).toHaveBeenCalled());
    expect(savedJson()).toMatchObject({ cover: 'cover.png' });
  });
});
