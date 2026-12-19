import { ApiClientError } from '@roomorah/api-client';
import { zodResolver } from '@hookform/resolvers/zod';
import { registerSchema, type RegisterSchemaOutput } from '@roomorah/validation';
import { Building2 } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router-dom';
import { LanguageSwitcher } from '../components/layout/LanguageSwitcher';
import { Button, Card, ErrorState, Input, useToast } from '../components/ui';
import { useAuth } from '../contexts/AuthContext';
import { useLocale } from '../contexts/LocaleContext';
import { SeoHead } from '../seo/SeoHead';

export function RegisterPage() {
  const { t, localizedPath } = useLocale();
  const { register: registerAccount } = useAuth();
  const { pushToast } = useToast();
  const navigate = useNavigate();
  const [submitError, setSubmitError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterSchemaOutput>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      acceptTerms: false,
    },
  });

  const translateValidation = (code?: string) => {
    if (!code) return undefined;
    return code.startsWith('validation.') ? t(code as Parameters<typeof t>[0]) : code;
  };

  const onSubmit = async (values: RegisterSchemaOutput) => {
    setSubmitError(null);
    try {
      const session = await registerAccount(values);
      pushToast({
        type: 'success',
        title: t('auth.register.title'),
      });
      const canOnboard = session.activeWorkspace?.permissions.includes('onboarding.manage');
      navigate(localizedPath(canOnboard ? '/app/onboarding' : '/app'), { replace: true });
    } catch (error) {
      if (error instanceof ApiClientError) {
        setSubmitError(error.message);
      } else {
        setSubmitError(t('auth.register.failed'));
      }
    }
  };

  return (
    <>
      <SeoHead
        title={t('seo.register.title')}
        description={t('seo.register.description')}
        basePath="/register"
        noindex
      />

      <section className="mx-auto max-w-lg px-4 py-12 sm:px-6 sm:py-16">
        <Card elevated className="p-6 sm:p-8">
          <div className="flex items-start justify-between gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600 dark:bg-brand-900/40 dark:text-brand-300">
              <Building2 className="h-5 w-5" aria-hidden="true" />
            </div>
            <LanguageSwitcher testId="register-language-switcher" />
          </div>

          <h1 className="mt-5 text-2xl font-bold text-ink-primary">{t('auth.register.title')}</h1>
          <p className="mt-2 text-sm text-ink-secondary">{t('auth.register.realSubtitle')}</p>

          {submitError && (
            <div className="mt-5">
              <ErrorState title={t('auth.register.failed')} description={submitError} />
            </div>
          )}

          <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-6 space-y-4">
            <Input
              label={t('auth.register.ownerName')}
              autoComplete="name"
              placeholder="Meera Nair"
              error={translateValidation(errors.fullName?.message)}
              {...register('fullName')}
            />
            <Input
              label={t('auth.register.optionalOrg')}
              placeholder="Sri Lakshmi PG Homes"
              error={translateValidation(errors.organizationName?.message)}
              {...register('organizationName')}
            />
            <div className="grid gap-4 sm:grid-cols-2">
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
                label={t('auth.register.phone')}
                placeholder="9840012345"
                error={translateValidation(errors.phoneNumber?.message)}
                {...register('phoneNumber')}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label={t('auth.login.password')}
                type="password"
                autoComplete="new-password"
                placeholder="••••••••"
                error={translateValidation(errors.password?.message)}
                {...register('password')}
              />
              <Input
                label={t('auth.register.confirmPassword')}
                type="password"
                autoComplete="new-password"
                placeholder="••••••••"
                error={translateValidation(errors.confirmPassword?.message)}
                {...register('confirmPassword')}
              />
            </div>

            <div className="space-y-1">
              <label className="flex items-start gap-2.5 text-sm text-ink-secondary cursor-pointer">
                <input
                  type="checkbox"
                  className="mt-1 h-4 w-4 rounded border-line-strong text-brand-600"
                  {...register('acceptTerms')}
                />
                <span>
                  {t('auth.register.acceptTerms')}{' '}
                  <Link
                    to={localizedPath('/terms')}
                    className="font-semibold text-brand-600 hover:underline dark:text-brand-400"
                  >
                    {t('nav.terms')}
                  </Link>
                  {' / '}
                  <Link
                    to={localizedPath('/privacy-policy')}
                    className="font-semibold text-brand-600 hover:underline dark:text-brand-400"
                  >
                    {t('nav.privacy')}
                  </Link>
                </span>
              </label>
              {errors.acceptTerms?.message && (
                <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
                  {translateValidation(errors.acceptTerms.message)}
                </p>
              )}
            </div>

            <Button type="submit" variant="primary" className="w-full" loading={isSubmitting}>
              {isSubmitting ? t('auth.register.submitting') : t('auth.register.submit')}
            </Button>
          </form>

          <p className="mt-6 text-center text-sm text-ink-secondary">
            {t('auth.register.hasAccount')}{' '}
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
