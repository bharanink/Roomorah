import { Link } from 'react-router-dom';
import { Badge, buttonClassName } from '../components/ui';
import { useLocale } from '../contexts/LocaleContext';
import { SeoHead } from '../seo/SeoHead';

export function NotFoundPage() {
  const { t, localizedPath } = useLocale();

  return (
    <>
      <SeoHead
        title={t('seo.notFound.title')}
        description={t('seo.notFound.description')}
        basePath="/404"
        noindex
      />

      <section className="mx-auto flex max-w-2xl flex-col items-center px-4 py-24 text-center sm:px-6">
        <Badge variant="brand">{t('notFound.code')}</Badge>
        <h1 className="mt-4 text-4xl font-extrabold tracking-tight text-ink-primary">
          {t('notFound.title')}
        </h1>
        <p className="mt-3 text-base text-ink-secondary">{t('notFound.subtitle')}</p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Link
            to={localizedPath('/')}
            className={buttonClassName({ variant: 'primary', size: 'md' })}
          >
            {t('common.backToHome')}
          </Link>
          <Link
            to={localizedPath('/contact')}
            className={buttonClassName({ variant: 'outline', size: 'md' })}
          >
            {t('common.contactSales')}
          </Link>
        </div>
      </section>
    </>
  );
}
