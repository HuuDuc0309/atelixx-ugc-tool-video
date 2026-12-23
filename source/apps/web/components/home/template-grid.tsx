// Template gallery for the home screen (contracts/13 §2): 9:16 cards, one click = open the modal.
// Owns the hover-preview rule: at most ONE card plays at a time, playback starts after a short
// hover delay (a mouse sweeping across the grid downloads nothing), and users who prefer reduced
// motion never get autoplay.
'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { PublicTemplateDto } from '@ugc/core';
import { TemplateCard } from '@/components/ui/template-card';
import { usePrefersReducedMotion } from '@/lib/use-reduced-motion';

/** Hover must rest this long before the preview video is requested. */
export const HOVER_PLAY_DELAY_MS = 150;

export type TemplateGridProps = {
  templates: PublicTemplateDto[];
  onSelect(slug: string): void;
};

// 2 columns on phones (card >= 138px wide at 320px), 3 / 4 / 5 as the screen grows (contracts/13 §2).
const GRID_CLASS =
  'grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-x-4 sm:gap-y-7 lg:grid-cols-4 xl:grid-cols-5 2xl:gap-x-5';

export function TemplateGrid({ templates, onSelect }: TemplateGridProps) {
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
    <ul className={`${GRID_CLASS} animate-fade-in`}>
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

/** Placeholder cards while `GET /api/templates` is in flight — no text, just the grid shape. */
export function TemplateGridSkeleton({ count = 8 }: { count?: number }) {
  return (
    <div aria-hidden className={GRID_CLASS}>
      {Array.from({ length: count }, (_, i) => (
        <div key={i}>
          <div className="skeleton aspect-[9/16] rounded-card border border-border" />
          <div className="skeleton mt-3 h-4 w-2/3 rounded-full" />
        </div>
      ))}
    </div>
  );
}
