'use client';

// "Ảnh bìa" of one template (T-915): upload an image, or pick one frame of the preview video
// (slider -> canvas -> cover.jpg, all in the browser). One step: the image is uploaded AND `cover`
// is written into template.json (no extra Save). `TemplateMediaControl` puts it next to the
// "Video xem trước" control and fills a missing cover automatically when a video is uploaded.
// Used by the template list (per row) and the editor (Hướng dẫn tab).
import { useEffect, useRef, useState } from 'react';
import { adminFileUrl, api } from '@/lib/api';
import { errorMessage } from '@/lib/api-error';
import {
  COVER_ACCEPT,
  applyTemplateCover,
  autoCoverFromVideo,
  coverFileName,
  validateCoverFile,
} from '@/lib/template-preview';
import { captureVideoFrame, defaultFrameTime, frameToJpeg, seekVideo } from '@/lib/video-frame';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { useToast } from '@/components/ui/toast';
import { TemplatePreviewControl } from './template-preview-control';

type CoverProps = {
  slug: string;
  /** `cover` file name stored in template.json, if any. */
  cover: string | undefined;
  /** `preview` video file name, if any (enables "Lấy ảnh từ video"). */
  preview: string | undefined;
  /** Template cannot be rewritten (e.g. invalid template.json). */
  disabled?: boolean;
  /** Bumped by the parent when the cover bytes changed behind this component's back (auto cover). */
  bust?: number;
  /** Called after the change is stored. */
  onChange: (cover: string) => void;
};

const BUTTON_CLASS =
  'inline-flex min-h-11 items-center rounded-full border border-border bg-surface-2 px-5 text-body font-semibold text-text transition ';

