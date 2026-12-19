import { ApiClientError } from '@roomorah/api-client';
import { zodResolver } from '@hookform/resolvers/zod';
import { resetPasswordSchema } from '@roomorah/validation';
import { KeyRound } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useSearchParams } from 'react-router-dom';
import type { z } from 'zod';
import { LanguageSwitcher } from '../components/layout/LanguageSwitcher';
import { Button, Card, ErrorState, Input } from '../components/ui';
import { useLocale } from '../contexts/LocaleContext';
import { apiClient } from '../lib/api';
import { SeoHead } from '../seo/SeoHead';

type ResetValues = z.infer<typeof resetPasswordSchema>;

export function ResetPasswordPage() {
  const { t, localizedPath } = useLocale();
  const [searchParams] = useSearchParams();
  const [done, setDone] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ResetValues>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: {
      token: searchParams.get('token') ?? '',
    },
  });

  const translateValidation = (code?: string) => {
    if (!code) return undefined;
    return code.startsWith('validation.') ? t(code as Parameters<typeof t>[0]) : code;
  };

  const onSubmit = async (values: ResetValues) => {
    setErrorMsg(null);
    try {
      await apiClient.resetPassword(values);
      setDone(true);
    } catch (error) {
      setErrorMsg(error instanceof ApiClientError ? error.message : t('contact.form.errorDesc'));
    }
  };

  return (
    <>
      <SeoHead
        title={t('seo.resetPassword.title')}
        description={t('seo.resetPassword.description')}
        basePath="/reset-password"
        noindex
      />

      <section className="mx-auto max-w-md px-4 py-12 sm:px-6 sm:py-16">
        <Card elevated className="p-6 sm:p-8">
          <div className="flex items-start justify-between gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600 dark:bg-brand-900/40 dark:text-brand-300">
              <KeyRound className="h-5 w-5" aria-hidden="true" />
            </div>
            <LanguageSwitcher />
          </div>
          <h1 className="mt-5 text-2xl font-bold text-ink-primary">{t('auth.reset.title')}</h1>
          <p className="mt-2 text-sm text-ink-secondary">{t('auth.reset.subtitle')}</p>

          {done && (
            <div
              role="status"
              className="mt-5 rounded-xl border border-emerald-300/70 bg-[var(--status-success-bg)] p-3.5 text-sm text-[var(--status-success-fg)]"
            >
              {t('auth.reset.success')}
            </div>
          )}

          {errorMsg && (
            <div className="mt-5">
              <ErrorState title={t('auth.reset.title')} description={errorMsg} />
            </div>
          )}

          <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-6 space-y-4">
            <Input
              label={t('auth.reset.token')}
              error={translateValidation(errors.token?.message)}
              {...register('token')}
            />
            <Input
              label={t('auth.reset.newPassword')}
              type="password"
              placeholder="••••••••"
              error={translateValidation(errors.newPassword?.message)}
              {...register('newPassword')}
            />
            <Input
              label={t('auth.register.confirmPassword')}
              type="password"
              placeholder="••••••••"
              error={translateValidation(errors.confirmPassword?.message)}
              {...register('confirmPassword')}
            />
            <Button type="submit" variant="primary" className="w-full" loading={isSubmitting}>
              {t('auth.reset.submit')}
            </Button>
          </form>

          <p className="mt-6 text-center text-sm text-ink-secondary">
            <Link
              to={localizedPath('/login')}
              className="font-semibold text-brand-600 hover:underline dark:text-brand-400"
            >
              {t('nav.login')}
            </Link>
          </p>
        </Card>
      </section>
    </>
  );
}
