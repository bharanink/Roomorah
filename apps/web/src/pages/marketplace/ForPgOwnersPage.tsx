import {
  BedDouble,
  Building2,
  CheckCircle2,
  Globe,
  IndianRupee,
  Inbox,
  MessageSquareWarning,
  Users,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { Accordion, Card, CardContent, buttonClassName } from '../../components/ui';
import { useLocale } from '../../contexts/LocaleContext';
import { SeoHead, buildFaqPageJsonLd } from '../../seo/SeoHead';

export function ForPgOwnersPage() {
  const { t, localizedPath } = useLocale();

  const faqs = [
    {
      question: 'Is listing my PG on the Roomorah Marketplace free right now?',
      answer:
        'Yes. Roomorah currently offers full PG management tools and public marketplace publishing at ₹0 listing fees while subscription plans are scheduled for a later phase.',
    },
    {
      question: 'Do my tenants see internal billing or other residents’ private data?',
      answer:
        'Never. Public listings only show photos, amenities, approximate rent, room sharing options, live available bed counts, and the public contact details you choose to publish.',
    },
    {
      question: 'How does live bed availability work on my public PG page?',
      answer:
        'Whenever you allocate, check in, transfer, or check out a resident in Roomorah, your public listing’s available and occupied bed counts update automatically.',
    },
  ];

  const capabilities = [
    {
      icon: BedDouble,
      title: 'Rooms & Live Bed Availability',
      desc: 'Sync room types and vacant beds automatically to your public PG listing.',
    },
    {
      icon: Users,
      title: 'Tenant Onboarding & KYC',
      desc: 'Track verified resident profiles, emergency contacts, documents, and stay history.',
    },
    {
      icon: IndianRupee,
      title: 'Monthly Rent & UPI Receipts',
      desc: 'Generate monthly rent invoices, utility bills, payment receipts, and expense P&L.',
    },
    {
      icon: MessageSquareWarning,
      title: 'PG Complaints Tracking',
      desc: 'Receive and resolve maintenance requests cleanly with tenant comments and timelines.',
    },
    {
      icon: Globe,
      title: 'SEO Public PG Pages',
      desc: 'Publish an indexed page at /pg/state/city/locality/your-pg with zero coding.',
    },
    {
      icon: Inbox,
      title: 'Direct Tenant Enquiries',
      desc: 'Collect verified tenant leads and track follow-ups without paying middleman brokerage.',
    },
  ];

  return (
    <>
      <SeoHead
        title={t('seo.forOwners.title')}
        description={t('seo.forOwners.description')}
        basePath="/for-pg-owners"
        structuredData={buildFaqPageJsonLd(faqs)}
      />

      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8 space-y-14">
        <div className="rounded-3xl border border-line-subtle bg-gradient-to-br from-brand-50 via-surface-card to-amber-50/40 p-8 sm:p-12 dark:from-brand-950/60 dark:via-surface-card dark:to-surface-subtle">
          <p className="text-xs font-bold uppercase tracking-widest text-brand-600 dark:text-brand-400">
            Roomorah for PG Owners
          </p>
          <h1 className="mt-3 max-w-3xl text-3xl font-extrabold tracking-tight text-ink-primary sm:text-5xl">
            {t('marketplace.forOwnersTitle')}
          </h1>
          <p className="mt-4 max-w-2xl text-base text-ink-secondary">
            {t('seo.forOwners.description')}
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link
              to={localizedPath('/register')}
              className={buttonClassName({ variant: 'primary', size: 'lg' })}
            >
              Register Your PG Free
            </Link>
            <Link
              to={localizedPath('/pgs')}
              className={buttonClassName({ variant: 'outline', size: 'lg' })}
            >
              {t('nav.findPg')}
            </Link>
            <Link
              to={localizedPath('/contact')}
              className={buttonClassName({ variant: 'ghost', size: 'lg' })}
            >
              {t('nav.contact')}
            </Link>
          </div>
        </div>

        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {capabilities.map((cap) => {
            const Icon = cap.icon;
            return (
              <Card key={cap.title}>
                <CardContent className="space-y-3 p-6">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600 dark:bg-brand-900/40 dark:text-brand-300">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <h2 className="text-base font-bold text-ink-primary">{cap.title}</h2>
                  <p className="text-sm text-ink-secondary">{cap.desc}</p>
                </CardContent>
              </Card>
            );
          })}
        </div>

        <Card>
          <CardContent className="flex flex-col gap-6 p-8 lg:flex-row lg:items-center lg:justify-between">
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                <span className="text-xs font-bold uppercase tracking-wider">
                  Current Plan Model
                </span>
              </div>
              <h2 className="text-2xl font-bold text-ink-primary">
                Complete Operations + Public PG Listing Included (₹0 / month during launch)
              </h2>
              <p className="max-w-2xl text-sm text-ink-secondary">
                No hidden listing commission or forced paid subscriptions. Create your account with
                any personal Gmail, Outlook, or business email and publish your PG in minutes.
              </p>
            </div>
            <Link
              to={localizedPath('/pricing')}
              className={buttonClassName({ variant: 'outline', size: 'md' })}
            >
              <Building2 className="h-4 w-4" aria-hidden="true" />
              <span>{t('nav.pricing')}</span>
            </Link>
          </CardContent>
        </Card>

        <div className="space-y-4">
          <h2 className="text-2xl font-bold text-ink-primary">{t('nav.help')}</h2>
          <Accordion
            items={faqs.map((f, idx) => ({
              id: `owner-faq-${idx}`,
              question: f.question,
              answer: f.answer,
            }))}
          />
        </div>
      </section>
    </>
  );
}
