import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import { cn } from './cn';

export interface AccordionItem {
  id: string;
  question: string;
  answer: string;
}

export function Accordion({ items }: { items: readonly AccordionItem[] }) {
  const [openId, setOpenId] = useState<string | null>(items[0]?.id ?? null);

  return (
    <div className="divide-y divide-line-subtle rounded-2xl border border-line-subtle bg-surface-card">
      {items.map((item) => {
        const isOpen = openId === item.id;
        return (
          <div key={item.id} className="px-6 py-4">
            <button
              type="button"
              aria-expanded={isOpen}
              onClick={() => setOpenId(isOpen ? null : item.id)}
              className="flex w-full items-center justify-between gap-4 py-1 text-left"
            >
              <span className="text-base font-semibold text-ink-primary">{item.question}</span>
              <ChevronDown
                className={cn(
                  'h-5 w-5 shrink-0 text-ink-muted transition-transform duration-150',
                  isOpen && 'rotate-180 text-brand-600 dark:text-brand-400',
                )}
                aria-hidden="true"
              />
            </button>
            {isOpen && (
              <p className="mt-3 text-sm leading-relaxed text-ink-secondary">{item.answer}</p>
            )}
          </div>
        );
      })}
    </div>
  );
}
