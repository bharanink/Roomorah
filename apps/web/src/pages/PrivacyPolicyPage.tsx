import { Badge, Card } from '../components/ui';
import { useLocale } from '../contexts/LocaleContext';
import { SeoHead, buildBreadcrumbJsonLd, buildCanonicalUrl } from '../seo/SeoHead';

export function PrivacyPolicyPage() {
  const { locale, t } = useLocale();

  return (
    <>
      <SeoHead
        title={t('seo.privacy.title')}
        description={t('seo.privacy.description')}
        basePath="/privacy-policy"
        structuredData={buildBreadcrumbJsonLd([
          { name: t('nav.home'), url: buildCanonicalUrl('/', locale) },
          { name: t('nav.privacy'), url: buildCanonicalUrl('/privacy-policy', locale) },
        ])}
      />

      <section className="mx-auto max-w-3xl px-4 py-16 sm:px-6 lg:px-8">
        <Badge variant="neutral">{t('footer.legal')}</Badge>
        <h1 className="mt-4 text-4xl font-extrabold tracking-tight text-ink-primary">
          {t('privacy.title')}
        </h1>
        <p className="mt-3 text-base text-ink-secondary">{t('privacy.subtitle')}</p>

        <Card className="mt-8 space-y-6 p-6 sm:p-8 text-sm leading-relaxed text-ink-secondary">
          <div>
            <h2 className="text-lg font-semibold text-ink-primary">1. Information Collected</h2>
            <p className="mt-2">
              In Phase 1, Roomorah collects only information you voluntarily submit through the
              public contact inquiry form (such as name, email, phone, city, and message).
            </p>
          </div>
          <div>
            <h2 className="text-lg font-semibold text-ink-primary">2. Local Browser Preferences</h2>
            <p className="mt-2">
              Your selected appearance mode (Light or Dark) and preferred language (English, Tamil,
              or Hindi) are stored locally in your browser so your preference persists across
              visits.
            </p>
          </div>
          <div>
            <h2 className="text-lg font-semibold text-ink-primary">
              3. Multi-Tenant Organization Isolation
            </h2>
            <p className="mt-2">
              Future PG workspace records are architected with strict organization-level isolation
              and server-side authorization boundaries.
            </p>
          </div>
        </Card>
      </section>
    </>
  );
}
