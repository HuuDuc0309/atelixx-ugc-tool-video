'use client';

// "Video xem trước" of one template: status, small player, upload / replace / remove.
// One step: picking a file uploads it AND writes `preview` into template.json (no extra Save).
// Used by the template list (per card) and the editor (Hướng dẫn tab).
import { useEffect, useRef, useState } from 'react';
import { Play } from 'lucide-react';
import { adminFileUrl, api } from '@/lib/api';
import { errorMessage } from '@/lib/api-error';
import {
  PREVIEW_ACCEPT,
  applyTemplatePreview,
  removeTemplatePreview,
  validatePreviewFile,
} from '@/lib/template-preview';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { useToast } from '@/components/ui/toast';

type Props = {
  slug: string;
  /** `preview` file name stored in template.json, if any. */
  preview: string | undefined;
  /** Template cannot be rewritten (e.g. invalid template.json). */
  disabled?: boolean;
  /** Called after the change is stored. */
  onChange: (preview: string | undefined) => void;
  /** Called after an upload is stored, with the picked file (T-915: auto cover from a video frame). */
  onUploaded?: (file: File) => void;
};

export function TemplatePreviewControl({ slug, preview, disabled = false, onChange, onUploaded }: Props) {
  const toast = useToast();
  const [busy, setBusy] = useState<'upload' | 'remove' | null>(null);
  const [bust, setBust] = useState(0);
  const [broken, setBroken] = useState(false);
  const [playing, setPlaying] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    setBroken(false);
    setPlaying(false);
  }, [preview, bust]);

  const url = preview
    ? `${adminFileUrl(`${slug}/${preview}`)}${bust > 0 ? `&t=${bust}` : ''}`
    : null;

  async function pick(file: File) {
    const problem = validatePreviewFile(file);
    if (problem) {
      toast.show(problem, 'error');
      return;
    }
    setBusy('upload');
    try {
      const name = await applyTemplatePreview(api.admin, slug, file, preview);
      setBust(Date.now()); // same file name, new bytes
      onChange(name);
      toast.show('Đã áp dụng video xem trước.', 'success');
      onUploaded?.(file);
    } catch (err) {
      toast.show(errorMessage(err), 'error');
    } finally {
      setBusy(null);
    }
  }

  async function remove() {
    if (!preview) return;
    if (!window.confirm('Xoá video xem trước của mẫu này?')) return;
    setBusy('remove');
    try {
      await removeTemplatePreview(api.admin, slug, preview);
      onChange(undefined);
      toast.show('Đã xoá video xem trước.', 'success');
    } catch (err) {
      toast.show(errorMessage(err), 'error');
    } finally {
      setBusy(null);
    }
  }

  function togglePlay() {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      video.muted = true;
      void video.play().catch(() => setBroken(true));
    } else {
      video.pause();
    }
  }

  const locked = disabled || busy !== null;

  return (
    <div className="flex items-center gap-4" aria-label="Video xem trước">
      <button
        type="button"
        onClick={togglePlay}
        disabled={!url || broken}
        aria-label={playing ? 'Tạm dừng video xem trước' : 'Xem video xem trước'}
        className="group relative h-32 w-[72px] shrink-0 overflow-hidden rounded-field border border-border bg-surface-2 disabled:cursor-default"
      >
        {url && !broken ? (
          <>
            <video
              ref={videoRef}
              key={url}
              src={url}
              muted
              loop
              playsInline
              preload="metadata"
              className="size-full object-cover"
              onPlay={() => setPlaying(true)}
              onPause={() => setPlaying(false)}
              onError={() => setBroken(true)}
            />
            {!playing && (
              <span className="absolute inset-0 flex items-center justify-center bg-black/30">
                <Play className="size-6 text-white" aria-hidden />
              </span>
            )}
          </>
        ) : (
          <span className="flex size-full items-center justify-center px-1 text-center text-small text-muted">
            {url ? 'Không mở được' : 'Chưa có'}
          </span>
        )}
      </button>

      <div className="flex min-w-0 flex-col items-start gap-2">
        {preview ? <Chip tone="success">Đã có video</Chip> : <Chip tone="neutral">Chưa có video</Chip>}
        <div className="flex flex-wrap items-center gap-2">
          <label
            className={
              'inline-flex min-h-11 items-center rounded-full border border-border bg-surface-2 px-5 text-body font-semibold text-text transition ' +
              (locked ? 'cursor-not-allowed opacity-50' : 'cursor-pointer hover:bg-border/60')
            }
          >
            {busy === 'upload' ? 'Đang tải…' : preview ? 'Đổi video' : 'Tải video'}
            <input
              type="file"
              accept={PREVIEW_ACCEPT}
              className="sr-only"
              disabled={locked}
              aria-label={`Chọn video xem trước cho ${slug}`}
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (file) void pick(file);
              }}
            />
          </label>
          {preview && (
            <Button variant="ghost" loading={busy === 'remove'} disabled={locked} onClick={() => void remove()}>
              Xoá
            </Button>
          )}
        </div>
        <p className="text-small text-muted">MP4 hoặc WEBM, tối đa 50 MB. Tải xong là áp dụng ngay.</p>
      </div>
    </div>
  );
}
