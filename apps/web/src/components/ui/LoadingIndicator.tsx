import { Loader2 } from 'lucide-react';
import { cn } from './cn';

export function Spinner({ className, label }: { className?: string; label?: string }) {
  return (
    <span className="inline-flex items-center gap-2" role="status" aria-live="polite">
      <Loader2
        className={cn('h-5 w-5 animate-spin text-brand-600 dark:text-brand-400', className)}
        aria-hidden="true"
      />
      {label && <span className="text-sm font-medium text-ink-secondary">{label}</span>}
    </span>
  );
}

export function LoadingState({ label }: { label: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex flex-col items-center justify-center rounded-2xl border border-line-subtle bg-surface-card p-10 text-center"
    >
      <Loader2
        className="h-8 w-8 animate-spin text-brand-600 dark:text-brand-400"
        aria-hidden="true"
      />
      <p className="mt-3 text-sm font-medium text-ink-secondary">{label}</p>
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn('animate-pulse rounded-xl bg-surface-subtle', className)}
    />
  );
}
