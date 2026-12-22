'use client';

// "Giọng đọc (VO)" card of the template editor (T-922/T-925, contracts/14). Turns `template.json › voice`
// on/off, picks an ElevenLabs voice from `GET /api/admin/voices` (with a preview button), and keeps the
// model + fine-tuning under "Nâng cao". A load failure (key not configured…) falls back to typing the
// `voiceId` by hand. The placeholder `voiceId` counts as "not chosen yet" (the editor blocks saving then).
import { useEffect, useRef, useState } from 'react';
import { Play, Square } from 'lucide-react';
import {
  ELEVENLABS_DEFAULT_MODEL_ID,
  VOICE_ID_PLACEHOLDER,
  isVoicePlaceholder,
  type VoiceConfig,
  type VoiceDto,
} from '@ugc/core';
import { api, mediaUrl } from '@/lib/api';
import { errorMessage } from '@/lib/api-error';
import { Button } from '@/components/ui/button';
import {
  AdminCheckbox,
  AdminField,
  AdminSectionHeader,
  AdminSelect,
  AdminTextInput,
} from './admin-controls';

const MODEL_SUGGESTIONS = [ELEVENLABS_DEFAULT_MODEL_ID, 'eleven_turbo_v2_5', 'eleven_flash_v2_5'] as const;

/** Voice picked from a toggle: the placeholder until the admin chooses (the editor refuses to save it). */
export function newVoiceConfig(): VoiceConfig {
  return { provider: 'elevenlabs', voiceId: VOICE_ID_PLACEHOLDER };
}

/** "Nữ · Việt" style caption from the provider tags (values only, short). */
export function voiceLabelText(voice: VoiceDto): string {
  const tags = Object.values(voice.labels ?? {}).filter((value) => value.trim().length > 0);
  return tags.length > 0 ? `${voice.name} · ${tags.slice(0, 3).join(', ')}` : voice.name;
}

