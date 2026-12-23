import { CheckCircle2, MapPin, Search, ShieldCheck, Utensils } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button, Card, CardContent, Input, buttonClassName } from '../../components/ui';
import { useLocale } from '../../contexts/LocaleContext';
import { SeoHead } from '../../seo/SeoHead';

export function ForTenantsPage() {
  const { t, localizedPath } = useLocale();
  const navigate = useNavigate();
  const [cityQuery, setCityQuery] = useState('');

  const handleQuickFind = (e: FormEvent) => {
    e.preventDefault();
    const qs = cityQuery.trim() ? `?q=${encodeURIComponent(cityQuery.trim())}` : '';
    navigate(`${localizedPath('/pgs')}${qs}`);
  };

  const benefits = [
    {
      icon: CheckCircle2,
      title: 'Live Bed Availability',
      desc: 'Availability reflects real PG inventory updated as beds are assigned or vacated.',
    },
    {
      icon: Utensils,
      title: 'Compare Food, AC, Wi-Fi & Rent',
      desc: 'See clear monthly rent, security deposit, sharing options, and included amenities upfront.',
    },
    {
      icon: MapPin,
      title: 'Search Near IT Parks & Colleges',
      desc: 'Filter by city, locality, PIN code, and neighbourhood landmarks across India.',
    },
    {
      icon: ShieldCheck,
      title: 'Direct Owner Enquiry & Verified Reviews',
      desc: 'Enquire without middleman fees and read feedback submitted only by verified stayed residents.',
    },
  ];

  return (
    <>
      <SeoHead
        title={t('seo.forTenants.title')}
        description={t('seo.forTenants.description')}
        basePath="/for-tenants"
      />

      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8 space-y-12">
        <div className="rounded-3xl border border-line-subtle bg-gradient-to-br from-tealAccent-50 via-surface-card to-brand-50/40 p-8 sm:p-12 dark:from-tealAccent-950/40 dark:via-surface-card dark:to-brand-950/40">
          <p className="text-xs font-bold uppercase tracking-widest text-tealAccent-700 dark:text-tealAccent-300">
            {t('nav.forTenants')}
          </p>
          <h1 className="mt-3 max-w-3xl text-3xl font-extrabold tracking-tight text-ink-primary sm:text-5xl">
            {t('marketplace.forTenantsTitle')}
          </h1>
          <p className="mt-4 max-w-2xl text-base text-ink-secondary">
            {t('seo.forTenants.description')}
          </p>

          <form
            onSubmit={handleQuickFind}
            className="mt-7 flex max-w-2xl flex-col gap-3 sm:flex-row"
          >
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute start-3.5 top-3.5 h-4 w-4 text-ink-muted"
                aria-hidden="true"
              />
              <Input
                placeholder={t('marketplace.searchPlaceholder')}
                value={cityQuery}
                onChange={(e) => setCityQuery(e.target.value)}
                className="ps-10"
              />
            </div>
            <Button type="submit" variant="primary">
              {t('marketplace.searchBtn')}
            </Button>
          </form>

          <div className="mt-6 flex flex-wrap gap-2">
            <Link
              to={localizedPath('/pgs?pgType=boys')}
              className={buttonClassName({ variant: 'outline', size: 'sm' })}
            >
              {t('marketplace.filters.boys')}
            </Link>
            <Link
              to={localizedPath('/pgs?pgType=girls')}
              className={buttonClassName({ variant: 'outline', size: 'sm' })}
            >
              {t('marketplace.filters.girls')}
            </Link>
            <Link
              to={localizedPath('/pgs?pgType=co_living')}
              className={buttonClassName({ variant: 'outline', size: 'sm' })}
            >
              {t('marketplace.filters.co_living')}
            </Link>
          </div>
        </div>

        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {benefits.map((b) => {
            const Icon = b.icon;
            return (
              <Card key={b.title}>
                <CardContent className="space-y-2.5 p-6">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-tealAccent-50 text-tealAccent-700 dark:bg-tealAccent-900/30 dark:text-tealAccent-300">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <h2 className="text-base font-bold text-ink-primary">{b.title}</h2>
                  <p className="text-sm text-ink-secondary">{b.desc}</p>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </section>
    </>
  );
}
