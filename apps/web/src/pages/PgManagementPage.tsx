import { Building2, IndianRupee, ShieldCheck } from 'lucide-react';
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
import { SeoHead, buildBreadcrumbJsonLd, buildCanonicalUrl } from '../seo/SeoHead';

export function PgManagementPage() {
  const { locale, t, localizedPath } = useLocale();

  const workflows = [
    {
      icon: Building2,
      title: t('pgPage.workflow.item1.title'),
      desc: t('pgPage.workflow.item1.desc'),
    },
    {
      icon: IndianRupee,
      title: t('pgPage.workflow.item2.title'),
      desc: t('pgPage.workflow.item2.desc'),
    },
    {
      icon: ShieldCheck,
      title: t('pgPage.workflow.item3.title'),
      desc: t('pgPage.workflow.item3.desc'),
    },
  ];

  return (
    <>
      <SeoHead
        title={t('seo.pgManagement.title')}
        description={t('seo.pgManagement.description')}
        basePath="/pg-management"
        structuredData={buildBreadcrumbJsonLd([
          { name: t('nav.home'), url: buildCanonicalUrl('/', locale) },
          { name: t('nav.pgManagement'), url: buildCanonicalUrl('/pg-management', locale) },
        ])}
      />

      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="max-w-3xl">
          <Badge variant="brand">{t('nav.pgManagement')}</Badge>
          <h1 className="mt-4 text-4xl font-extrabold tracking-tight text-ink-primary">
            {t('pgPage.hero.title')}
          </h1>
          <p className="mt-4 text-lg text-ink-secondary">{t('pgPage.hero.subtitle')}</p>
        </div>

        <div className="mt-14">
          <h2 className="text-2xl font-bold text-ink-primary">{t('pgPage.workflow.title')}</h2>
          <div className="mt-6 grid gap-6 md:grid-cols-3">
            {workflows.map((wf) => {
              const Icon = wf.icon;
              return (
                <Card key={wf.title}>
                  <CardHeader>
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-tealAccent-50 text-tealAccent-700 dark:bg-tealAccent-700/20 dark:text-tealAccent-500">
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <CardTitle className="mt-4">{wf.title}</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <CardDescription>{wf.desc}</CardDescription>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </div>

        <div className="mt-12 flex flex-wrap gap-4">
          <Link
            to={localizedPath('/register')}
            className={buttonClassName({ variant: 'primary', size: 'lg' })}
          >
            {t('common.getStarted')}
          </Link>
          <Link
            to={localizedPath('/features')}
            className={buttonClassName({ variant: 'outline', size: 'lg' })}
          >
            {t('common.exploreFeatures')}
          </Link>
        </div>
      </section>
    </>
  );
}
