import {
  BedDouble,
  Building2,
  IndianRupee,
  ShieldCheck,
  Smartphone,
  Users,
  Wrench,
} from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Modal,
  buttonClassName,
} from '../components/ui';
import { useLocale } from '../contexts/LocaleContext';
import { SeoHead, buildBreadcrumbJsonLd, buildCanonicalUrl } from '../seo/SeoHead';

type Category = 'all' | 'operations' | 'finance' | 'platform';

export function FeaturesPage() {
  const { locale, t, localizedPath } = useLocale();
  const [category, setCategory] = useState<Category>('all');
  const [selectedFeature, setSelectedFeature] = useState<{ title: string; desc: string } | null>(
    null,
  );

  const items = [
    {
      id: 'rooms',
      category: 'operations' as const,
      icon: BedDouble,
      title: t('home.features.f1.title'),
      desc: t('home.features.f1.desc'),
    },
    {
      id: 'tenants',
      category: 'operations' as const,
      icon: Users,
      title: t('home.features.f2.title'),
      desc: t('home.features.f2.desc'),
    },
    {
      id: 'rent',
      category: 'finance' as const,
      icon: IndianRupee,
      title: t('home.features.f3.title'),
      desc: t('home.features.f3.desc'),
    },
    {
      id: 'rbac',
      category: 'platform' as const,
      icon: ShieldCheck,
      title: t('home.features.f4.title'),
      desc: t('home.features.f4.desc'),
    },
    {
      id: 'maintenance',
      category: 'operations' as const,
      icon: Wrench,
      title: t('home.features.f5.title'),
      desc: t('home.features.f5.desc'),
    },
    {
      id: 'mobile',
      category: 'platform' as const,
      icon: Smartphone,
      title: t('home.features.f6.title'),
      desc: t('home.features.f6.desc'),
    },
    {
      id: 'multi-org',
      category: 'platform' as const,
      icon: Building2,
      title: t('home.benefits.item3.title'),
      desc: t('home.benefits.item3.desc'),
    },
  ];

  const filtered = items.filter((item) => category === 'all' || item.category === category);

  return (
    <>
      <SeoHead
        title={t('seo.features.title')}
        description={t('seo.features.description')}
        basePath="/features"
        structuredData={buildBreadcrumbJsonLd([
          { name: t('nav.home'), url: buildCanonicalUrl('/', locale) },
          { name: t('nav.features'), url: buildCanonicalUrl('/features', locale) },
        ])}
      />

      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="max-w-3xl">
          <Badge variant="brand">{t('home.features.eyebrow')}</Badge>
          <h1 className="mt-4 text-4xl font-extrabold tracking-tight text-ink-primary">
            {t('features.hero.title')}
          </h1>
          <p className="mt-4 text-lg text-ink-secondary">{t('features.hero.subtitle')}</p>
        </div>

        <div className="mt-8 flex flex-wrap gap-2" role="group" aria-label="Feature categories">
          {(
            [
              { id: 'all', label: t('features.filter.all') },
              { id: 'operations', label: t('features.filter.operations') },
              { id: 'finance', label: t('features.filter.finance') },
              { id: 'platform', label: t('features.filter.platform') },
            ] as const
          ).map((tab) => (
            <Button
              key={tab.id}
              variant={category === tab.id ? 'primary' : 'outline'}
              size="sm"
              onClick={() => setCategory(tab.id)}
            >
              {tab.label}
            </Button>
          ))}
        </div>

        <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((item) => {
            const Icon = item.icon;
            return (
              <Card key={item.id} interactive>
                <CardHeader>
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600 dark:bg-brand-900/40 dark:text-brand-300">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <CardTitle as="h2" className="mt-4">
                    {item.title}
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <CardDescription>{item.desc}</CardDescription>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setSelectedFeature({ title: item.title, desc: item.desc })}
                  >
                    {t('common.learnMore')}
                  </Button>
                </CardContent>
              </Card>
            );
          })}
        </div>

        <div className="mt-12 flex flex-wrap gap-3">
          <Link
            to={localizedPath('/pricing')}
            className={buttonClassName({ variant: 'primary', size: 'md' })}
          >
            {t('nav.pricing')}
          </Link>
          <Link
            to={localizedPath('/contact')}
            className={buttonClassName({ variant: 'outline', size: 'md' })}
          >
            {t('common.contactSales')}
          </Link>
        </div>
      </section>

      <Modal
        open={Boolean(selectedFeature)}
        onClose={() => setSelectedFeature(null)}
        title={selectedFeature?.title ?? ''}
        closeLabel={t('common.close')}
        footer={
          <Button variant="primary" size="sm" onClick={() => setSelectedFeature(null)}>
            {t('common.close')}
          </Button>
        }
      >
        <p className="text-sm leading-relaxed text-ink-secondary">{selectedFeature?.desc}</p>
      </Modal>
    </>
  );
}