/** A numeric text box that may be empty (= option omitted); keeps what is typed ("0." stays "0."). */
function OptionalNumber({
  id,
  value,
  onChange,
  placeholder,
}: {
  id: string;
  value: number | undefined;
  onChange(next: number | undefined): void;
  placeholder?: string;
}) {
  const [text, setText] = useState(value === undefined ? '' : String(value));
  useEffect(() => {
    // Follow outside changes (restore / reload) but never fight the user's own typing.
    const typed = text.trim() === '' ? undefined : Number(text);
    if (typed !== value) setText(value === undefined ? '' : String(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return (
    <AdminTextInput
      id={id}
      inputMode="text"
      value={text}
      {...(placeholder ? { placeholder } : {})}
      onChange={(next) => {
        setText(next);
        if (next.trim() === '') return onChange(undefined);
        const parsed = Number(next.replace(',', '.'));
        if (Number.isFinite(parsed)) onChange(parsed);
      }}
    />
  );
}

export type TemplateVoiceCardProps = {
  voice: VoiceConfig | undefined;
  onChange(voice: VoiceConfig | undefined): void;
  issueFor(path: string): string | undefined;
};

export function TemplateVoiceCard({ voice, onChange, issueFor }: TemplateVoiceCardProps) {
  const enabled = voice !== undefined;
  const [voices, setVoices] = useState<VoiceDto[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [playError, setPlayError] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  /** Last config while the toggle is off, so turning it on again restores the choice. */
  const remembered = useRef<VoiceConfig | undefined>(undefined);

  // Load the voice list only once VO is on (templates without voice never hit the endpoint).
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    setLoadError(null);
    setVoices(null);
    api.admin.listVoices().then(
      (res) => {
        if (active) setVoices(res.voices);
      },
      (err) => {
        if (active) setLoadError(errorMessage(err));
      },
    );
    return () => {
      active = false;
    };
  }, [enabled, attempt]);

  function stopAudio() {
    audioRef.current?.pause();
    audioRef.current = null;
    setPlaying(false);
  }

  // Stop the sample when the chosen voice changes, VO is turned off, or the card goes away.
  const voiceId = voice?.voiceId;
  useEffect(() => stopAudio, [voiceId, enabled]);

  const placeholder = voice ? isVoicePlaceholder(voice) : false;
  const selected = voices?.find((v) => v.voiceId === voiceId);
  const previewUrl = mediaUrl(selected?.previewUrl ?? null);
  const manual = enabled && (loadError !== null || (voices !== null && voices.length === 0));

  function patch(next: Partial<VoiceConfig>) {
    if (voice) onChange({ ...voice, ...next });
  }
  function patchNumber(key: 'stability' | 'similarityBoost' | 'style' | 'speed', value: number | undefined) {
    if (!voice) return;
    const { [key]: _drop, ...rest } = voice;
    onChange(value === undefined ? rest : { ...rest, [key]: value });
  }

  function togglePreview() {
    if (playing) return stopAudio();
    if (!previewUrl) return;
    setPlayError(null);
    const audio = new Audio(previewUrl);
    audioRef.current = audio;
    audio.onended = () => setPlaying(false);
    audio.onerror = () => {
      setPlaying(false);
      setPlayError('Không phát được bản nghe thử.');
    };
    setPlaying(true);
    audio.play().catch(() => {
      setPlaying(false);
      setPlayError('Không phát được bản nghe thử.');
    });
  }

  const options = (voices ?? []).map((v) => ({ value: v.voiceId, label: voiceLabelText(v) }));
  if (voiceId && !placeholder && voices && !selected) {
    options.unshift({ value: voiceId, label: `Giọng đang dùng (${voiceId})` });
  }

  return (
    <section aria-label="Giọng đọc">
      <AdminSectionHeader
        title="Giọng đọc (VO)"
        hint="Video chỉ có nhạc nền; lời thoại do agent viết, đọc bằng giọng bạn chọn rồi ghép vào video"
      />
      <AdminCheckbox
        label="Template có giọng đọc (VO)"
        checked={enabled}
        onChange={(on) => {
          if (on) onChange(remembered.current ?? newVoiceConfig());
          else {
            remembered.current = voice;
            stopAudio();
            onChange(undefined);
          }
        }}
      />

      {voice && (
        <div className="mt-3 space-y-4">
          {!manual && (
            <AdminField
              label="Giọng"
              htmlFor="voice-pick"
              hint={voices === null ? 'Đang tải danh sách giọng…' : undefined}
              error={issueFor('voice.voiceId')}
            >
              <div className="flex flex-wrap items-center gap-2">
                <AdminSelect
                  id="voice-pick"
                  className="min-w-0 flex-1"
                  value={placeholder ? '' : voice.voiceId}
                  placeholder={voices === null ? 'Đang tải…' : 'Chọn giọng'}
                  disabled={voices === null}
                  options={options}
                  onChange={(next) => {
                    setPlayError(null);
                    patch({ voiceId: next });
                  }}
                />
                <Button
                  icon={playing ? <Square className="size-4" aria-hidden /> : <Play className="size-4" aria-hidden />}
                  disabled={!previewUrl && !playing}
                  onClick={togglePreview}
                  aria-label={playing ? 'Dừng nghe thử' : 'Nghe thử giọng'}
                >
                  {playing ? 'Dừng' : 'Nghe thử'}
                </Button>
              </div>
              {playError && (
                <p role="alert" className="text-small text-danger">
                  {playError}
                </p>
              )}
              {!playError && selected && !previewUrl && (
                <p className="text-small text-muted/80">Giọng này chưa có bản nghe thử.</p>
              )}
            </AdminField>
          )}

          {manual && (
            <div className="space-y-2">
              <p role="alert" className="rounded-field border border-danger/40 bg-danger/10 px-3 py-2 text-small text-danger">
                {loadError
                  ? `Chưa tải được danh sách giọng: ${loadError}`
                  : 'Chưa có giọng nào trong danh sách.'}{' '}
                Có thể nhập tay mã giọng (voiceId) bên dưới.
              </p>
              <AdminField
                label="Mã giọng (voiceId)"
                htmlFor="voice-id"
                hint="Lấy ở trang ElevenLabs › Voices"
                error={issueFor('voice.voiceId')}
              >
                <AdminTextInput
                  id="voice-id"
                  value={placeholder ? '' : voice.voiceId}
                  maxLength={64}
                  placeholder="VD: 21m00Tcm4TlvDq8ikWAM"
                  onChange={(next) => patch({ voiceId: next.trim() === '' ? VOICE_ID_PLACEHOLDER : next.trim() })}
                />
              </AdminField>
              <Button variant="ghost" onClick={() => setAttempt((n) => n + 1)}>
                Tải lại danh sách giọng
              </Button>
            </div>
          )}

          <details className="group rounded-field border border-border bg-surface-2 px-3 py-2">
            <summary className="cursor-pointer list-none text-small font-semibold text-muted">Nâng cao</summary>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <AdminField
                label="Model giọng"
                htmlFor="voice-model"
                hint={`Để trống = mặc định (${ELEVENLABS_DEFAULT_MODEL_ID})`}
                error={issueFor('voice.modelId')}
                className="sm:col-span-2"
              >
                <input
                  id="voice-model"
                  className="field"
                  list="voice-model-options"
                  value={voice.modelId ?? ''}
                  maxLength={100}
                  placeholder={ELEVENLABS_DEFAULT_MODEL_ID}
                  onChange={(event) => {
                    const next = event.target.value.trim();
                    if (!voice) return;
                    const { modelId: _drop, ...rest } = voice;
                    onChange(next ? { ...rest, modelId: next } : rest);
                  }}
                />
                <datalist id="voice-model-options">
                  {MODEL_SUGGESTIONS.map((model) => (
                    <option key={model} value={model} />
                  ))}
                </datalist>
              </AdminField>
              <AdminField label="Độ ổn định (0–1)" htmlFor="voice-stability" error={issueFor('voice.stability')}>
                <OptionalNumber
                  id="voice-stability"
                  value={voice.stability}
                  onChange={(v) => patchNumber('stability', v)}
                  placeholder="Mặc định"
                />
              </AdminField>
              <AdminField label="Độ tương đồng (0–1)" htmlFor="voice-similarity" error={issueFor('voice.similarityBoost')}>
                <OptionalNumber
                  id="voice-similarity"
                  value={voice.similarityBoost}
                  onChange={(v) => patchNumber('similarityBoost', v)}
                  placeholder="Mặc định"
                />
              </AdminField>
              <AdminField label="Phong cách (0–1)" htmlFor="voice-style" error={issueFor('voice.style')}>
                <OptionalNumber
                  id="voice-style"
                  value={voice.style}
                  onChange={(v) => patchNumber('style', v)}
                  placeholder="Mặc định"
                />
              </AdminField>
              <AdminField label="Tốc độ (0.7–1.2)" htmlFor="voice-speed" error={issueFor('voice.speed')}>
                <OptionalNumber
                  id="voice-speed"
                  value={voice.speed}
                  onChange={(v) => patchNumber('speed', v)}
                  placeholder="Mặc định (1)"
                />
              </AdminField>
            </div>
          </details>
        </div>
      )}
    </section>
  );
}
