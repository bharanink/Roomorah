import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from './cn';

export type BadgeVariant = 'brand' | 'neutral' | 'success' | 'warning' | 'error' | 'info';

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
  children: ReactNode;
}

const badgeClasses: Record<BadgeVariant, string> = {
  brand:
    'bg-brand-50 text-brand-700 border-brand-200 dark:bg-brand-900/40 dark:text-brand-200 dark:border-brand-700/60',
  neutral: 'bg-surface-subtle text-ink-secondary border-line-subtle',
  success:
    'bg-[var(--status-success-bg)] text-[var(--status-success-fg)] border-emerald-200/70 dark:border-emerald-700/50',
  warning:
    'bg-[var(--status-warning-bg)] text-[var(--status-warning-fg)] border-amber-200/70 dark:border-amber-700/50',
  error:
    'bg-[var(--status-error-bg)] text-[var(--status-error-fg)] border-red-200/70 dark:border-red-700/50',
  info: 'bg-[var(--status-info-bg)] text-[var(--status-info-fg)] border-blue-200/70 dark:border-blue-700/50',
};

export function Badge({ variant = 'neutral', className, children, ...rest }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold',
        badgeClasses[variant],
        className,
      )}
      {...rest}
    >
      {children}
    </span>
  );
}
