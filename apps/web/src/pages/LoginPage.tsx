import { ApiClientError } from '@roomorah/api-client';
import { zodResolver } from '@hookform/resolvers/zod';
import { loginSchema, type LoginSchemaOutput } from '@roomorah/validation';
import { Lock } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { LanguageSwitcher } from '../components/layout/LanguageSwitcher';
import { Button, Card, ErrorState, Input, useToast } from '../components/ui';
import { useAuth } from '../contexts/AuthContext';
import { useLocale } from '../contexts/LocaleContext';
import { buildLocalizedPath } from '../seo/routes';
import { SeoHead } from '../seo/SeoHead';

export function LoginPage() {
  const { locale, t, localizedPath } = useLocale();
  const { login, sessionExpired, clearSessionExpired } = useAuth();
  const { pushToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [authError, setAuthError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginSchemaOutput>({
    resolver: zodResolver(loginSchema),
  });

  const translateValidation = (code?: string) => {
    if (!code) return undefined;
    return code.startsWith('validation.') ? t(code as Parameters<typeof t>[0]) : code;
  };

  const onSubmit = async (values: LoginSchemaOutput) => {
    setAuthError(null);
    clearSessionExpired();
    try {
      const session = await login(values);
      pushToast({
        type: 'success',
        title: t('nav.login'),
      });
      const targetLocale =
        session.user.preferredLanguage && session.user.preferredLanguage !== 'en'
          ? session.user.preferredLanguage
          : locale;
      const fromPath = (location.state as { from?: string } | null)?.from;
      navigate(
        fromPath && fromPath.startsWith('/app')
          ? fromPath
          : buildLocalizedPath('/app', targetLocale),
        { replace: true },
      );
    } catch (error) {
      if (error instanceof ApiClientError) {
        setAuthError(error.message);
      } else {
        setAuthError(t('auth.login.failed'));
      }
    }
  };

  return (
    <>
      <SeoHead
        title={t('seo.login.title')}
        description={t('seo.login.description')}
        basePath="/login"
        noindex
      />

      <section className="mx-auto max-w-md px-4 py-12 sm:px-6 sm:py-16">
        <Card elevated className="p-6 sm:p-8">
          <div className="flex items-start justify-between gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600 dark:bg-brand-900/40 dark:text-brand-300">
              <Lock className="h-5 w-5" aria-hidden="true" />
            </div>
            <LanguageSwitcher testId="auth-language-switcher" />
          </div>

          <h1 className="mt-5 text-2xl font-bold text-ink-primary">{t('auth.login.title')}</h1>
          <p className="mt-2 text-sm text-ink-secondary">{t('auth.login.realSubtitle')}</p>

          {sessionExpired && (
            <div
              role="status"
              className="mt-4 rounded-xl border border-amber-300/70 bg-[var(--status-warning-bg)] p-3 text-xs font-medium text-[var(--status-warning-fg)]"
            >
              {t('auth.sessionExpired')}
            </div>
          )}

          {authError && (
            <div className="mt-5">
              <ErrorState title={t('auth.login.title')} description={authError} />
            </div>
          )}

          <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-6 space-y-4">
            <Input
              label={t('auth.login.email')}
              type="email"
              autoComplete="email"
              placeholder="name@gmail.com"
              helperText={t('auth.personalEmailHint')}
              error={translateValidation(errors.email?.message)}
              {...register('email')}
            />
            <Input
              label={t('auth.login.password')}
              type="password"
              autoComplete="current-password"
              placeholder="••••••••"
              error={translateValidation(errors.password?.message)}
              {...register('password')}
            />

            <div className="flex justify-end">
              <Link
                to={localizedPath('/forgot-password')}
                className="text-xs font-semibold text-brand-600 hover:underline dark:text-brand-400"
              >
                {t('auth.login.forgotLink')}
              </Link>
            </div>

            <Button type="submit" variant="primary" className="w-full" loading={isSubmitting}>
              {isSubmitting ? t('auth.login.submitting') : t('auth.login.submit')}
            </Button>
          </form>

          <p className="mt-6 text-center text-sm text-ink-secondary">
            {t('auth.login.noAccount')}{' '}
            <Link
              to={localizedPath('/register')}
              className="font-semibold text-brand-600 hover:underline dark:text-brand-400"
            >
              {t('nav.register')}
            </Link>
          </p>
        </Card>
      </section>
    </>
  );
}
