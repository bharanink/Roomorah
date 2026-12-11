import { zodResolver } from '@hookform/resolvers/zod';
import type { ContactInquiryReceipt } from '@roomorah/shared-types';
import { contactInquirySchema, type ContactInquirySchemaOutput } from '@roomorah/validation';
import { CheckCircle2 } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import {
  Badge,
  Button,
  Card,
  ErrorState,
  Input,
  Select,
  Textarea,
  useToast,
} from '../components/ui';
import { useLocale } from '../contexts/LocaleContext';
import { apiClient } from '../lib/api';
import { SeoHead, buildBreadcrumbJsonLd, buildCanonicalUrl } from '../seo/SeoHead';

export function ContactPage() {
  const { locale, t } = useLocale();
  const { pushToast } = useToast();
  const [receipt, setReceipt] = useState<ContactInquiryReceipt | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ContactInquirySchemaOutput>({
    resolver: zodResolver(contactInquirySchema),
    defaultValues: {
      fullName: '',
      email: '',
      phone: '',
      propertyCount: undefined,
      city: '',
      message: '',
    },
  });

  const translateValidation = (code?: string) => {
    if (!code) return undefined;
    if (code.startsWith('validation.')) {
      return t(code as Parameters<typeof t>[0]);
    }
    return code;
  };

  const onSubmit = async (values: ContactInquirySchemaOutput) => {
    setSubmitError(null);
    try {
      const response = await apiClient.submitContactInquiry(values);
      setReceipt(response.data);
      pushToast({
        type: 'success',
        title: t('contact.form.successTitle'),
        description: t('contact.form.successDesc', { referenceId: response.data.referenceId }),
      });
      reset();
    } catch {
      setSubmitError(t('contact.form.errorDesc'));
      pushToast({
        type: 'error',
        title: t('contact.form.errorTitle'),
        description: t('contact.form.errorDesc'),
      });
    }
  };

  return (
    <>
      <SeoHead
        title={t('seo.contact.title')}
        description={t('seo.contact.description')}
        basePath="/contact"
        structuredData={buildBreadcrumbJsonLd([
          { name: t('nav.home'), url: buildCanonicalUrl('/', locale) },
          { name: t('nav.contact'), url: buildCanonicalUrl('/contact', locale) },
        ])}
      />

      <section className="mx-auto max-w-3xl px-4 py-16 sm:px-6 lg:px-8">
        <Badge variant="brand">{t('nav.contact')}</Badge>
        <h1 className="mt-4 text-4xl font-extrabold tracking-tight text-ink-primary">
          {t('contact.hero.title')}
        </h1>
        <p className="mt-4 text-lg text-ink-secondary">{t('contact.hero.subtitle')}</p>

        <Card className="mt-10 p-6 sm:p-8">
          {receipt && (
            <div
              role="status"
              className="mb-6 flex items-start gap-3 rounded-xl border border-emerald-300/70 bg-[var(--status-success-bg)] p-4 dark:border-emerald-700/50"
            >
              <CheckCircle2
                className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600"
                aria-hidden="true"
              />
              <div>
                <h2 className="text-sm font-semibold text-ink-primary">
                  {t('contact.form.successTitle')}
                </h2>
                <p className="mt-1 text-sm text-ink-secondary">
                  {t('contact.form.successDesc', { referenceId: receipt.referenceId })}
                </p>
              </div>
            </div>
          )}

          {submitError && (
            <div className="mb-6">
              <ErrorState
                title={t('contact.form.errorTitle')}
                description={submitError}
                retryLabel={t('common.retry')}
                onRetry={() => setSubmitError(null)}
              />
            </div>
          )}

          <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5">
            <div className="grid gap-5 sm:grid-cols-2">
              <Input
                label={t('contact.form.fullName')}
                placeholder={t('contact.form.fullNamePlaceholder')}
                error={translateValidation(errors.fullName?.message)}
                {...register('fullName')}
              />
              <Input
                label={t('contact.form.email')}
                type="email"
                placeholder={t('contact.form.emailPlaceholder')}
                error={translateValidation(errors.email?.message)}
                {...register('email')}
              />
            </div>

            <div className="grid gap-5 sm:grid-cols-3">
              <Input
                label={t('contact.form.phone')}
                placeholder={t('contact.form.phonePlaceholder')}
                error={translateValidation(errors.phone?.message)}
                {...register('phone')}
              />
              <Select
                label={t('contact.form.propertyCount')}
                placeholder={t('contact.form.propertyCountPlaceholder')}
                options={[
                  { value: '1', label: '1 PG' },
                  { value: '2-5', label: '2 - 5 PGs' },
                  { value: '6-15', label: '6 - 15 PGs' },
                  { value: '16+', label: '16+ PGs' },
                ]}
                {...register('propertyCount', {
                  setValueAs: (value: string) => (value === '' ? undefined : value),
                })}
              />
              <Input
                label={t('contact.form.city')}
                placeholder={t('contact.form.cityPlaceholder')}
                error={translateValidation(errors.city?.message)}
                {...register('city')}
              />
            </div>

            <Textarea
              label={t('contact.form.message')}
              placeholder={t('contact.form.messagePlaceholder')}
              error={translateValidation(errors.message?.message)}
              {...register('message')}
            />

            <Button type="submit" variant="primary" size="lg" loading={isSubmitting}>
              {isSubmitting ? t('contact.form.submitting') : t('contact.form.submit')}
            </Button>
          </form>
        </Card>
      </section>
    </>
  );
}
