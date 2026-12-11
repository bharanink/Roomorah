import { Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Accordion, Badge, EmptyState, Input, buttonClassName } from '../components/ui';
import { useLocale } from '../contexts/LocaleContext';
import {
  SeoHead,
  buildBreadcrumbJsonLd,
  buildCanonicalUrl,
  buildFaqPageJsonLd,
} from '../seo/SeoHead';

export function HelpPage() {
  const { locale, t, localizedPath } = useLocale();
  const [query, setQuery] = useState('');

  const faqs = useMemo(
    () => [
      { id: 'q1', question: t('faq.q1'), answer: t('faq.a1') },
      { id: 'q2', question: t('faq.q2'), answer: t('faq.a2') },
      { id: 'q3', question: t('faq.q3'), answer: t('faq.a3') },
      { id: 'q4', question: t('faq.q4'), answer: t('faq.a4') },
    ],
    [t],
  );

  const filteredFaqs = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return faqs;
    return faqs.filter(
      (item) => item.question.toLowerCase().includes(q) || item.answer.toLowerCase().includes(q),
    );
  }, [faqs, query]);

  return (
    <>
      <SeoHead
        title={t('seo.help.title')}
        description={t('seo.help.description')}
        basePath="/help"
        structuredData={[
          buildBreadcrumbJsonLd([
            { name: t('nav.home'), url: buildCanonicalUrl('/', locale) },
            { name: t('nav.help'), url: buildCanonicalUrl('/help', locale) },
          ]),
          buildFaqPageJsonLd(
            faqs.map((item) => ({ question: item.question, answer: item.answer })),
          ),
        ]}
      />

      <section className="mx-auto max-w-4xl px-4 py-16 sm:px-6 lg:px-8">
        <Badge variant="brand">{t('nav.help')}</Badge>
        <h1 className="mt-4 text-4xl font-extrabold tracking-tight text-ink-primary">
          {t('help.hero.title')}
        </h1>
        <p className="mt-4 text-lg text-ink-secondary">{t('help.hero.subtitle')}</p>

        <div className="mt-8 relative">
          <Search
            className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-ink-muted"
            aria-hidden="true"
          />
          <Input
            aria-label={t('common.search')}
            placeholder={t('help.searchPlaceholder')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="pl-10"
          />
        </div>

        <div className="mt-8">
          {filteredFaqs.length > 0 ? (
            <Accordion items={filteredFaqs} />
          ) : (
            <EmptyState
              title={t('help.emptyTitle')}
              description={t('help.emptyDesc')}
              actionLabel={t('common.clear')}
              onAction={() => setQuery('')}
            />
          )}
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
