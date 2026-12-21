// /templates list + create flow (mock api). Contract: contracts/05-rest-api-admin.md.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/lib/api';
import { createMockApi } from '@/lib/mock/mock-api';
import { ToastProvider } from '@/components/ui/toast';
import { TemplateList } from './template-list';

const { push } = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

function renderList() {
  return render(
    <ToastProvider>
      <TemplateList />
    </ToastProvider>,
  );
}

beforeEach(() => {
  push.mockReset();
  const mock = createMockApi();
  vi.spyOn(api.admin, 'listTemplates').mockImplementation(mock.admin.listTemplates);
  vi.spyOn(api.admin, 'createTemplate').mockImplementation(mock.admin.createTemplate);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('admin templates — list', () => {
  it('shows valid and invalid templates with their state, not just the public ones', async () => {
    renderList();
    expect(await screen.findByText('Review tại cửa hàng')).toBeTruthy();
    // Invalid template: listed so it can be fixed, flagged with a Vietnamese error count.
    expect(screen.getByText('Mẫu đang sửa')).toBeTruthy();
    expect(screen.getByText('Cần sửa 1 lỗi để dùng được mẫu này.')).toBeTruthy();
    expect(screen.getAllByText('Hợp lệ')).toHaveLength(3);
    expect(screen.getByText('4 mẫu')).toBeTruthy();
    expect(screen.queryByText(/Too small/)).toBeNull();
  });

  it('opens the editor of the clicked template', async () => {
    renderList();
    const link = await screen.findByRole('link', { name: /Mẹ và bé/ });
    expect(link).toHaveAttribute('href', '/templates/me-va-be');
  });
});

describe('admin templates — create', () => {
  it('creates a template, and the admin list returns it afterwards', async () => {
    renderList();
    fireEvent.click(await screen.findByRole('button', { name: 'Tạo mẫu mới' }));
    fireEvent.change(screen.getByLabelText('Mã mẫu'), { target: { value: 'khuyen-mai-12' } });
    fireEvent.change(screen.getByLabelText('Tên mẫu'), { target: { value: 'Khuyến mãi tháng 12' } });
    fireEvent.click(screen.getByRole('button', { name: 'Tạo mẫu' }));

    await waitFor(() => expect(push).toHaveBeenCalledWith('/templates/khuyen-mai-12'));
    expect(api.admin.createTemplate).toHaveBeenCalledWith({
      slug: 'khuyen-mai-12',
      name: 'Khuyến mãi tháng 12',
      copyFrom: undefined,
    });
    // DoD: the new template exists for the admin list (public home needs T-017's real api).
    const after = await api.admin.listTemplates();
    const created = after.templates.find((t) => t.slug === 'khuyen-mai-12');
    expect(created?.valid).toBe(true);
  });

  it('copies an existing template when chosen', async () => {
    renderList();
    fireEvent.click(await screen.findByRole('button', { name: 'Tạo mẫu mới' }));
    fireEvent.change(screen.getByLabelText('Mã mẫu'), { target: { value: 'ban-sao' } });
    fireEvent.change(screen.getByLabelText('Tên mẫu'), { target: { value: 'Bản sao' } });
    fireEvent.change(screen.getByLabelText('Copy từ mẫu'), { target: { value: 'review-cua-hang' } });
    fireEvent.click(screen.getByRole('button', { name: 'Tạo mẫu' }));
    await waitFor(() => expect(api.admin.createTemplate).toHaveBeenCalledWith({
      slug: 'ban-sao',
      name: 'Bản sao',
      copyFrom: 'review-cua-hang',
    }));
  });

  it('blocks a bad slug before calling the api', async () => {
    renderList();
    fireEvent.click(await screen.findByRole('button', { name: 'Tạo mẫu mới' }));
    fireEvent.change(screen.getByLabelText('Mã mẫu'), { target: { value: 'Mẫu Có Dấu' } });
    fireEvent.change(screen.getByLabelText('Tên mẫu'), { target: { value: 'Tên' } });
    fireEvent.click(screen.getByRole('button', { name: 'Tạo mẫu' }));
    expect(api.admin.createTemplate).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toContain('Chữ thường, số và dấu gạch ngang');
  });

  it('shows a Vietnamese message when the slug already exists', async () => {
    renderList();
    fireEvent.click(await screen.findByRole('button', { name: 'Tạo mẫu mới' }));
    fireEvent.change(screen.getByLabelText('Mã mẫu'), { target: { value: 'me-va-be' } });
    fireEvent.change(screen.getByLabelText('Tên mẫu'), { target: { value: 'Trùng' } });
    // The mock accepts duplicates; emulate the api's 409.
    const { ApiError } = await import('@/lib/api-error');
    vi.mocked(api.admin.createTemplate).mockRejectedValueOnce(
      new ApiError('INVALID_PARAMS', 'Mã mẫu đã tồn tại.', 409),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Tạo mẫu' }));
    const alert = await screen.findByRole('alert');
    expect(within(alert).getByText('Mã mẫu này đã có. Chọn mã khác.')).toBeTruthy();
    expect(push).not.toHaveBeenCalled();
  });
});

describe('admin templates — delete (T-916)', () => {
  it('needs the slug typed back before deleting, then drops the row', async () => {
    const mock = createMockApi();
    vi.spyOn(api.admin, 'deleteTemplate').mockImplementation(mock.admin.deleteTemplate);
    renderList();
    fireEvent.click(await screen.findByRole('button', { name: 'Xoá mẫu Mẹ và bé' }));

    const dialog = screen.getByRole('dialog', { name: 'Xoá mẫu' });
    const confirm = within(dialog).getByRole('button', { name: 'Xoá mẫu' });
    expect(confirm).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText(/Gõ lại mã mẫu/), { target: { value: 'me-va' } });
    expect(confirm).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText(/Gõ lại mã mẫu/), { target: { value: 'me-va-be' } });
    expect(confirm).toBeEnabled();
    fireEvent.click(confirm);

    await waitFor(() => expect(api.admin.deleteTemplate).toHaveBeenCalledWith('me-va-be', 'me-va-be'));
    await waitFor(() => expect(screen.queryByRole('link', { name: /Mẹ và bé/ })).toBeNull());
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
