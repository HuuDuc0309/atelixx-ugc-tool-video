// Button (contracts/13 §5): primary = gradient pill, secondary = surface pill, ghost = text only.
// Hit area >= 44px. One primary button per screen.
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/cn';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost';
export type ButtonSize = 'md' | 'lg';

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Shows a spinner and disables the button. */
  loading?: boolean;
  icon?: ReactNode;
  fullWidth?: boolean;
};

const base =
  'inline-flex items-center justify-center gap-2 rounded-full font-semibold transition ' +
  'disabled:cursor-not-allowed disabled:opacity-50 select-none';

const variants: Record<ButtonVariant, string> = {
  primary:
    'bg-gradient-to-r from-primary-from to-primary-to text-white shadow-[0_8px_24px_-8px_var(--primary)] hover:brightness-105 active:brightness-95',
  secondary: 'bg-surface-2 text-text border border-border hover:bg-border/60',
  ghost: 'text-muted hover:text-text hover:bg-surface-2',
};

const sizes: Record<ButtonSize, string> = {
  md: 'min-h-11 px-5 text-body',
  lg: 'min-h-13 px-7 text-card-title',
};

export function Button({
  variant = 'secondary',
  size = 'md',
  loading = false,
  icon,
  fullWidth = false,
  className,
  disabled,
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      type="button"
      disabled={disabled || loading}
      className={cn(base, variants[variant], sizes[size], fullWidth && 'w-full', className)}
      {...rest}
    >
      {loading ? <Loader2 className="size-5 animate-spin" aria-hidden /> : icon}
      {children}
    </button>
  );
}
