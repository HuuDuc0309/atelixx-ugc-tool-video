// StepCard: numbered card for the project form steps (contracts/13 §2).
import type { ReactNode } from 'react';
import { Check } from 'lucide-react';
import { cn } from '@/lib/cn';

export type StepCardProps = {
  /** 1-based step number. */
  step: number;
  title: string;
  /** Optional right-aligned hint (e.g. "Không bắt buộc"). */
  hint?: ReactNode;
  /** Show a green tick instead of the number (step done). */
  done?: boolean;
  children?: ReactNode;
  className?: string;
};

export function StepCard({ step, title, hint, done = false, children, className }: StepCardProps) {
  return (
    <section className={cn('rounded-card border border-border bg-surface p-4 shadow-card sm:p-5', className)}>
      <header className="mb-4 flex items-center gap-3">
        <span
          className={cn(
            'flex size-8 shrink-0 items-center justify-center rounded-full text-small font-bold',
            done ? 'bg-success/15 text-success' : 'bg-primary-soft text-primary-ink',
          )}
          aria-hidden
        >
          {done ? <Check className="size-4" strokeWidth={2.5} /> : step}
        </span>
        <h2 className="text-card-title font-bold text-text">{title}</h2>
        {hint && <span className="ml-auto text-small text-muted">{hint}</span>}
      </header>
      {children}
    </section>
  );
}
