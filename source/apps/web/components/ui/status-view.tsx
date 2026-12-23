// StatusView: the single "making video" / "error" / customer-facing status block (contracts/13 §2).
// Running = animated badge + one message + estimate. No logs, no percent, no technical info.
import type { ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, Loader2 } from 'lucide-react';
import { cn } from '@/lib/cn';

export type StatusViewProps = {
  tone: 'running' | 'success' | 'error';
  /** Main line, Vietnamese (e.g. "Đang tạo video…"). */
  title: string;
  /** Secondary line (estimate / short error hint). */
  detail?: ReactNode;
  /** Optional actions under the status (e.g. "Thử lại"). */
  actions?: ReactNode;
  className?: string;
};

const badgeTone = {
  running: 'bg-primary-soft text-primary',
  success: 'bg-success/15 text-success',
  error: 'bg-danger/15 text-danger',
} as const;

export function StatusView({ tone, title, detail, actions, className }: StatusViewProps) {
  return (
    <div
      aria-live={tone === 'running' ? 'polite' : undefined}
      className={cn('flex flex-col items-center gap-3 px-4 py-10 text-center sm:px-6 sm:py-12', className)}
    >
      <span className={cn('relative mb-1 flex size-16 items-center justify-center rounded-full', badgeTone[tone])}>
        {tone === 'running' && (
          <span aria-hidden className="absolute inset-0 animate-halo rounded-full bg-primary/30" />
        )}
        {tone === 'running' && <Loader2 className="relative size-8 animate-spin" strokeWidth={2} aria-hidden />}
        {tone === 'success' && <CheckCircle2 className="size-8" strokeWidth={1.75} aria-hidden />}
        {tone === 'error' && <AlertTriangle className="size-8" strokeWidth={1.75} aria-hidden />}
      </span>

      <p
        className={cn(
          'max-w-[28ch] text-balance text-card-title font-bold',
          tone === 'error' ? 'text-danger' : 'text-text',
        )}
      >
        {title}
      </p>
      {detail && <p className="max-w-[36ch] text-pretty text-body text-muted">{detail}</p>}
      {actions && <div className="mt-2 flex flex-wrap items-center justify-center gap-3">{actions}</div>}
    </div>
  );
}
