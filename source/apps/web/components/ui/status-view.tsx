// StatusView: the single "making video" / "error" / customer-facing status block (contracts/13 §2).
// Running = spinner + one message + estimate. No logs, no percent, no technical info.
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

export function StatusView({ tone, title, detail, actions, className }: StatusViewProps) {
  return (
    <div className={cn('flex flex-col items-center gap-3 px-6 py-10 text-center', className)}>
      {tone === 'running' && (
        <Loader2 className="size-10 animate-spin text-primary" strokeWidth={2} aria-hidden />
      )}
      {tone === 'success' && <CheckCircle2 className="size-10 text-success" aria-hidden />}
      {tone === 'error' && <AlertTriangle className="size-10 text-danger" aria-hidden />}

      <p
        className={cn(
          'text-card-title font-bold',
          tone === 'error' ? 'text-danger' : 'text-text',
        )}
      >
        {title}
      </p>
      {detail && <p className="max-w-[36ch] text-body text-muted">{detail}</p>}
      {actions && <div className="mt-2 flex items-center gap-3">{actions}</div>}
    </div>
  );
}
