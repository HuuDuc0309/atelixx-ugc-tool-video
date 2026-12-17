// VideoPlayer: vertical video with native controls + a "Tải về" action (contracts/13 §2).
'use client';

import { Download } from 'lucide-react';
import { cn } from '@/lib/cn';

export type VideoPlayerProps = {
  src: string;
  /** Download link (defaults to src). */
  downloadHref?: string;
  /** Suggested download filename. */
  fileName?: string;
  /** Square corners off by default (rounded-card). */
  className?: string;
};

export function VideoPlayer({ src, downloadHref, fileName, className }: VideoPlayerProps) {
  return (
    <div className={cn('flex flex-col items-center gap-4', className)}>
      <video
        src={src}
        controls
        autoPlay
        loop
        playsInline
        className="max-h-[70vh] w-full rounded-card bg-black object-contain"
      />
      <a
        href={downloadHref ?? src}
        download={fileName ?? true}
        className="inline-flex min-h-11 items-center gap-2 rounded-full bg-surface-2 px-5 text-body font-semibold text-text border border-border transition hover:bg-border/60"
      >
        <Download className="size-5" aria-hidden />
        Tải về
      </a>
    </div>
  );
}
