import { ChevronDown } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { cn } from './cn';

export interface DropdownOption {
  value: string;
  label: string;
  description?: string;
}

export interface DropdownProps {
  label: string;
  ariaLabel?: string;
  options: readonly DropdownOption[];
  value: string;
  onSelect: (value: string) => void;
  icon?: ReactNode;
  align?: 'left' | 'right';
}

export function Dropdown({
  label,
  ariaLabel,
  options,
  value,
  onSelect,
  icon,
  align = 'right',
}: DropdownProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;

    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative inline-block text-left">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        aria-label={ariaLabel ?? label}
        onClick={() => setOpen((prev) => !prev)}
        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line-subtle bg-surface-card px-3 text-sm font-medium text-ink-primary hover:bg-surface-subtle transition-colors"
      >
        {icon}
        <span>{label}</span>
        <ChevronDown
          className={cn('h-3.5 w-3.5 text-ink-muted transition-transform', open && 'rotate-180')}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          id={menuId}
          role="menu"
          className={cn(
            'absolute z-50 mt-2 max-h-80 w-60 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-xl border border-line-subtle bg-surface-elevated p-1.5 shadow-elevated',
            align === 'right' ? 'end-0' : 'start-0',
          )}
        >
          {options.map((opt) => {
            const active = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                onClick={() => {
                  onSelect(opt.value);
                  setOpen(false);
                }}
                className={cn(
                  'flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm transition-colors',
                  active
                    ? 'bg-brand-50 font-semibold text-brand-700 dark:bg-brand-900/40 dark:text-brand-200'
                    : 'text-ink-primary hover:bg-surface-subtle',
                )}
              >
                <span>{opt.label}</span>
                {opt.description && (
                  <span className="text-xs text-ink-muted">{opt.description}</span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
