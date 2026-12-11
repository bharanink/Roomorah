import {
  ArrowRight,
  BedDouble,
  Building2,
  Check,
  IndianRupee,
  Layers,
  ShieldCheck,
  Smartphone,
  Users,
  Wrench,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { ProductPreview } from '../components/home/ProductPreview';
import {
  Accordion,
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  buttonClassName,
} from '../components/ui';
import { useLocale } from '../contexts/LocaleContext';
import {
  SeoHead,
  buildCanonicalUrl,
  buildFaqPageJsonLd,
  buildOrganizationJsonLd,
  buildSoftwareAppJsonLd,
} from '../seo/SeoHead';

export function HomePage() {
  const { locale, t, localizedPath, formatCurrency } = useLocale();

  const benefits = [
    { icon: BedDouble, title: t('home.benefits.item1.title'), desc: t('home.benefits.item1.desc') },
    {
      icon: IndianRupee,
      title: t('home.benefits.item2.title'),
      desc: t('home.benefits.item2.desc'),
    },
    { icon: Building2, title: t('home.benefits.item3.title'), desc: t('home.benefits.item3.desc') },
    { icon: Layers, title: t('home.benefits.item4.title'), desc: t('home.benefits.item4.desc') },
  ];

  const features = [
    { icon: BedDouble, title: t('home.features.f1.title'), desc: t('home.features.f1.desc') },
    { icon: Users, title: t('home.features.f2.title'), desc: t('home.features.f2.desc') },
    { icon: IndianRupee, title: t('home.features.f3.title'), desc: t('home.features.f3.desc') },
    { icon: ShieldCheck, title: t('home.features.f4.title'), desc: t('home.features.f4.desc') },
    { icon: Wrench, title: t('home.features.f5.title'), desc: t('home.features.f5.desc') },
    { icon: Smartphone, title: t('home.features.f6.title'), desc: t('home.features.f6.desc') },
  ];

  const steps = [
    { num: '01', title: t('home.howItWorks.step1.title'), desc: t('home.howItWorks.step1.desc') },
    { num: '02', title: t('home.howItWorks.step2.title'), desc: t('home.howItWorks.step2.desc') },
    { num: '03', title: t('home.howItWorks.step3.title'), desc: t('home.howItWorks.step3.desc') },
  ];

  const faqs = [
    { id: 'faq-1', question: t('faq.q1'), answer: t('faq.a1') },
    { id: 'faq-2', question: t('faq.q2'), answer: t('faq.a2') },
    { id: 'faq-3', question: t('faq.q3'), answer: t('faq.a3') },
    { id: 'faq-4', question: t('faq.q4'), answer: t('faq.a4') },
  ];

  const pricingTiers = [
    {
      id: 'starter',
      name: t('pricing.starter.name'),
      price: Number(t('pricing.starter.price')),
      desc: t('pricing.starter.desc'),
      features: [t('pricing.starter.f1'), t('pricing.starter.f2'), t('pricing.starter.f3')],
      popular: false,
    },
    {
      id: 'growth',
      name: t('pricing.growth.name'),
      price: Number(t('pricing.growth.price')),
      desc: t('pricing.growth.desc'),
      features: [t('pricing.growth.f1'), t('pricing.growth.f2'), t('pricing.growth.f3')],
      popular: true,
    },
    {
      id: 'enterprise',
      name: t('pricing.enterprise.name'),
      price: Number(t('pricing.enterprise.price')),
      desc: t('pricing.enterprise.desc'),
      features: [
        t('pricing.enterprise.f1'),
        t('pricing.enterprise.f2'),
        t('pricing.enterprise.f3'),
      ],
      popular: false,
    },
  ];

  return (
    <>
      <SeoHead
        title={t('seo.home.title')}
        description={t('seo.home.description')}
        basePath="/"
        structuredData={[
          buildOrganizationJsonLd(),
          buildSoftwareAppJsonLd(t('seo.home.description')),
          buildFaqPageJsonLd(
            faqs.map((item) => ({ question: item.question, answer: item.answer })),
          ),
        ]}
      />

      {/* Hero Section */}
      <section className="hero-grid-pattern relative overflow-hidden border-b border-line-subtle bg-surface-canvas">
        <div className="mx-auto max-w-7xl px-4 pb-20 pt-14 sm:px-6 sm:pt-20 lg:px-8">
          <div className="mx-auto max-w-3xl text-center">
            <Badge variant="brand">{t('home.hero.badge')}</Badge>
            <h1 className="mt-5 text-4xl font-extrabold tracking-tight text-ink-primary sm:text-5xl lg:text-6xl">
              {t('home.hero.title')}
            </h1>
            <p className="mt-6 text-lg leading-relaxed text-ink-secondary sm:text-xl">
              {t('home.hero.description')}
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
              <Link
                to={localizedPath('/register')}
                className={buttonClassName({ variant: 'primary', size: 'lg' })}
              >
                <span>{t('home.hero.primaryCta')}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                to={localizedPath('/features')}
                className={buttonClassName({ variant: 'outline', size: 'lg' })}
              >
                {t('home.hero.secondaryCta')}
              </Link>
            </div>
            <p className="mt-4 text-xs font-medium text-ink-muted">{t('home.hero.note')}</p>
          </div>

          <div className="mt-14">
            <div className="mb-4 text-center">
              <Badge variant="info">{t('preview.badge')}</Badge>
              <h2 className="mt-2 text-lg font-semibold text-ink-primary">{t('preview.title')}</h2>
              <p className="text-sm text-ink-secondary">{t('preview.subtitle')}</p>
            </div>
            <ProductPreview />
          </div>
        </div>
      </section>

      {/* Key Benefits */}
      <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
        <div className="max-w-2xl">
          <p className="text-sm font-semibold uppercase tracking-wider text-brand-600 dark:text-brand-400">
            {t('home.benefits.eyebrow')}
          </p>
          <h2 className="mt-2 text-3xl font-bold tracking-tight text-ink-primary sm:text-4xl">
            {t('home.benefits.title')}
          </h2>
          <p className="mt-3 text-base text-ink-secondary">{t('home.benefits.subtitle')}</p>
        </div>

        <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {benefits.map((item) => {
            const Icon = item.icon;
            return (
              <Card key={item.title} interactive>
                <CardHeader>
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-50 text-brand-600 dark:bg-brand-900/40 dark:text-brand-300">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <CardTitle className="mt-4">{item.title}</CardTitle>
                </CardHeader>
                <CardContent>
                  <CardDescription>{item.desc}</CardDescription>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </section>

      {/* PG Features Overview */}
      <section className="border-y border-line-subtle bg-surface-card">
        <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
            <div className="max-w-2xl">
              <p className="text-sm font-semibold uppercase tracking-wider text-tealAccent-600 dark:text-tealAccent-500">
                {t('home.features.eyebrow')}
              </p>
              <h2 className="mt-2 text-3xl font-bold tracking-tight text-ink-primary sm:text-4xl">
                {t('home.features.title')}
              </h2>
            </div>
            <Link
              to={localizedPath('/features')}
              className={buttonClassName({ variant: 'outline', size: 'md' })}
            >
              {t('common.exploreFeatures')}
            </Link>
          </div>

          <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {features.map((feat) => {
              const Icon = feat.icon;
              return (
                <Card key={feat.title} interactive className="bg-surface-canvas">
                  <CardHeader>
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-tealAccent-50 text-tealAccent-700 dark:bg-tealAccent-700/20 dark:text-tealAccent-500">
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <CardTitle className="mt-4">{feat.title}</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <CardDescription>{feat.desc}</CardDescription>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </div>
      </section>

      {/* How Roomorah Works */}
      <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-sm font-semibold uppercase tracking-wider text-brand-600 dark:text-brand-400">
            {t('home.howItWorks.eyebrow')}
          </p>
          <h2 className="mt-2 text-3xl font-bold tracking-tight text-ink-primary sm:text-4xl">
            {t('home.howItWorks.title')}
          </h2>
        </div>

        <div className="mt-12 grid gap-6 md:grid-cols-3">
          {steps.map((step) => (
            <Card key={step.num}>
              <CardHeader>
                <span className="text-xs font-extrabold tracking-widest text-brand-600 dark:text-brand-400">
                  {step.num}
                </span>
                <CardTitle className="mt-2">{step.title}</CardTitle>
              </CardHeader>
              <CardContent>
                <CardDescription>{step.desc}</CardDescription>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      {/* Owners & Tenants Split */}
      <section className="border-y border-line-subtle bg-surface-card">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 py-20 sm:px-6 lg:grid-cols-2 lg:px-8">
          <Card className="bg-surface-canvas p-8">
            <p className="text-xs font-semibold uppercase tracking-wider text-brand-600 dark:text-brand-400">
              {t('home.owners.eyebrow')}
            </p>
            <h2 className="mt-2 text-2xl font-bold text-ink-primary">{t('home.owners.title')}</h2>
            <ul className="mt-6 space-y-3.5 text-sm text-ink-secondary">
              {[t('home.owners.point1'), t('home.owners.point2'), t('home.owners.point3')].map(
                (point) => (
                  <li key={point} className="flex items-start gap-3">
                    <Check
                      className="mt-0.5 h-4 w-4 shrink-0 text-brand-600 dark:text-brand-400"
                      aria-hidden="true"
                    />
                    <span>{point}</span>
                  </li>
                ),
              )}
            </ul>
          </Card>

          <Card className="bg-surface-canvas p-8">
            <p className="text-xs font-semibold uppercase tracking-wider text-tealAccent-600 dark:text-tealAccent-500">
              {t('home.tenants.eyebrow')}
            </p>
            <h2 className="mt-2 text-2xl font-bold text-ink-primary">{t('home.tenants.title')}</h2>
            <ul className="mt-6 space-y-3.5 text-sm text-ink-secondary">
              {[t('home.tenants.point1'), t('home.tenants.point2'), t('home.tenants.point3')].map(
                (point) => (
                  <li key={point} className="flex items-start gap-3">
                    <Check
                      className="mt-0.5 h-4 w-4 shrink-0 text-tealAccent-600 dark:text-tealAccent-500"
                      aria-hidden="true"
                    />
                    <span>{point}</span>
                  </li>
                ),
              )}
            </ul>
          </Card>
        </div>
      </section>

      {/* Pricing Preview */}
      <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-sm font-semibold uppercase tracking-wider text-brand-600 dark:text-brand-400">
            {t('pricing.eyebrow')}
          </p>
          <h2 className="mt-2 text-3xl font-bold tracking-tight text-ink-primary sm:text-4xl">
            {t('pricing.title')}
          </h2>
          <p className="mt-3 text-base text-ink-secondary">{t('pricing.subtitle')}</p>
        </div>

        <div className="mt-12 grid gap-6 lg:grid-cols-3">
          {pricingTiers.map((tier) => (
            <Card
              key={tier.id}
              elevated={tier.popular}
              className={tier.popular ? 'border-brand-600 dark:border-brand-500' : ''}
            >
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle>{tier.name}</CardTitle>
                  {tier.popular && <Badge variant="brand">{t('pricing.popularBadge')}</Badge>}
                </div>
                <CardDescription>{tier.desc}</CardDescription>
                <div className="mt-5 flex items-baseline gap-2">
                  <span className="text-3xl font-extrabold text-ink-primary">
                    {formatCurrency(tier.price)}
                  </span>
                  <span className="text-xs font-medium text-ink-muted">{t('common.perMonth')}</span>
                </div>
              </CardHeader>
              <CardContent className="space-y-5">
                <ul className="space-y-2.5 text-sm text-ink-secondary">
                  {tier.features.map((feat) => (
                    <li key={feat} className="flex items-start gap-2.5">
                      <Check
                        className="mt-0.5 h-4 w-4 shrink-0 text-tealAccent-600"
                        aria-hidden="true"
                      />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
                <Link
                  to={localizedPath('/contact')}
                  className={buttonClassName({
                    variant: tier.popular ? 'primary' : 'outline',
                    size: 'md',
                    className: 'w-full',
                  })}
                >
                  {t('pricing.cta')}
                </Link>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      {/* FAQ */}
      <section className="border-t border-line-subtle bg-surface-card">
        <div className="mx-auto max-w-4xl px-4 py-20 sm:px-6 lg:px-8">
          <div className="text-center">
            <p className="text-sm font-semibold uppercase tracking-wider text-brand-600 dark:text-brand-400">
              {t('faq.eyebrow')}
            </p>
            <h2 className="mt-2 text-3xl font-bold tracking-tight text-ink-primary">
              {t('faq.title')}
            </h2>
          </div>
          <div className="mt-10">
            <Accordion items={faqs} />
          </div>
        </div>
      </section>

      {/* Final CTA */}
      <section className="bg-brand-600 text-white dark:bg-brand-800">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-6 px-4 py-14 sm:px-6 md:flex-row md:items-center lg:px-8">
          <div>
            <h2 className="text-2xl font-bold sm:text-3xl">{t('home.finalCta.title')}</h2>
            <p className="mt-2 max-w-xl text-sm text-brand-100 sm:text-base">
              {t('home.finalCta.subtitle')}
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              to={localizedPath('/contact')}
              className="inline-flex h-11 items-center justify-center rounded-xl bg-white px-5 text-sm font-semibold text-brand-700 hover:bg-brand-50 transition-colors"
            >
              {t('common.contactSales')}
            </Link>
            <Link
              to={localizedPath('/pg-management')}
              data-canonical-url={buildCanonicalUrl('/', locale)}
              className="inline-flex h-11 items-center justify-center rounded-xl border border-white/40 px-5 text-sm font-semibold text-white hover:bg-white/10 transition-colors"
            >
              {t('nav.pgManagement')}
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
