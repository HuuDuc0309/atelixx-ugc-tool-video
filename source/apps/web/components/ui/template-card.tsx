// TemplateCard: 9:16 poster + name (+ sample-video duration badge). Home gallery (contracts/13 §2).
// No cover but a preview video → the poster is the video's first frame (paused, never autoplays).
// Hover (mouse only) plays the preview video on top of the poster. The parent owns "who is
// playing" so only one card plays at a time; the <video> exists only while playing, so nothing
// is downloaded for cards nobody hovers.
'use client';

import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { Film } from 'lucide-react';
import type { PublicTemplateDto } from '@ugc/core';
import { cn } from '@/lib/cn';
import { mediaUrl } from '@/lib/api';
import { formatClock } from '@/lib/format';

export type TemplateCardProps = {
  template: PublicTemplateDto;
  /** True while this card is the one playing its preview (parent decides). */
  playing?: boolean;
  /** Mouse hover started / ended (touch and pen never call these). */
  onHoverStart?: () => void;
  onHoverEnd?: () => void;
  /** Click / tap / Enter opens the template modal. */
  onSelect: () => void;
  disabled?: boolean;
  className?: string;
};

/** Touch and pen taps must open the modal, never autoplay: only real mouse hover counts. */
function isMouse(event: PointerEvent): boolean {
  return event.pointerType !== 'touch' && event.pointerType !== 'pen';
}

export function TemplateCard({
  template,
  playing = false,
  onHoverStart,
  onHoverEnd,
  onSelect,
  disabled = false,
  className,
}: TemplateCardProps) {
  const cover = mediaUrl(template.coverUrl);
  const preview = mediaUrl(template.previewUrl);
  const clock = preview ? formatClock(template.previewDurationSec) : null;
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const showVideo = playing && !!preview && !failed;
  // T-915: no cover → first frame of the preview as the poster (`#t=0.1` makes browsers paint it).
  const frameSrc = !cover && preview && !failed ? `${preview}#t=0.1` : null;
  const videoRef = useRef<HTMLVideoElement>(null);

  // Back to the poster whenever playback stops, so the next hover fades in cleanly.
  useEffect(() => {
    if (!playing) setReady(false);
  }, [playing]);

  // A new preview file (or a previous load error) must not keep the card on the poster forever.
  useEffect(() => {
    setFailed(false);
  }, [preview]);

  // Autoplay policy: force `muted` BEFORE play(); a rejected play() just leaves the poster.
  useEffect(() => {
    const video = videoRef.current;
    if (!showVideo || !video) return;
    video.muted = true;
    video.defaultMuted = true;
    const attempt: Promise<void> | undefined = video.play();
    attempt?.catch(() => undefined);
    return () => video.pause();
  }, [showVideo]);

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-label={template.name}
      disabled={disabled}
      onPointerEnter={(event) => isMouse(event) && onHoverStart?.()}
      onPointerLeave={(event) => isMouse(event) && onHoverEnd?.()}
      className={cn(
        'group block w-full rounded-card text-left outline-none transition focus-visible:ring-2 focus-visible:ring-primary',
        disabled && 'pointer-events-none opacity-60',
        className,
      )}
    >
      <div className="relative aspect-[9/16] overflow-hidden rounded-card bg-surface-2">
        {cover ? (
          <img
            src={cover}
            alt=""
            className="size-full object-cover"
            draggable={false}
            loading="lazy"
          />
        ) : frameSrc ? (
          <video
            src={frameSrc}
            muted
            playsInline
            preload="metadata"
            aria-hidden
            tabIndex={-1}
            onError={() => setFailed(true)}
            className="pointer-events-none size-full object-cover"
          />
        ) : (
          <div className="flex size-full items-center justify-center bg-gradient-to-br from-primary-soft to-surface-2 text-primary">
            <Film className="size-8" aria-hidden />
          </div>
        )}
        {showVideo && (
          <video
            ref={videoRef}
            src={preview}
            muted
            loop
            autoPlay
            playsInline
            preload="auto"
            aria-hidden
            tabIndex={-1}
            onPlaying={() => setReady(true)}
            onError={() => setFailed(true)}
            className={cn(
              'absolute inset-0 size-full object-cover transition-opacity duration-200',
              ready ? 'opacity-100' : 'opacity-0',
            )}
          />
        )}
        {clock && (
          <span className="absolute bottom-2 left-2 rounded-full bg-bg/80 px-2 py-0.5 text-small font-medium text-text backdrop-blur">
            {clock}
          </span>
        )}
      </div>
      <h3 className="mt-3 line-clamp-2 text-body font-semibold text-text">{template.name}</h3>
    </button>
  );
}
