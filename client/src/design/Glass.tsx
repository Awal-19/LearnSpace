import {
  forwardRef,
  useId,
  type ButtonHTMLAttributes,
  type HTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
} from 'react';
import type { LucideIcon } from 'lucide-react';
import { cn } from './cn';
import { Modal } from './Modal';
import { motion, MOTION_SPRING } from './motion';

/** Translucent liquid-glass card matching the RYWB workspace aesthetic. */
export function GlassCard({
  className,
  bright = false,
  ...rest
}: HTMLAttributes<HTMLDivElement> & { bright?: boolean }) {
  return (
    <div
      className={cn(
        'specular-rim min-w-0 rounded-[28px] p-5 transition-transform duration-base ease-soft sm:p-6',
        bright ? 'glass-white' : 'liquid-glass',
        className,
      )}
      {...rest}
    />
  );
}

/** Nested translucent glass panel for toolbars, filters, and grouped controls (no nested blur). */
export function GlassPanel({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn('liquid-glass-subtle min-w-0 rounded-xl p-3.5', className)} {...rest} />
  );
}

export interface StatCardProps {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  icon: LucideIcon;
  accent?: string;
  bright?: boolean;
  className?: string;
}

/** KPI metric card with liquid-glass depth and RYWB tinted icon badge. */
export function StatCard({
  label,
  value,
  sub,
  icon: Icon,
  accent = 'bg-primary-600/12 text-primary-600 dark:bg-primary-500/20 dark:text-primary-400',
  bright = false,
  className,
}: StatCardProps) {
  return (
    <GlassCard bright={bright} className={cn('hover:-translate-y-0.5 hover:shadow-lg', className)}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <span className="text-xs font-medium text-muted">{label}</span>
          <p className="mt-1.5 font-display text-2xl font-bold tracking-tight text-fg tabular-nums">
            {value}
          </p>
        </div>
        <span
          className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl', accent)}
        >
          <Icon className="h-5 w-5" aria-hidden="true" />
        </span>
      </div>
      {sub ? <p className="mt-2 text-xs text-muted">{sub}</p> : null}
    </GlassCard>
  );
}

export interface ChartCardProps {
  title: string;
  icon?: LucideIcon;
  iconClassName?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}

/** Chart container with liquid-glass surface and min-w-0 mobile safety. */
export function ChartCard({
  title,
  icon: Icon,
  iconClassName = 'bg-primary-600/12 text-primary-600 dark:bg-primary-500/20 dark:text-primary-400',
  action,
  children,
  className,
}: ChartCardProps) {
  return (
    <GlassCard className={className}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          {Icon ? (
            <span
              className={cn(
                'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
                iconClassName,
              )}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
            </span>
          ) : null}
          <h2 className="font-display text-base font-semibold text-fg">{title}</h2>
        </div>
        {action}
      </div>
      <div className="mt-4">{children}</div>
    </GlassCard>
  );
}

/** Responsive horizontally-scrollable table wrapper inside a liquid-glass card. */
export function DataTable({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <GlassCard className={cn('overflow-hidden !p-0', className)}>
      <div className="overflow-x-auto">{children}</div>
    </GlassCard>
  );
}

export interface TabOption<T extends string> {
  id: T;
  label: string;
  icon?: LucideIcon;
}

/** Liquid-glass segmented pill tab bar with animated sliding Sun Yellow / Primary active indicator. */
export function Tabs<T extends string>({
  items,
  value,
  onChange,
  ariaLabel = 'Tabs',
  className,
}: {
  items: ReadonlyArray<TabOption<T>>;
  value: T;
  onChange: (value: T) => void;
  ariaLabel?: string;
  className?: string;
}) {
  const layoutGroupId = useId();

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={cn(
        'inline-flex flex-wrap gap-1 rounded-xl border border-[rgb(var(--glass-border))] bg-surface/65 p-1 dark:border-onPrimary/14 dark:bg-onPrimary/[0.06]',
        className,
      )}
    >
      {items.map((item) => {
        const active = value === item.id;
        const Icon = item.icon;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(item.id)}
            className={cn(
              'relative inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-1.5 text-xs font-semibold leading-none transition-colors duration-fast ease-soft active:scale-[0.98]',
              active
                ? 'text-onPrimary dark:text-onYellow'
                : 'text-muted hover:bg-surface/60 hover:text-fg dark:hover:bg-onPrimary/[0.08]',
            )}
          >
            {active ? (
              <motion.span
                layoutId={`tabs-pill-${layoutGroupId}`}
                transition={MOTION_SPRING}
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 rounded-lg bg-primary-600 shadow-sm dark:bg-highlightYellow"
              />
            ) : null}
            {Icon ? (
              <Icon
                className={cn(
                  'relative z-10 h-3.5 w-3.5',
                  active ? 'text-highlightYellow dark:text-onYellow' : '',
                )}
                aria-hidden="true"
              />
            ) : null}
            <span className="relative z-10">{item.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
}

/** Shared select matching student Input height, border, focus ring, and 16px mobile font. */
export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { label, className, id, children, ...rest },
  ref,
) {
  return (
    <div className="space-y-1.5">
      {label ? (
        <label htmlFor={id} className="block text-sm font-semibold text-fg">
          {label}
        </label>
      ) : null}
      <select
        ref={ref}
        id={id}
        className={cn(
          'h-11 w-full rounded-xl border border-[rgb(var(--color-input-border))] bg-[rgb(var(--color-input-bg))] px-3 text-base font-medium text-fg transition-colors focus:border-primary-600 focus:bg-surface focus:outline-none',
          className,
        )}
        {...rest}
      >
        {children}
      </select>
    </div>
  );
});

/** Accessible icon button with 44x44px touch target on mobile. */
export const IconButton = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement>>(
  function IconButton({ className, type = 'button', ...rest }, ref) {
    return (
      <button
        ref={ref}
        type={type}
        className={cn(
          'inline-flex h-10 w-10 min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-muted transition-[transform,background-color,color] duration-fast ease-soft hover:-translate-y-[1px] hover:bg-primary-50/70 hover:text-primary-600 active:scale-[0.95] dark:hover:bg-onPrimary/[0.08] dark:hover:text-highlightYellow',
          className,
        )}
        {...rest}
      />
    );
  },
);

/** Responsive modal that presents cleanly on mobile and desktop. */
export function BottomSheet({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}) {
  return (
    <Modal open={open} onClose={onClose} title={title} className="max-w-lg">
      {children}
    </Modal>
  );
}
