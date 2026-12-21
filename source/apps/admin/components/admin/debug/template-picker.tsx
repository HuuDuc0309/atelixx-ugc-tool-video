'use client';

// Template gallery of the debug screen (T-913): 9:16 cards like the customer home, hover plays
// the preview video (one at a time, after a short delay, never with reduced motion). Copy of the
// customer grid/card adapted to admin data: covers/previews come from the work_space files route
// (`adminFileUrl`), disabled templates stay selectable (marked "Tắt").
import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react';
import { Film } from 'lucide-react';
import type { Template } from '@ugc/core';
import { adminFileUrl } from '@/lib/api';
import { cn } from '@/lib/cn';
import { usePrefersReducedMotion } from '@/lib/use-reduced-motion';
import { Chip } from '@/components/ui/chip';

/** Hover must rest this long before the preview video is requested. */
export const HOVER_PLAY_DELAY_MS = 150;

export function templateCoverUrl(template: Pick<Template, 'slug' | 'cover'>): string | null {
  return template.cover ? adminFileUrl(`templates/${template.slug}/${template.cover}`) : null;
}

export function templatePreviewUrl(template: Pick<Template, 'slug' | 'preview'>): string | null {
  return template.preview ? adminFileUrl(`templates/${template.slug}/${template.preview}`) : null;
}

/** Touch and pen taps must open the dialog, never autoplay: only real mouse hover counts. */
function isMouse(event: PointerEvent): boolean {
  return event.pointerType !== 'touch' && event.pointerType !== 'pen';
}

function TemplateCard({
  template,
  playing,
  onHoverStart,
  onHoverEnd,
  onSelect,
}: {
  template: Template;
  playing: boolean;
  onHoverStart(): void;
  onHoverEnd(): void;
  onSelect(): void;
}) {
  const cover = templateCoverUrl(template);
  const preview = templatePreviewUrl(template);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const showVideo = playing && !!preview && !failed;

  useEffect(() => {
    if (!playing) setReady(false);
  }, [playing]);

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-label={template.name}
      onPointerEnter={(event) => isMouse(event) && onHoverStart()}
      onPointerLeave={(event) => isMouse(event) && onHoverEnd()}
      className="group block w-full rounded-card text-left outline-none transition focus-visible:ring-2 focus-visible:ring-primary"
    >
      <div className="relative aspect-[9/16] overflow-hidden rounded-card bg-surface-2">
        {cover ? (
          <img src={cover} alt="" className="size-full object-cover" draggable={false} loading="lazy" />
        ) : (
          <div className="flex size-full items-center justify-center bg-gradient-to-br from-primary-soft to-surface-2 text-primary">
            <Film className="size-8" aria-hidden />
          </div>
        )}
        {showVideo && (
          <video
            src={preview ?? undefined}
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
        {!template.enabled && (
          <span className="absolute left-2 top-2">
            <Chip tone="neutral">Đang tắt</Chip>
          </span>
        )}
      </div>
      <h3 className="mt-3 line-clamp-2 text-body font-semibold text-text">{template.name}</h3>
      <p className="truncate font-mono text-small text-muted">{template.slug}</p>
    </button>
  );
}

const GRID_CLASS = 'grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-x-4 lg:grid-cols-4 xl:grid-cols-5';

export function TemplatePicker({ templates, onSelect }: { templates: Template[]; onSelect(slug: string): void }) {
  const reducedMotion = usePrefersReducedMotion();
  const [playingSlug, setPlayingSlug] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimer = useCallback(() => {
    if (timer.current !== null) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  }, []);

  const hoverStart = useCallback(
    (slug: string) => {
      clearTimer();
      if (reducedMotion) return;
      timer.current = setTimeout(() => setPlayingSlug(slug), HOVER_PLAY_DELAY_MS);
    },
    [clearTimer, reducedMotion],
  );

  const hoverEnd = useCallback(
    (slug: string) => {
      clearTimer();
      setPlayingSlug((current) => (current === slug ? null : current));
    },
    [clearTimer],
  );

  useEffect(() => clearTimer, [clearTimer]);

  return (
    <ul className={GRID_CLASS}>
      {templates.map((template) => (
        <li key={template.slug} className="min-w-0">
          <TemplateCard
            template={template}
            playing={playingSlug === template.slug}
            onHoverStart={() => hoverStart(template.slug)}
            onHoverEnd={() => hoverEnd(template.slug)}
            onSelect={() => {
              clearTimer();
              setPlayingSlug(null);
              onSelect(template.slug);
            }}
          />
        </li>
      ))}
    </ul>
  );
}

/** Placeholder cards while the template list loads. */
export function TemplatePickerSkeleton({ count = 5 }: { count?: number }) {
  return (
    <div aria-hidden className={GRID_CLASS}>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="animate-pulse">
          <div className="aspect-[9/16] rounded-card bg-surface" />
          <div className="mt-3 h-5 w-2/3 rounded-full bg-surface" />
        </div>
      ))}
    </div>
  );
}
