import { useEffect, useState, type HTMLAttributes } from 'react';
import { API_BASE_URL } from '../lib/apiClient';
import { cn } from './cn';

export function Card({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'rounded-2xl border border-line/80 bg-surface p-5 shadow-md transition-shadow duration-base ease-soft dark:border-onPrimary/14 dark:bg-surface/82 dark:backdrop-blur-md sm:p-6',
        className,
      )}
      {...rest}
    />
  );
}

export type BadgeTone =
  | 'neutral'
  | 'primary'
  | 'sky'
  | 'whiteGlass'
  | 'success'
  | 'warning'
  | 'danger'
  | 'yellow'
  | 'sunrise'
  | 'coral'
  | 'gold';

const tones: Record<BadgeTone, string> = {
  neutral:
    'border border-line/70 bg-surface2 text-fg dark:border-onPrimary/12 dark:bg-onPrimary/[0.08]',
  primary: 'bg-primary-100 text-primary-700 dark:bg-primary-600/25 dark:text-primary-300',
  sky: 'bg-primary-50 text-primary-700 dark:bg-primary-400/20 dark:text-primary-300',
  whiteGlass:
    'border border-line/90 bg-surface text-fg shadow-sm dark:border-onPrimary/28 dark:bg-onPrimary/[0.12] dark:text-onPrimary',
  success:
    'bg-successScale-100 text-successScale-700 dark:bg-successScale-900/40 dark:text-success',
  warning:
    'bg-yellow-100 text-highlightYellowText dark:bg-yellow-400/18 dark:text-highlightYellowText',
  danger: 'bg-dangerScale-100 text-danger dark:bg-dangerScale-900/40 dark:text-danger',
  yellow: 'bg-highlightYellow font-semibold text-onYellow shadow-sm',
  sunrise: 'bg-sunrise-gradient font-semibold text-onYellow shadow-sm',
  coral: 'bg-coral-100 text-accentRed dark:bg-coral-500/20 dark:text-accentRed',
  gold: 'border border-yellow-500/70 bg-highlightYellow font-semibold text-onYellow shadow-sm',
};

export function Badge({
  tone = 'neutral',
  className,
  ...rest
}: HTMLAttributes<HTMLSpanElement> & { tone?: BadgeTone }) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium',
        tones[tone],
        className,
      )}
      {...rest}
    />
  );
}

export function Skeleton({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'animate-pulse rounded-md bg-gradient-to-r from-surface2 via-primary-100/40 to-yellow-100/30 dark:from-surface2 dark:via-onPrimary/[0.08] dark:to-yellow-400/[0.08]',
        className,
      )}
      {...rest}
    />
  );
}

interface AvatarProps {
  name: string;
  src?: string | null;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const avatarSizes = { sm: 'h-8 w-8 text-xs', md: 'h-10 w-10 text-sm', lg: 'h-16 w-16 text-xl' };

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? '?';
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '';
  return (first + last).toUpperCase();
}

function resolveAvatarUrl(src?: string | null): string | null {
  if (!src) return null;
  if (src.startsWith('/api/v1/')) {
    return `${API_BASE_URL.replace(/\/$/, '')}${src.slice('/api/v1'.length)}`;
  }
  return src;
}

export function Avatar({ name, src, size = 'md', className }: AvatarProps) {
  const resolvedSrc = resolveAvatarUrl(src);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  useEffect(() => {
    setFailedSrc(null);
  }, [resolvedSrc]);

  const showImg = Boolean(resolvedSrc) && failedSrc !== resolvedSrc;

  return showImg ? (
    <img
      src={resolvedSrc!}
      alt={name}
      onError={() => setFailedSrc(resolvedSrc)}
      className={cn('shrink-0 rounded-full object-cover', avatarSizes[size], className)}
    />
  ) : (
    <span
      role="img"
      aria-label={name}
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full bg-primary-100 font-semibold text-primary-700 dark:bg-primary-800 dark:text-onPrimary',
        avatarSizes[size],
        className,
      )}
    >
      {initials(name)}
    </span>
  );
}
