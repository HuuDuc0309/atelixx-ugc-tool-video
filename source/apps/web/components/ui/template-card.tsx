// TemplateCard: 9:16 cover + name (+ optional one tag / duration badge). Home grid (contracts/13 §2).
import Link from 'next/link';
import { Film } from 'lucide-react';
import { cn } from '@/lib/cn';
import { mediaUrl } from '@/lib/api';
import type { PublicTemplateDto } from '@ugc/core';
import { Chip } from './chip';

export type TemplateCardProps = {
  template: PublicTemplateDto;
  /** Max one tag, e.g. "Bán chạy". */
  tag?: string;
  /** Duration badge, e.g. "8 giây" (from admin config; optional). */
  durationLabel?: string | null;
  /** Click creates a project; screens usually pass a link href instead. */
  href?: string;
  /** Client-side handler (create project then navigate). Overrides href. */
  onSelect?: () => void;
  disabled?: boolean;
  className?: string;
};

export function TemplateCard({
  template,
  tag,
  durationLabel,
  href,
  onSelect,
  disabled = false,
  className,
}: TemplateCardProps) {
  const cover = mediaUrl(template.coverUrl);

  const inner = (
    <>
      <div className="relative aspect-[9/16] overflow-hidden rounded-card bg-surface-2">
        {cover ? (
          <img
            src={cover}
            alt=""
            className="size-full object-cover transition duration-300 group-hover:scale-[1.03]"
            draggable={false}
          />
        ) : (
          <div className="flex size-full items-center justify-center bg-gradient-to-br from-primary-soft to-surface-2 text-primary">
            <Film className="size-8" aria-hidden />
          </div>
        )}
        {durationLabel && (
          <span className="absolute bottom-2 right-2 rounded-full bg-bg/80 px-2 py-0.5 text-small font-medium text-text backdrop-blur">
            {durationLabel}
          </span>
        )}
      </div>
      <div className="mt-3 flex items-center justify-between gap-2">
        <h3 className="text-body font-semibold text-text">{template.name}</h3>
        {tag && <Chip tone="primary">{tag}</Chip>}
      </div>
    </>
  );

  const classes = cn(
    'group block rounded-card outline-none transition focus-visible:ring-2 focus-visible:ring-primary',
    disabled ? 'pointer-events-none opacity-60' : 'hover:-translate-y-0.5',
    className,
  );

  if (onSelect) {
    return (
      <button type="button" onClick={onSelect} disabled={disabled} className={cn(classes, 'text-left')}>
        {inner}
      </button>
    );
  }

  return (
    <Link href={href ?? '#'} className={classes} aria-disabled={disabled}>
      {inner}
    </Link>
  );
}