export function TemplateCoverControl({ slug, cover, preview, disabled = false, bust = 0, onChange }: CoverProps) {
  const toast = useToast();
  const [busy, setBusy] = useState<'upload' | 'load' | 'save' | null>(null);
  const [localBust, setLocalBust] = useState(0);
  const [broken, setBroken] = useState(false);
  // Frame picker: object URL of the downloaded preview video while the picker is open.
  const [source, setSource] = useState<string | null>(null);
  const [duration, setDuration] = useState(0);
  const [time, setTime] = useState(0);
  const videoRef = useRef<HTMLVideoElement>(null);
  const version = Math.max(bust, localBust);

  useEffect(() => {
    setBroken(false);
  }, [cover, version]);

  // Release the downloaded video when the picker closes / the preview changes / unmount.
  useEffect(() => {
    return () => {
      if (source) URL.revokeObjectURL(source);
    };
  }, [source]);

  useEffect(() => {
    setSource(null);
  }, [preview]);

  const url = cover ? `${adminFileUrl(`${slug}/${cover}`)}${version > 0 ? `&t=${version}` : ''}` : null;
  const locked = disabled || busy !== null;

  async function pick(file: File) {
    const problem = validateCoverFile(file);
    const name = coverFileName(file);
    if (problem || !name) {
      toast.show(problem ?? 'Chỉ nhận ảnh JPG, PNG hoặc WEBP.', 'error');
      return;
    }
    setBusy('upload');
    try {
      await applyTemplateCover(api.admin, slug, file, name, cover);
      setLocalBust(Date.now()); // same file name, new bytes
      onChange(name);
      toast.show('Đã áp dụng ảnh bìa.', 'success');
    } catch (err) {
      toast.show(errorMessage(err), 'error');
    } finally {
      setBusy(null);
    }
  }

  async function openPicker() {
    if (!preview) return;
    setBusy('load');
    try {
      const res = await fetch(adminFileUrl(`${slug}/${preview}`), { cache: 'no-store', credentials: 'include' });
      if (!res.ok) throw new Error('download failed');
      setSource(URL.createObjectURL(await res.blob()));
    } catch {
      toast.show('Chưa mở được video để lấy ảnh.', 'error');
    } finally {
      setBusy(null);
    }
  }

  function onMetadata() {
    const video = videoRef.current;
    if (!video) return;
    const total = Number.isFinite(video.duration) ? video.duration : 0;
    const start = defaultFrameTime(total);
    setDuration(total);
    setTime(start);
    video.currentTime = start;
  }

  function onSlide(value: number) {
    setTime(value);
    const video = videoRef.current;
    if (video) video.currentTime = value;
  }

  async function useFrame() {
    const video = videoRef.current;
    if (!video) return;
    setBusy('save');
    try {
      await seekVideo(video, time);
      const frame = await frameToJpeg(video);
      await applyTemplateCover(api.admin, slug, frame, 'cover.jpg', cover);
      setLocalBust(Date.now());
      onChange('cover.jpg');
      setSource(null);
      toast.show('Đã lấy ảnh bìa từ video.', 'success');
    } catch (err) {
      toast.show(errorMessage(err), 'error');
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-3" aria-label="Ảnh bìa">
      <div className="flex items-center gap-4">
        <div className="h-32 w-[72px] shrink-0 overflow-hidden rounded-field border border-border bg-surface-2">
          {url && !broken ? (
            <img
              key={url}
              src={url}
              alt=""
              className="size-full object-cover"
              onError={() => setBroken(true)}
            />
          ) : (
            <div className="flex size-full items-center justify-center px-1 text-center text-small text-muted">
              {url ? 'Không mở được' : 'Chưa có'}
            </div>
          )}
        </div>

        <div className="flex min-w-0 flex-col items-start gap-2">
          {cover && !broken ? <Chip tone="success">Đã có ảnh bìa</Chip> : <Chip tone="neutral">Chưa có ảnh bìa</Chip>}
          <div className="flex flex-wrap items-center gap-2">
            <label className={BUTTON_CLASS + (locked ? 'cursor-not-allowed opacity-50' : 'cursor-pointer hover:bg-border/60')}>
              {busy === 'upload' ? 'Đang tải…' : cover ? 'Đổi ảnh' : 'Tải ảnh bìa'}
              <input
                type="file"
                accept={COVER_ACCEPT}
                className="sr-only"
                disabled={locked}
                aria-label={`Chọn ảnh bìa cho ${slug}`}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = '';
                  if (file) void pick(file);
                }}
              />
            </label>
            <Button
              variant="secondary"
              loading={busy === 'load'}
              disabled={locked || !preview || source !== null}
              onClick={() => void openPicker()}
            >
              Lấy ảnh từ video
            </Button>
          </div>
          <p className="text-small text-muted">
            {preview ? 'JPG, PNG hoặc WEBP, tối đa 10 MB.' : 'Tải video xem trước để lấy ảnh từ video.'}
          </p>
        </div>
      </div>

      {source && (
        <div className="flex flex-col items-start gap-3 rounded-card border border-border bg-surface-2 p-3" aria-label="Chọn khung hình">
          <video
            ref={videoRef}
            src={source}
            muted
            playsInline
            preload="auto"
            className="max-h-64 w-auto max-w-full rounded-field bg-black"
            onLoadedMetadata={onMetadata}
            onError={() => {
              setSource(null);
              toast.show('Không đọc được video này.', 'error');
            }}
          />
          <div className="flex w-full max-w-sm items-center gap-3">
            <input
              type="range"
              min={0}
              max={duration > 0 ? duration : 0}
              step={0.05}
              value={Math.min(time, duration)}
              onChange={(event) => onSlide(Number(event.target.value))}
              aria-label="Chọn khung hình"
              disabled={busy === 'save' || duration <= 0}
              className="h-1 min-w-0 flex-1 cursor-pointer accent-primary"
            />
            <span className="shrink-0 text-small tabular-nums text-muted">{time.toFixed(1)}s</span>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" loading={busy === 'save'} onClick={() => void useFrame()}>
              Dùng khung này
            </Button>
            <Button variant="ghost" disabled={busy === 'save'} onClick={() => setSource(null)}>
              Huỷ
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

type MediaProps = {
  slug: string;
  cover: string | undefined;
  preview: string | undefined;
  disabled?: boolean;
  onCoverChange: (cover: string) => void;
  onPreviewChange: (preview: string | undefined) => void;
};

/** Cover + preview video of one template, with the "missing cover -> frame of the new video" rule. */
export function TemplateMediaControl({
  slug,
  cover,
  preview,
  disabled = false,
  onCoverChange,
  onPreviewChange,
}: MediaProps) {
  const toast = useToast();
  const [coverBust, setCoverBust] = useState(0);

  /** A video was just stored: no `cover` key in template.json -> take a frame; else keep the cover. */
  async function autoCover(file: File) {
    try {
      const name = await autoCoverFromVideo(api.admin, slug, file, (video) => captureVideoFrame(video));
      if (!name) return;
      setCoverBust(Date.now());
      onCoverChange(name);
      toast.show('Đã lấy 1 khung hình làm ảnh bìa.', 'success');
    } catch {
      toast.show('Chưa tự tạo được ảnh bìa. Bấm "Lấy ảnh từ video".', 'info');
    }
  }

  return (
    <div className="flex flex-col gap-5 xl:flex-row xl:gap-8">
      <TemplateCoverControl
        slug={slug}
        cover={cover}
        preview={preview}
        disabled={disabled}
        bust={coverBust}
        onChange={onCoverChange}
      />
      <TemplatePreviewControl
        slug={slug}
        preview={preview}
        disabled={disabled}
        onChange={onPreviewChange}
        onUploaded={(file) => void autoCover(file)}
      />
    </div>
  );
}
