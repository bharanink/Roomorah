import { Badge, Card } from '../components/ui';
import { useLocale } from '../contexts/LocaleContext';
import { SeoHead, buildBreadcrumbJsonLd, buildCanonicalUrl } from '../seo/SeoHead';

export function TermsPage() {
  const { locale, t } = useLocale();

  return (
    <>
      <SeoHead
        title={t('seo.terms.title')}
        description={t('seo.terms.description')}
        basePath="/terms"
        structuredData={buildBreadcrumbJsonLd([
          { name: t('nav.home'), url: buildCanonicalUrl('/', locale) },
          { name: t('nav.terms'), url: buildCanonicalUrl('/terms', locale) },
        ])}
      />

      <section className="mx-auto max-w-3xl px-4 py-16 sm:px-6 lg:px-8">
        <Badge variant="neutral">{t('footer.legal')}</Badge>
        <h1 className="mt-4 text-4xl font-extrabold tracking-tight text-ink-primary">
          {t('terms.title')}
        </h1>
        <p className="mt-3 text-base text-ink-secondary">{t('terms.subtitle')}</p>

        <Card className="mt-8 space-y-6 p-6 sm:p-8 text-sm leading-relaxed text-ink-secondary">
          <div>
            <h2 className="text-lg font-semibold text-ink-primary">1. Phase 1 Platform Scope</h2>
            <p className="mt-2">
              The current public website represents Phase 1 of Roomorah. Product previews and
              pricing figures illustrate planned capabilities and are subject to formal service
              agreements upon Phase 2 onboarding.
            </p>
          </div>
          <div>
            <h2 className="text-lg font-semibold text-ink-primary">2. Acceptable Use</h2>
            <p className="mt-2">
              Visitors agree not to misuse public inquiry endpoints, attempt unauthorized access, or
              disrupt service availability.
            </p>
          </div>
        </Card>
      </section>
    </>
  );
}
