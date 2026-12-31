// Voice card of the template editor (T-925, T-928): toggle, placeholder blocks saving, pick + save (the right
// model is auto-filled), Vietnamese-only model suggestions, "Nghe thử đúng cấu hình", load error fallback.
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
  vi.spyOn(api.admin, 'resolveVoice').mockImplementation(mock.admin.resolveVoice);
  vi.spyOn(api.admin, 'previewVoice').mockImplementation(mock.admin.previewVoice);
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
    // T-928: the model the voice is verified with for Vietnamese is filled in automatically
    await waitFor(() => expect((screen.getByLabelText('Model giọng') as HTMLInputElement).value).toBe('eleven_v4_turbo'));
    expect(api.admin.resolveVoice).toHaveBeenCalledWith('mock-voice-lan');
    expect(screen.getByText(/Đã tự điền model eleven_v4_turbo/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Lưu' }));
    await waitFor(() => expect(api.admin.writeFile).toHaveBeenCalled());
    expect(savedVoice()).toEqual({ provider: 'elevenlabs', voiceId: 'mock-voice-lan', modelId: 'eleven_v4_turbo' });
  });

  it('the auto-filled model can be changed by hand, and a later pick fills it again', async () => {
    await openEditor('review-cua-hang');
    fireEvent.click(screen.getByLabelText('Template có giọng đọc (VO)'));
    const pick = (await screen.findByLabelText('Giọng')) as HTMLSelectElement;
    await waitFor(() => expect(pick.disabled).toBe(false));
    fireEvent.change(pick, { target: { value: 'mock-voice-mai' } });
    const model = screen.getByLabelText('Model giọng') as HTMLInputElement;
    await waitFor(() => expect(model.value).toBe('eleven_v4'));
    fireEvent.change(model, { target: { value: 'eleven_v3' } });
    expect(model.value).toBe('eleven_v3');
    fireEvent.change(pick, { target: { value: 'mock-voice-lan' } });
    await waitFor(() => expect(model.value).toBe('eleven_v4_turbo'));
  });

  it('only suggests models that speak Vietnamese (no eleven_multilingual_v2)', async () => {
    await openEditor('mo-hop');
    await screen.findByLabelText('Giọng');
    const options = Array.from(document.querySelectorAll('#voice-model-options option')).map((o) => (o as HTMLOptionElement).value);
    await waitFor(() => expect(options.length).toBeGreaterThan(0));
    expect(options).toContain('eleven_v4');
    expect(options).toContain('eleven_v4_turbo');
    expect(options).not.toContain('eleven_multilingual_v2');
  });

  it('"Nghe thử đúng cấu hình" sends the config as typed (voice, model, overrides, text) and shows the model that spoke', async () => {
    const play = vi.fn(async () => undefined);
    const created: Record<string, unknown>[] = [];
    vi.stubGlobal('Audio', function Audio(this: Record<string, unknown>) {
      created.push(this);
      this.play = play;
      this.pause = vi.fn();
    });
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:preview'), revokeObjectURL: vi.fn() }));
    await openEditor('mo-hop'); // already has voice mock-voice-mai
    await screen.findByLabelText('Giọng');
    fireEvent.change(screen.getByLabelText('Câu nghe thử (tuỳ chọn)'), { target: { value: 'Xin chào các mẹ' } });
    fireEvent.change(screen.getByLabelText('Tốc độ giọng'), { target: { value: '1.4' } });
    fireEvent.click(screen.getByRole('button', { name: 'Nghe thử đúng cấu hình' }));
    await waitFor(() => expect(api.admin.previewVoice).toHaveBeenCalled());
    const req = vi.mocked(api.admin.previewVoice).mock.calls[0]![0];
    expect(req).toMatchObject({ voice: { provider: 'elevenlabs', voiceId: 'mock-voice-mai', tempo: 1.4 }, text: 'Xin chào các mẹ' });
    // T-939: the preview is played at the configured speed, pitch kept
    await waitFor(() => expect(created[0]).toMatchObject({ playbackRate: 1.4, preservesPitch: true }));
    expect(await screen.findByText(/Bản nghe thử dùng model:/)).toBeTruthy();
    await waitFor(() => expect(play).toHaveBeenCalled());
    vi.unstubAllGlobals();
  });

  it('voice speed: shows the 1.3 default without writing it, then saves the chosen one', async () => {
    await openEditor('mo-hop');
    await screen.findByLabelText('Giọng');
    const slider = screen.getByLabelText('Tốc độ giọng') as HTMLInputElement;
    expect(slider.value).toBe('1.3');
    expect(screen.getByText('1.30x')).toBeTruthy();
    // this template already sets the ElevenLabs `speed`, so its box is still offered
    expect(screen.getByLabelText('Tốc độ ElevenLabs (0.7–1.2)')).toBeTruthy();
    fireEvent.change(slider, { target: { value: '1.15' } });
    expect(screen.getByText('1.15x')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Lưu' }));
    await waitFor(() => expect(api.admin.writeFile).toHaveBeenCalled());
    expect(savedVoice()).toMatchObject({ voiceId: 'mock-voice-mai', speed: 1.05, tempo: 1.15 });
  });

  it('a new voice block shows one speed control only (no ElevenLabs speed box)', async () => {
    await openEditor('review-cua-hang');
    fireEvent.click(screen.getByLabelText('Template có giọng đọc (VO)'));
    await screen.findByLabelText('Giọng');
    expect(screen.getByLabelText('Tốc độ giọng')).toBeTruthy();
    expect(screen.queryByLabelText('Tốc độ ElevenLabs (0.7–1.2)')).toBeNull();
  });

  it('a refused preview (rate limit) shows the message instead of playing', async () => {
    vi.mocked(api.admin.previewVoice).mockRejectedValue(new ApiError('RATE_LIMITED', 'Nghe thử quá nhanh, chờ một chút rồi thử lại.', 429));
    await openEditor('mo-hop');
    await screen.findByLabelText('Giọng');
    fireEvent.click(screen.getByRole('button', { name: 'Nghe thử đúng cấu hình' }));
    expect(await screen.findByText(/Nghe thử quá nhanh/)).toBeTruthy();
  });

  it('has no exact preview while the voice is still the placeholder', async () => {
    await openEditor('review-cua-hang');
    fireEvent.click(screen.getByLabelText('Template có giọng đọc (VO)'));
    await screen.findByLabelText('Giọng');
    expect(screen.queryByRole('button', { name: 'Nghe thử đúng cấu hình' })).toBeNull();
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
