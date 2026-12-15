import { forwardRef, type ButtonHTMLAttributes } from 'react';
import { cn } from './cn';
import { Spinner } from './Spinner';

export type ButtonVariant =
  'primary' | 'secondary' | 'whiteOutline' | 'ghost' | 'danger' | 'coral' | 'yellow';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Shows a spinner, blocks clicks, and sets aria-busy. */
  loading?: boolean;
  /** Renders as a full pill (rounded-full) with generous horizontal padding and nowrap. */
  pill?: boolean;
}

const variants: Record<ButtonVariant, string> = {
  primary: 'bg-brand-gradient font-semibold text-onPrimary shadow-sm hover:shadow-md',
  secondary:
    'border border-[rgb(var(--color-input-border))] bg-surface font-semibold text-fg shadow-sm hover:bg-surface2 dark:border-onPrimary/20 dark:bg-surface2/70 dark:hover:bg-surface2',
  whiteOutline:
    'border border-[rgb(var(--color-input-border))] bg-surface font-semibold text-fg shadow-sm hover:border-primary-600 hover:bg-surface2 dark:border-onPrimary/55 dark:bg-onPrimary/[0.06] dark:text-onPrimary dark:hover:border-onPrimary dark:hover:bg-onPrimary/[0.14]',
  ghost: 'text-fg hover:bg-surface2 dark:hover:bg-onPrimary/[0.08]',
  danger: 'bg-dangerFill text-onPrimary shadow-sm hover:bg-dangerScale-800',
  coral: 'bg-accentRedFill text-onPrimary shadow-sm hover:bg-coral-700',
  yellow:
    'bg-highlightYellow font-semibold text-onYellow shadow-[var(--glow-sun)] hover:bg-highlightYellowHover',
};

const sizes: Record<ButtonSize, string> = {
  sm: 'h-9 px-3.5 text-sm',
  md: 'h-11 px-[18px] text-sm',
  lg: 'h-12 px-6 text-base',
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = 'primary',
    size = 'md',
    loading = false,
    pill = false,
    disabled,
    className,
    children,
    type,
    ...rest
  },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type ?? 'button'}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(
        'inline-flex shrink-0 select-none items-center justify-center gap-2 whitespace-nowrap font-semibold leading-none',
        pill ? 'rounded-full' : 'rounded-xl',
        'transition-[transform,background-color,color,border-color,box-shadow] duration-fast ease-soft hover:-translate-y-[1px] active:translate-y-0 active:scale-[0.98]',
        'disabled:cursor-not-allowed disabled:opacity-55 disabled:hover:translate-y-0 disabled:active:scale-100',
        variants[variant],
        sizes[size],
        className,
      )}
      {...rest}
    >
      {loading && <Spinner />}
      {children}
    </button>
  );
});
