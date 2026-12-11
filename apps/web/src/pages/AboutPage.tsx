import { Check } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Badge, Card, buttonClassName } from '../components/ui';
import { useLocale } from '../contexts/LocaleContext';
import { SeoHead, buildBreadcrumbJsonLd, buildCanonicalUrl } from '../seo/SeoHead';

export function AboutPage() {
  const { locale, t, localizedPath } = useLocale();

  const principles = [t('about.principles.p1'), t('about.principles.p2'), t('about.principles.p3')];

  return (
    <>
      <SeoHead
        title={t('seo.about.title')}
        description={t('seo.about.description')}
        basePath="/about"
        structuredData={buildBreadcrumbJsonLd([
          { name: t('nav.home'), url: buildCanonicalUrl('/', locale) },
          { name: t('nav.about'), url: buildCanonicalUrl('/about', locale) },
        ])}
      />

      <section className="mx-auto max-w-4xl px-4 py-16 sm:px-6 lg:px-8">
        <Badge variant="brand">{t('nav.about')}</Badge>
        <h1 className="mt-4 text-4xl font-extrabold tracking-tight text-ink-primary">
          {t('about.hero.title')}
        </h1>
        <p className="mt-4 text-lg leading-relaxed text-ink-secondary">
          {t('about.hero.subtitle')}
        </p>

        <div className="mt-10 grid gap-6 md:grid-cols-2">
          <Card className="p-6">
            <h2 className="text-xl font-bold text-ink-primary">{t('about.mission.title')}</h2>
            <p className="mt-3 text-sm leading-relaxed text-ink-secondary">
              {t('about.mission.desc')}
            </p>
          </Card>

          <Card className="p-6">
            <h2 className="text-xl font-bold text-ink-primary">{t('about.principles.title')}</h2>
            <ul className="mt-4 space-y-3 text-sm text-ink-secondary">
              {principles.map((p) => (
                <li key={p} className="flex items-start gap-2.5">
                  <Check
                    className="mt-0.5 h-4 w-4 shrink-0 text-brand-600 dark:text-brand-400"
                    aria-hidden="true"
                  />
                  <span>{p}</span>
                </li>
              ))}
            </ul>
          </Card>
        </div>

        <div className="mt-10">
          <Link
            to={localizedPath('/contact')}
            className={buttonClassName({ variant: 'primary', size: 'md' })}
          >
            {t('common.contactSales')}
          </Link>
        </div>
      </section>
    </>
  );
}
