import { cn } from './cn';

export type BrandLogoVariant = 'full' | 'mark' | 'lockup';
export type BrandLogoSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

export interface BrandLogoProps {
  /** 'full' = full horizontal official logo image; 'mark' = square book+cap emblem; 'lockup' = emblem + theme-aware wordmark & optional subtitle. */
  variant?: BrandLogoVariant;
  size?: BrandLogoSize;
  /** Optional subtitle below the wordmark in 'lockup' mode (e.g. 'Admin Console' or workspace tagline). */
  subtitle?: string;
  /** Optional compact badge beside wordmark in 'lockup' mode (e.g. 'AI'). */
  badge?: string;
  className?: string;
  /** Decorative mode sets empty alt + aria-hidden when paired with adjacent text label. */
  decorative?: boolean;
}

const FULL_HEIGHT: Record<BrandLogoSize, string> = {
  xs: 'h-6 w-auto',
  sm: 'h-7 w-auto',
  md: 'h-9 w-auto',
  lg: 'h-11 w-auto',
  xl: 'h-14 w-auto',
};

const MARK_BOX: Record<BrandLogoSize, string> = {
  xs: 'h-7 w-7 rounded-lg p-0.5',
  sm: 'h-8 w-8 rounded-xl p-1',
  md: 'h-9 w-9 rounded-xl p-1',
  lg: 'h-12 w-12 rounded-2xl p-1.5',
  xl: 'h-14 w-14 rounded-2xl p-2',
};

/**
 * Official LearnSpace logo and emblem derived directly from the approved brand mark.
 * Preserves exact artwork proportions in both Light and Dark themes without distortion.
 */
export function BrandLogo({
  variant = 'lockup',
  size = 'md',
  subtitle,
  badge,
  className,
  decorative = false,
}: BrandLogoProps) {
  if (variant === 'full') {
    return (
      <span
        className={cn(
          'inline-flex items-center transition-opacity',
          'dark:rounded-2xl dark:bg-onPrimary/95 dark:px-3 dark:py-1.5 dark:shadow-sm',
          className,
        )}
      >
        <img
          src="/brand/learnspace-logo.png"
          alt={decorative ? '' : 'LearnSpace — Learn, Study, Achieve'}
          aria-hidden={decorative || undefined}
          decoding="async"
          className={cn('block shrink-0 select-none object-contain', FULL_HEIGHT[size])}
        />
      </span>
    );
  }

  if (variant === 'mark') {
    return (
      <span
        className={cn(
          'inline-flex shrink-0 items-center justify-center bg-onPrimary/95 shadow-sm ring-1 ring-primary-900/10 dark:ring-onPrimary/20',
          MARK_BOX[size],
          className,
        )}
      >
        <img
          src="/brand/learnspace-mark.png"
          alt={decorative ? '' : 'LearnSpace'}
          aria-hidden={decorative || undefined}
          decoding="async"
          className="h-full w-full select-none object-contain"
        />
      </span>
    );
  }

  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <BrandLogo variant="mark" size={size} decorative />
      <span className="flex flex-col leading-tight">
        <span className="inline-flex items-center gap-1.5">
          <span
            className={cn(
              'font-display font-bold tracking-tight',
              size === 'sm' ? 'text-sm' : size === 'lg' ? 'text-lg' : 'text-base',
            )}
          >
            <span className="text-fg">Learn</span>
            <span className="text-accentRed">Space</span>
          </span>
          {badge ? (
            <span className="rounded-md border border-primary-200/80 bg-primary-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-primary-700 dark:border-primary-500/30 dark:bg-primary-500/15 dark:text-primary-300">
              {badge}
            </span>
          ) : null}
        </span>
        {subtitle ? <span className="text-[11px] font-medium text-muted">{subtitle}</span> : null}
      </span>
    </span>
  );
}
