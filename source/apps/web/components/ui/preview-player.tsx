// PreviewPlayer: the sample video inside the template modal (contracts/13 §2).
// Custom, minimal controls (play/pause, mute, progress, time) over a 9:16 frame. No source →
// poster / gradient only. Autoplays muted unless the user prefers reduced motion.
'use client';

import { useEffect, useRef, useState, type CSSProperties } from 'react';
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

  // `@container`: the controls adapt to the width of the frame, not of the screen (the frame is only
  // ~100px wide inside the phone bottom sheet, ~360px in the desktop dialog).
  const frame = cn(
    '@container relative aspect-[9/16] overflow-hidden rounded-card border border-border bg-black shadow-card',
    className,
  );

  if (!src || failed) {
    return (
      <div className={frame}>
        {poster ? (
          <img src={poster} alt="" className="size-full object-cover" draggable={false} />
        ) : (
          <div className="flex size-full items-center justify-center bg-gradient-to-br from-primary-soft to-surface-2 text-primary">
            <Film className="size-10" strokeWidth={1.75} aria-hidden />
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

  const progress = duration > 0 ? Math.min(100, (time / duration) * 100) : 0;
  const iconButton =
    'flex shrink-0 items-center justify-center rounded-full text-text transition hover:bg-surface-2 active:scale-95';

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

      {/* Paused: a big play mark so a tap on the picture obviously does something. */}
      {!playing && (
        <button
          type="button"
          onClick={toggle}
          aria-label="Phát"
          className="absolute left-1/2 top-1/2 flex size-14 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-bg/70 text-text backdrop-blur transition hover:bg-bg/90 @[15rem]:hidden"
        >
          <Play className="size-6 translate-x-px fill-current" aria-hidden />
        </button>
      )}

      {/* Narrow frame (phone sheet): mute button + a hairline progress bar only. */}
      <button
        type="button"
        onClick={toggleMute}
        aria-label={muted ? 'Bật tiếng' : 'Tắt tiếng'}
        className={`${iconButton} absolute bottom-2 right-2 size-11 bg-bg/70 backdrop-blur @[15rem]:hidden`}
      >
        {muted ? <VolumeX className="size-5" aria-hidden /> : <Volume2 className="size-5" aria-hidden />}
      </button>
      <div aria-hidden className="absolute inset-x-0 bottom-0 h-1 bg-text/20 @[15rem]:hidden">
        <div className="h-full bg-primary" style={{ width: `${progress}%` }} />
      </div>

      {/* Wide frame: the full control bar. */}
      <div className="absolute inset-x-3 bottom-3 hidden items-center gap-1.5 rounded-full bg-bg/80 px-1.5 py-1 backdrop-blur @[15rem]:flex">
        <button
          type="button"
          onClick={toggle}
          aria-label={playing ? 'Tạm dừng' : 'Phát'}
          className={`${iconButton} size-10 pointer-coarse:size-11`}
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
          style={{ '--progress': `${progress}%` } as CSSProperties}
          className="range min-w-0 flex-1"
        />
        <span className="shrink-0 text-small tabular-nums text-muted">
          {formatClock(time) ?? '0:00'}
          {duration > 0 && <span className="hidden @[21rem]:inline">{` / ${formatClock(duration)}`}</span>}
        </span>
        <button
          type="button"
          onClick={toggleMute}
          aria-label={muted ? 'Bật tiếng' : 'Tắt tiếng'}
          className={`${iconButton} size-10 pointer-coarse:size-11`}
        >
          {muted ? <VolumeX className="size-5" aria-hidden /> : <Volume2 className="size-5" aria-hidden />}
        </button>
      </div>
    </div>
  );
}
