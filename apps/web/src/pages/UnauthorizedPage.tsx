import { ShieldAlert } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Card, buttonClassName } from '../components/ui';
import { useLocale } from '../contexts/LocaleContext';

export function UnauthorizedPage() {
  const { t, localizedPath } = useLocale();

  return (
    <section className="mx-auto max-w-lg px-4 py-16">
      <Card className="p-8 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-red-100 text-red-600 dark:bg-red-900/40 dark:text-red-300">
          <ShieldAlert className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="mt-4 text-2xl font-bold text-ink-primary">
          {t('workspace.unauthorized.title')}
        </h1>
        <p className="mt-2 text-sm text-ink-secondary">{t('workspace.unauthorized.subtitle')}</p>
        <div className="mt-6">
          <Link
            to={localizedPath('/app')}
            className={buttonClassName({ variant: 'primary', size: 'md' })}
          >
            {t('workspace.nav.dashboard')}
          </Link>
        </div>
      </Card>
    </section>
  );
}
