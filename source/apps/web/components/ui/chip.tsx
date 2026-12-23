// Chip: small pill. Selectable variant for template filters (contracts/13 §5).
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from '@/lib/cn';

export type ChipTone = 'neutral' | 'primary' | 'success' | 'danger';

export type ChipProps = {
  tone?: ChipTone;
  selected?: boolean;
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
} & Pick<ButtonHTMLAttributes<HTMLButtonElement>, 'onClick' | 'disabled' | 'aria-label'>;

const tones: Record<ChipTone, string> = {
  neutral: 'bg-surface-2 text-muted border-border',
  primary: 'bg-primary-soft text-primary-ink border-primary/40',
  success: 'bg-success/15 text-success border-success/30',
  danger: 'bg-danger/15 text-danger border-danger/30',
};

export function Chip({ tone = 'neutral', selected = false, icon, children, className, onClick, disabled, ...rest }: ChipProps) {
  const classes = cn(
    'inline-flex min-h-8 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-small font-medium',
    selected ? 'bg-primary-soft text-primary-ink border-primary/50' : tones[tone],
    onClick && 'transition hover:border-primary/50 hover:text-text',
    disabled && 'opacity-60',
    className,
  );

  if (!onClick) {
    return (
      <span className={classes} {...rest}>
        {icon}
        {children}
      </span>
    );
  }

  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-pressed={selected} className={classes} {...rest}>
      {icon}
      {children}
    </button>
  );
}
