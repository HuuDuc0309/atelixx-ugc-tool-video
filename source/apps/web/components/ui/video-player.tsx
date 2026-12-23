// VideoPlayer: vertical video with native controls + a "Tải về" action (contracts/13 §2).
// The frame keeps a stable 9:16 box (no layout jump while the file loads) and never grows taller than
// ~70% of the viewport, so on a phone the video AND the buttons below it stay reachable.
'use client';

import { Download } from 'lucide-react';
import { cn } from '@/lib/cn';

export type VideoPlayerProps = {
  src: string;
  /** Download link (defaults to src). */
  downloadHref?: string;
  /** Suggested download filename. */
  fileName?: string;
  className?: string;
};

export function VideoPlayer({ src, downloadHref, fileName, className }: VideoPlayerProps) {
  return (
    <div className={cn('flex flex-col items-center', className)}>
      <div className="flex w-[min(100%,calc(68dvh*9/16))] flex-col gap-3">
        <div className="relative aspect-[9/16] overflow-hidden rounded-card border border-border bg-black shadow-pop">
          <video
            src={src}
            controls
            autoPlay
            loop
            playsInline
            preload="metadata"
            className="size-full object-contain"
          />
        </div>
        <a
          href={downloadHref ?? src}
          download={fileName ?? true}
          className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-border bg-surface-2 px-5 text-body font-semibold text-text transition hover:border-primary/40 hover:bg-border/60 active:scale-[0.98]"
        >
          <Download className="size-5" aria-hidden />
          Tải về
        </a>
      </div>
    </div>
  );
}
