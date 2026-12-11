import { ApiClientError } from '@roomorah/api-client';
import { zodResolver } from '@hookform/resolvers/zod';
import { verifyEmailSchema } from '@roomorah/validation';
import { CheckCircle2 } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useSearchParams } from 'react-router-dom';
import type { z } from 'zod';
import { Button, Card, ErrorState, Input } from '../components/ui';
import { useAuth } from '../contexts/AuthContext';
import { useLocale } from '../contexts/LocaleContext';
import { apiClient } from '../lib/api';
import { SeoHead } from '../seo/SeoHead';

type VerifyValues = z.infer<typeof verifyEmailSchema>;

export function VerifyEmailPage() {
  const { t, localizedPath } = useLocale();
  const { user, restoreSession } = useAuth();
  const [searchParams] = useSearchParams();
  const [verified, setVerified] = useState(false);
  const [resentMessage, setResentMessage] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<VerifyValues>({
    resolver: zodResolver(verifyEmailSchema),
    defaultValues: {
      token: searchParams.get('token') ?? '',
    },
  });

  const translateValidation = (code?: string) => {
    if (!code) return undefined;
    return code.startsWith('validation.') ? t(code as Parameters<typeof t>[0]) : code;
  };

  const onSubmit = async (values: VerifyValues) => {
    setErrorMsg(null);
    try {
      await apiClient.verifyEmail(values);
      setVerified(true);
      if (user) {
        await restoreSession();
      }
    } catch (error) {
      setErrorMsg(error instanceof ApiClientError ? error.message : t('contact.form.errorDesc'));
    }
  };

  const handleResend = async () => {
    setErrorMsg(null);
    try {
      await apiClient.resendVerification(user?.email);
      setResentMessage(t('auth.verify.resent'));
    } catch (error) {
      setErrorMsg(error instanceof ApiClientError ? error.message : t('contact.form.errorDesc'));
    }
  };

  return (
    <>
      <SeoHead
        title={t('seo.verifyEmail.title')}
        description={t('seo.verifyEmail.description')}
        basePath="/verify-email"
        noindex
      />

      <section className="mx-auto max-w-md px-4 py-16 sm:px-6">
        <Card elevated className="p-6 sm:p-8">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600 dark:bg-brand-900/40 dark:text-brand-300">
            <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
          </div>
          <h1 className="mt-5 text-2xl font-bold text-ink-primary">{t('auth.verify.title')}</h1>
          <p className="mt-2 text-sm text-ink-secondary">{t('auth.verify.subtitle')}</p>

          {verified && (
            <div
              role="status"
              className="mt-5 rounded-xl border border-emerald-300/70 bg-[var(--status-success-bg)] p-3.5 text-sm text-[var(--status-success-fg)]"
            >
              {t('auth.verify.success')}
            </div>
          )}

          {resentMessage && (
            <div
              role="status"
              className="mt-4 rounded-xl border border-brand-200 bg-brand-50 p-3 text-xs text-brand-700 dark:border-brand-700/60 dark:bg-brand-900/40 dark:text-brand-200"
            >
              {resentMessage}
            </div>
          )}

          {errorMsg && (
            <div className="mt-5">
              <ErrorState title={t('auth.verify.title')} description={errorMsg} />
            </div>
          )}

          <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-6 space-y-4">
            <Input
              label={t('auth.verify.token')}
              error={translateValidation(errors.token?.message)}
              {...register('token')}
            />
            <Button type="submit" variant="primary" className="w-full" loading={isSubmitting}>
              {t('auth.verify.submit')}
            </Button>
          </form>

          {user && (
            <div className="mt-3">
              <Button variant="outline" className="w-full" onClick={() => void handleResend()}>
                {t('auth.verify.resend')}
              </Button>
            </div>
          )}

          <p className="mt-6 text-center text-sm text-ink-secondary">
            <Link
              to={localizedPath(user ? '/app' : '/login')}
              className="font-semibold text-brand-600 hover:underline dark:text-brand-400"
            >
              {user ? t('workspace.nav.dashboard') : t('nav.login')}
            </Link>
          </p>
        </Card>
      </section>
    </>
  );
}
