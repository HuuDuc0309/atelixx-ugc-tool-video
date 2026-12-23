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
  'active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100 select-none';

// Primary label uses --on-primary (dark): white on the orange gradient fails WCAG AA (T-935).
const variants: Record<ButtonVariant, string> = {
  primary:
    'bg-gradient-to-r from-primary-from to-primary-to text-on-primary ' +
    'shadow-[var(--glow-primary),inset_0_1px_0_rgb(255_255_255/0.28)] hover:brightness-105 active:brightness-95 ' +
    'disabled:shadow-none disabled:saturate-50',
  secondary: 'bg-surface-2 text-text border border-border hover:bg-border/60 hover:border-primary/40',
  ghost: 'text-muted hover:text-text hover:bg-surface-2',
};

const sizes: Record<ButtonSize, string> = {
  md: 'min-h-11 px-5 text-body',
  lg: 'min-h-13 px-7 text-[17px] sm:text-card-title',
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
      aria-busy={loading || undefined}
      className={cn(base, variants[variant], sizes[size], fullWidth && 'w-full', className)}
      {...rest}
    >
      {loading ? <Loader2 className="size-5 animate-spin" aria-hidden /> : icon}
      {children}
    </button>
  );
}
