// Card: surface background, 16px radius, 1px border (contracts/13 §3/§4).
import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '@/lib/cn';

export type CardProps = HTMLAttributes<HTMLDivElement> & {
  /** Card title (18px / 700). Omit for content-only cards. */
  title?: ReactNode;
  /** Short right-aligned element next to the title (chip, count, link). */
  action?: ReactNode;
  padded?: boolean;
  children?: ReactNode;
};

export function Card({ title, action, padded = true, className, children, ...rest }: CardProps) {
  return (
    <div
      className={cn(
        'rounded-card border border-border bg-surface shadow-card',
        padded && 'p-4 sm:p-5',
        className,
      )}
      {...rest}
    >
      {(title || action) && (
        <div className="mb-4 flex items-center justify-between gap-3">
          {title ? <h2 className="min-w-0 text-card-title font-bold text-text">{title}</h2> : <span />}
          {action}
        </div>
      )}
      {children}
    </div>
  );
}
