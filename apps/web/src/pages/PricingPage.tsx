import type { SubscriptionPlanData } from '@roomorah/shared-types';
import { Check } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  buttonClassName,
} from '../components/ui';
import { useLocale } from '../contexts/LocaleContext';
import { apiClient } from '../lib/api';
import { SeoHead, buildBreadcrumbJsonLd, buildCanonicalUrl } from '../seo/SeoHead';

export function PricingPage() {
  const { locale, t, localizedPath, formatCurrency } = useLocale();
  const [livePlans, setLivePlans] = useState<readonly SubscriptionPlanData[] | null>(null);

  useEffect(() => {
    let mounted = true;
    void apiClient
      .getPublicSubscriptionPlans()
      .then((res) => {
        if (mounted && res.data.plans.length > 0) {
          setLivePlans(res.data.plans);
        }
      })
      .catch(() => {
        // Fallback to static i18n tiers cleanly when offline or in static preview
      });
    return () => {
      mounted = false;
    };
  }, []);

  const fallbackTiers = [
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

  const tiers = livePlans
    ? livePlans.map((plan) => ({
        id: plan.code,
        name: plan.name,
        price: Number(plan.monthlyPriceInr),
        desc: plan.tagline || plan.description,
        features: [
          plan.maxProperties
            ? `Up to ${plan.maxProperties} PG properties`
            : 'Unlimited PG properties',
          plan.maxBeds ? `Up to ${plan.maxBeds} beds` : 'Unlimited beds & tenants',
          plan.maxStaffAccounts
            ? `Up to ${plan.maxStaffAccounts} staff accounts`
            : 'Unlimited staff & custom RBAC',
        ],
        popular: plan.code === 'professional',
      }))
    : fallbackTiers;

  return (
    <>
      <SeoHead
        title={t('seo.pricing.title')}
        description={t('seo.pricing.description')}
        basePath="/pricing"
        structuredData={buildBreadcrumbJsonLd([
          { name: t('nav.home'), url: buildCanonicalUrl('/', locale) },
          { name: t('nav.pricing'), url: buildCanonicalUrl('/pricing', locale) },
        ])}
      />

      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-2xl text-center">
          <Badge variant="brand">{t('pricing.eyebrow')}</Badge>
          <h1 className="mt-4 text-4xl font-extrabold tracking-tight text-ink-primary">
            {t('pricing.title')}
          </h1>
          <p className="mt-4 text-lg text-ink-secondary">{t('pricing.subtitle')}</p>
        </div>

        <div className="mt-12 grid gap-6 lg:grid-cols-3">
          {tiers.map((tier) => (
            <Card
              key={tier.id}
              elevated={tier.popular}
              className={tier.popular ? 'border-brand-600 dark:border-brand-500' : ''}
            >
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle as="h2">{tier.name}</CardTitle>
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
    </>
  );
}
