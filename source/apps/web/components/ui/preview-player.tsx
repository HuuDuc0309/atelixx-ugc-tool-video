// PreviewPlayer: the sample video inside the template modal (contracts/13 §2).
// Custom, minimal controls (play/pause, mute, progress, time) over a 9:16 frame. No source →
// poster / gradient only. Autoplays muted unless the user prefers reduced motion.
'use client';

import { useEffect, useRef, useState } from 'react';
import { Film, Pause, Play, Volume2, VolumeX } from 'lucide-react';
import { cn } from '@/lib/cn';
import { formatClock } from '@/lib/format';
import { usePrefersReducedMotion } from '@/lib/use-reduced-motion';

export type PreviewPlayerProps = {
  /** Sample video url; null → show the poster only. */
  src: string | null;
  poster: string | null;
  className?: string;
};

export function PreviewPlayer({ src, poster, className }: PreviewPlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const reducedMotion = usePrefersReducedMotion();
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(true);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
    setPlaying(false);
    setTime(0);
    setDuration(0);
  }, [src]);

  const frame = cn(
    'relative aspect-[9/16] overflow-hidden rounded-card bg-black',
    className,
  );

  if (!src || failed) {
    return (
      <div className={frame}>
        {poster ? (
          <img src={poster} alt="" className="size-full object-cover" draggable={false} />
        ) : (
          <div className="flex size-full items-center justify-center bg-gradient-to-br from-primary-soft to-surface-2 text-primary">
            <Film className="size-10" aria-hidden />
          </div>
        )}
      </div>
    );
  }

  function toggle() {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) void video.play().catch(() => undefined);
    else video.pause();
  }

  function toggleMute() {
    const video = videoRef.current;
    const next = !muted;
    if (video) video.muted = next;
    setMuted(next);
  }

  function seek(value: number) {
    const video = videoRef.current;
    if (video && Number.isFinite(value)) video.currentTime = value;
    setTime(value);
  }

  return (
    <div className={frame}>
      <video
        ref={videoRef}
        // No poster → show the first frame (`#t=0.1`) instead of a black box before / without autoplay.
        src={poster ? src : `${src}#t=0.1`}
        poster={poster ?? undefined}
        muted={muted}
        loop
        playsInline
        autoPlay={!reducedMotion}
        preload="metadata"
        onClick={toggle}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onTimeUpdate={(event) => setTime(event.currentTarget.currentTime)}
        onLoadedMetadata={(event) => setDuration(event.currentTarget.duration)}
        onError={() => setFailed(true)}
        className="size-full cursor-pointer object-cover"
      />
      <div className="absolute inset-x-3 bottom-3 flex items-center gap-2 rounded-full bg-bg/80 px-2 py-1.5 backdrop-blur">
        <button
          type="button"
          onClick={toggle}
          aria-label={playing ? 'Tạm dừng' : 'Phát'}
          className="flex size-9 shrink-0 items-center justify-center rounded-full text-text transition hover:bg-surface-2"
        >
          {playing ? <Pause className="size-5" aria-hidden /> : <Play className="size-5" aria-hidden />}
        </button>
        <input
          type="range"
          min={0}
          max={duration > 0 ? duration : 0}
          step={0.1}
          value={Math.min(time, duration || 0)}
          onChange={(event) => seek(Number(event.target.value))}
          aria-label="Tiến độ video"
          className="h-1 min-w-0 flex-1 cursor-pointer accent-primary"
        />
        <span className="shrink-0 text-small tabular-nums text-muted">
          {formatClock(time) ?? '0:00'}
          {duration > 0 && ` / ${formatClock(duration)}`}
        </span>
        <button
          type="button"
          onClick={toggleMute}
          aria-label={muted ? 'Bật tiếng' : 'Tắt tiếng'}
          className="flex size-9 shrink-0 items-center justify-center rounded-full text-text transition hover:bg-surface-2"
        >
          {muted ? <VolumeX className="size-5" aria-hidden /> : <Volume2 className="size-5" aria-hidden />}
        </button>
      </div>
    </div>
  );
}
