// Voice card of the template editor (T-925): toggle, placeholder blocks saving, pick + save, load error fallback.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api-error';
import { api } from '@/lib/api';
import { createMockApi } from '@/lib/mock/mock-api';
import { ToastProvider } from '@/components/ui/toast';
import { TemplateEditor } from './template-editor';

beforeEach(() => {
  const mock = createMockApi();
  vi.spyOn(api.admin, 'listTemplates').mockImplementation(mock.admin.listTemplates);
  vi.spyOn(api.admin, 'listVideoModels').mockImplementation(mock.admin.listVideoModels);
  vi.spyOn(api.admin, 'listLlmModels').mockImplementation(mock.admin.listLlmModels);
  vi.spyOn(api.admin, 'readFile').mockImplementation(mock.admin.readFile);
  vi.spyOn(api.admin, 'writeFile').mockImplementation(mock.admin.writeFile);
  vi.spyOn(api.admin, 'listVoices').mockImplementation(mock.admin.listVoices);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

async function openEditor(slug: string) {
  render(
    <ToastProvider>
      <TemplateEditor slug={slug} />
    </ToastProvider>,
  );
  await screen.findByLabelText('Tên mẫu');
}

function savedVoice(): unknown {
  const call = vi.mocked(api.admin.writeFile).mock.calls.find(([path]) => path.endsWith('template.json'));
  if (!call) throw new Error('template.json was not written');
  return (JSON.parse(call[1]) as Record<string, unknown>).voice;
}

describe('template editor — voice card', () => {
  it('blocks saving while the voice is the placeholder, then saves the chosen voice', async () => {
    await openEditor('review-cua-hang');
    expect(vi.mocked(api.admin.listVoices)).not.toHaveBeenCalled();

    fireEvent.click(screen.getByLabelText('Template có giọng đọc (VO)'));
    const pick = (await screen.findByLabelText('Giọng')) as HTMLSelectElement;
    await waitFor(() => expect(pick.disabled).toBe(false));
    expect(pick.value).toBe('');

    fireEvent.click(screen.getByRole('button', { name: 'Lưu' }));
    expect(await screen.findByText(/Chưa chọn giọng/)).toBeTruthy();
    expect(api.admin.writeFile).not.toHaveBeenCalled();

    fireEvent.change(pick, { target: { value: 'mock-voice-lan' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu' }));
    await waitFor(() => expect(api.admin.writeFile).toHaveBeenCalled());
    expect(savedVoice()).toEqual({ provider: 'elevenlabs', voiceId: 'mock-voice-lan' });
  });

  it('removes the voice key when VO is turned off', async () => {
    await openEditor('mo-hop');
    const pick = (await screen.findByLabelText('Giọng')) as HTMLSelectElement;
    expect(pick.value).toBe('mock-voice-mai');
    fireEvent.click(screen.getByLabelText('Template có giọng đọc (VO)'));
    fireEvent.click(screen.getByRole('button', { name: 'Lưu' }));
    await waitFor(() => expect(api.admin.writeFile).toHaveBeenCalled());
    expect(savedVoice()).toBeUndefined();
  });

  it('falls back to typing the voiceId when the list cannot be loaded', async () => {
    vi.mocked(api.admin.listVoices).mockRejectedValue(
      new ApiError('PROVIDER_ERROR', 'Chưa cấu hình giọng đọc.', 502),
    );
    await openEditor('review-cua-hang');
    fireEvent.click(screen.getByLabelText('Template có giọng đọc (VO)'));
    expect(await screen.findByText(/Chưa cấu hình giọng đọc/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Mã giọng (voiceId)'), { target: { value: 'abc123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu' }));
    await waitFor(() => expect(api.admin.writeFile).toHaveBeenCalled());
    expect(savedVoice()).toEqual({ provider: 'elevenlabs', voiceId: 'abc123' });
  });
});
