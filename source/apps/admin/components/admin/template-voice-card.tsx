'use client';

// "Giọng đọc (VO)" card of the template editor (T-922/T-925/T-928, contracts/14). Turns `template.json › voice`
// on/off, picks an ElevenLabs voice from `GET /api/admin/voices` (with a preview button), and keeps the
// model + fine-tuning under "Nâng cao". A load failure (key not configured…) falls back to typing the
// `voiceId` by hand. The placeholder `voiceId` counts as "not chosen yet" (the editor blocks saving then).
// T-928: picking a voice AUTO-FILLS the right `modelId` (the model the voice is verified with for Vietnamese,
// `GET /api/admin/voices/:id`; still editable), the model suggestions only list models that speak Vietnamese,
// and "Nghe thử đúng cấu hình" plays a real clip made through the exact production path (model, language,
// only the overridden settings) so the admin can check it matches before running a video.
// T-939: "Tốc độ giọng" (`voice.tempo`, default 1.3) is how fast video-service plays the voice in the video; the
// preview plays at the same speed (browser `playbackRate`, pitch kept). ElevenLabs' own `speed` is all but
// ignored by v4 models, so its box only appears for a template that already sets it.
import { useEffect, useRef, useState } from 'react';
import { Play, Square } from 'lucide-react';
import {
  ELEVENLABS_DEFAULT_MODEL_ID,
  ELEVENLABS_VI_MODELS,
  VOICE_ID_PLACEHOLDER,
  VOICE_PREVIEW_MAX_CHARS,
  VOICE_TEMPO_MAX,
  VOICE_TEMPO_MIN,
  isVoicePlaceholder,
  resolveVoiceTempo,
  type VoiceConfig,
  type VoiceDto,
  type VoiceModelInfo,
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

/** Used until the list loads (or when it cannot): the models that speak Vietnamese. `eleven_multilingual_v2` does not. */
const FALLBACK_MODELS: VoiceModelInfo[] = ELEVENLABS_VI_MODELS.map((m) => ({
  modelId: m.modelId,
  name: m.name,
  languages: ['vi'],
  costMultiplier: m.costMultiplier,
  maxChars: m.maxChars,
}));

/** Voice picked from a toggle: the placeholder until the admin chooses (the editor refuses to save it). */
export function newVoiceConfig(): VoiceConfig {
  return { provider: 'elevenlabs', voiceId: VOICE_ID_PLACEHOLDER };
}

/** "Nữ · Việt" style caption from the provider tags (values only, short). */
export function voiceLabelText(voice: VoiceDto): string {
  const tags = Object.values(voice.labels ?? {}).filter((value) => value.trim().length > 0);
  return tags.length > 0 ? `${voice.name} · ${tags.slice(0, 3).join(', ')}` : voice.name;
}

/** Play `audio` at the template's voice speed, keeping the pitch (what video-service does with `atempo`). */
function applyTempo(audio: HTMLAudioElement, tempo: number): void {
  audio.preservesPitch = true;
  audio.defaultPlaybackRate = tempo;
  audio.playbackRate = tempo;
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
  const [models, setModels] = useState<VoiceModelInfo[]>(FALLBACK_MODELS);
  const [defaultModelId, setDefaultModelId] = useState<string>(ELEVENLABS_DEFAULT_MODEL_ID);
  /** What the auto-fill decided for the current voice (shown under the model field). */
  const [autoNote, setAutoNote] = useState<string | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [previewText, setPreviewText] = useState('');
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewModel, setPreviewModel] = useState<string | null>(null);
  const latestVoice = useRef<VoiceConfig | undefined>(voice);
  latestVoice.current = voice;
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
        if (!active) return;
        setVoices(res.voices);
        if (res.models && res.models.length > 0) setModels(res.models);
        if (res.defaultModelId) setDefaultModelId(res.defaultModelId);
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
  /**
   * After the admin picks/types a voice: ask the api which model the voice is verified with for Vietnamese and
   * put it in `modelId` (still editable). A failed lookup changes nothing (the api falls back to the default).
   */
  function autoFillModel(nextVoiceId: string) {
    setAutoNote(null);
    api.admin.resolveVoice(nextVoiceId).then(
      (res) => {
        const current = latestVoice.current;
        if (!current || current.voiceId !== nextVoiceId) return; // the admin moved on
        onChange({ ...current, modelId: res.suggestedModelId });
        setAutoNote(
          res.source === 'voice_verified'
            ? `Đã tự điền model ${res.suggestedModelId}: giọng này được xác nhận tiếng Việt với model đó.`
            : `Đã điền model mặc định ${res.suggestedModelId} (chưa biết model riêng của giọng này).`,
        );
      },
      () => setAutoNote(null),
    );
  }

  /** "Nghe thử đúng cấu hình": a real clip through the production path with the config as typed now. */
  async function previewExact() {
    if (!voice || isVoicePlaceholder(voice) || previewing) return;
    stopAudio();
    setPreviewError(null);
    setPreviewModel(null);
    setPreviewing(true);
    try {
      const text = previewText.trim();
      const { blob, modelId } = await api.admin.previewVoice({ voice, ...(text ? { text } : {}) });
      setPreviewModel(modelId);
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      applyTempo(audio, resolveVoiceTempo(voice));
      audioRef.current = audio;
      const done = () => {
        setPlaying(false);
        URL.revokeObjectURL(url);
      };
      audio.onended = done;
      audio.onerror = () => {
        done();
        setPreviewError('Không phát được bản nghe thử.');
      };
      setPlaying(true);
      await audio.play().catch(() => {
        done();
        setPreviewError('Không phát được bản nghe thử.');
      });
    } catch (err) {
      setPreviewError(errorMessage(err));
    } finally {
      setPreviewing(false);
    }
  }

  // Keep the legacy ElevenLabs `speed` box once seen, so clearing it does not make it vanish mid-typing.
  const sawSpeed = useRef(false);
  if (voice?.speed !== undefined) sawSpeed.current = true;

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
                    setPreviewError(null);
                    patch({ voiceId: next });
                    if (next) autoFillModel(next);
                  }}
                />
                <Button
                  icon={playing ? <Square className="size-4" aria-hidden /> : <Play className="size-4" aria-hidden />}
                  disabled={!previewUrl && !playing}
                  onClick={togglePreview}
                  aria-label={playing ? 'Dừng nghe thử' : 'Nghe mẫu của giọng'}
                >
                  {playing ? 'Dừng' : 'Nghe mẫu'}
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
                  onBlur={() => {
                    const typed = latestVoice.current?.voiceId;
                    if (typed && typed !== VOICE_ID_PLACEHOLDER) autoFillModel(typed);
                  }}
                />
              </AdminField>
              <Button variant="ghost" onClick={() => setAttempt((n) => n + 1)}>
                Tải lại danh sách giọng
              </Button>
            </div>
          )}

          <AdminField
            label="Tốc độ giọng"
            htmlFor="voice-tempo"
            hint={`1.0 = tự nhiên, tối đa ${VOICE_TEMPO_MAX}. Nghe thử để chọn.`}
            error={issueFor('voice.tempo')}
          >
            <div className="flex w-full max-w-sm items-center gap-3">
              <input
                id="voice-tempo"
                type="range"
                min={VOICE_TEMPO_MIN}
                max={VOICE_TEMPO_MAX}
                step={0.05}
                value={resolveVoiceTempo(voice)}
                onChange={(event) => patch({ tempo: Number(event.target.value) })}
                className="h-1 min-w-0 flex-1 cursor-pointer accent-primary"
              />
              <span className="shrink-0 text-small tabular-nums text-muted">{resolveVoiceTempo(voice).toFixed(2)}x</span>
            </div>
          </AdminField>

          {!placeholder && (
            <div className="space-y-2 rounded-field border border-border bg-surface-2 px-3 py-3">
              <AdminField
                label="Câu nghe thử (tuỳ chọn)"
                htmlFor="voice-preview-text"
                hint={`Để trống = câu mẫu. Tối đa ${VOICE_PREVIEW_MAX_CHARS} ký tự.`}
              >
                <AdminTextInput
                  id="voice-preview-text"
                  value={previewText}
                  maxLength={VOICE_PREVIEW_MAX_CHARS}
                  placeholder="Xin chào, đây là giọng đọc thử…"
                  onChange={setPreviewText}
                />
              </AdminField>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  disabled={previewing}
                  onClick={() => void previewExact()}
                  icon={<Play className="size-4" aria-hidden />}
                >
                  {previewing ? 'Đang tạo bản nghe thử…' : 'Nghe thử đúng cấu hình'}
                </Button>
                <span className="text-small text-muted/80">
                  Tạo clip thật bằng đúng giọng, model, thông số và tốc độ đang chọn (mất một ít phí ElevenLabs).
                </span>
              </div>
              {previewModel && !previewError && (
                <p className="text-small text-muted">Bản nghe thử dùng model: {previewModel}</p>
              )}
              {previewError && (
                <p role="alert" className="text-small text-danger">
                  {previewError}
                </p>
              )}
            </div>
          )}

          <details className="group rounded-field border border-border bg-surface-2 px-3 py-2">
            <summary className="cursor-pointer list-none text-small font-semibold text-muted">Nâng cao</summary>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <AdminField
                label="Model giọng"
                htmlFor="voice-model"
                hint={`Tự điền khi chọn giọng. Để trống = api tự chọn theo giọng, cuối cùng là ${defaultModelId}. Chỉ gợi ý model có tiếng Việt.`}
                error={issueFor('voice.modelId')}
                className="sm:col-span-2"
              >
                <input
                  id="voice-model"
                  className="field"
                  list="voice-model-options"
                  value={voice.modelId ?? ''}
                  maxLength={100}
                  placeholder={defaultModelId}
                  onChange={(event) => {
                    const next = event.target.value.trim();
                    setAutoNote(null);
                    if (!voice) return;
                    const { modelId: _drop, ...rest } = voice;
                    onChange(next ? { ...rest, modelId: next } : rest);
                  }}
                />
                <datalist id="voice-model-options">
                  {models.map((model) => (
                    <option key={model.modelId} value={model.modelId}>
                      {`${model.name} (×${model.costMultiplier})`}
                    </option>
                  ))}
                </datalist>
                {autoNote && <p className="mt-1 text-small text-muted">{autoNote}</p>}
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
              {sawSpeed.current && (
                <AdminField
                  label="Tốc độ ElevenLabs (0.7–1.2)"
                  htmlFor="voice-speed"
                  hint="Model v4 gần như bỏ qua ô này. Muốn đọc nhanh hơn, dùng “Tốc độ giọng” ở trên."
                  error={issueFor('voice.speed')}
                >
                  <OptionalNumber
                    id="voice-speed"
                    value={voice.speed}
                    onChange={(v) => patchNumber('speed', v)}
                    placeholder="Mặc định (1)"
                  />
                </AdminField>
              )}
            </div>
          </details>
        </div>
      )}
    </section>
  );
}
