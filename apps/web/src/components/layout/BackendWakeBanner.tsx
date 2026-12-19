import { Loader2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useLocale } from '../../contexts/LocaleContext';
import { subscribeBackendWakeState } from '../../lib/api';

export function BackendWakeBanner() {
  const { t } = useLocale();
  const [waking, setWaking] = useState(false);

  useEffect(() => {
    return subscribeBackendWakeState(setWaking);
  }, []);

  if (!waking) {
    return null;
  }

  return (
    <aside
      role="status"
      aria-live="polite"
      data-testid="backend-wake-banner"
      className="fixed bottom-4 right-4 z-50 max-w-sm rounded-2xl border border-indigo-500/30 bg-surface-card p-3.5 shadow-lg backdrop-blur-md"
    >
      <div className="flex items-start gap-3">
        <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-brand-600 dark:text-brand-400" />
        <div className="space-y-0.5 text-xs">
          <p className="font-semibold text-ink-primary">{t('common.backendWakingTitle')}</p>
          <p className="text-ink-secondary">{t('common.backendWakingDescription')}</p>
        </div>
      </div>
    </aside>
  );
}
