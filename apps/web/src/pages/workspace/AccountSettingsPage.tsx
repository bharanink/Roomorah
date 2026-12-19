import { ApiClientError } from '@roomorah/api-client';
import { zodResolver } from '@hookform/resolvers/zod';
import { SUPPORTED_LOCALES, getLocaleTranslationCoverage } from '@roomorah/i18n';
import type { SupportedLocale } from '@roomorah/shared-types';
import { updateOrganizationSchema } from '@roomorah/validation';
import { Globe } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router-dom';
import type { z } from 'zod';
import {
  Button,
  Card,
  ErrorState,
  Input,
  Select,
  buttonClassName,
  useToast,
} from '../../components/ui';
import { useAuth } from '../../contexts/AuthContext';
import { useLocale } from '../../contexts/LocaleContext';
import { apiClient } from '../../lib/api';
import { SeoHead } from '../../seo/SeoHead';

type UpdateOrgValues = z.infer<typeof updateOrganizationSchema>;

export function AccountSettingsPage() {
  const { user, activeWorkspace, hasPermission, restoreSession, updatePreferences, logoutAll } =
    useAuth();
  const { locale, t, switchLocale, localizedPath } = useLocale();
  const { pushToast } = useToast();
  const navigate = useNavigate();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedLang, setSelectedLang] = useState<SupportedLocale>(
    user?.preferredLanguage ?? locale,
  );
  const [savingLang, setSavingLang] = useState(false);

  const canUpdateOrg = hasPermission('organization.update');

  const handleSaveLanguage = async () => {
    setSavingLang(true);
    try {
      await updatePreferences({ preferredLanguage: selectedLang });
      switchLocale(selectedLang);
      pushToast({ type: 'success', title: t('auth.languageSaved') });
    } catch (error) {
      pushToast({
        type: 'error',
        title: error instanceof ApiClientError ? error.message : t('contact.form.errorDesc'),
      });
    } finally {
      setSavingLang(false);
    }
  };

  const langCoverage = getLocaleTranslationCoverage(selectedLang);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<UpdateOrgValues>({
    resolver: zodResolver(updateOrganizationSchema),
    values: {
      name: activeWorkspace?.organization.name ?? '',
      businessType: activeWorkspace?.organization.businessType ?? 'pg',
    },
  });

  const translateValidation = (code?: string) => {
    if (!code) return undefined;
    return code.startsWith('validation.') ? t(code as Parameters<typeof t>[0]) : code;
  };

  const onSaveOrg = async (values: UpdateOrgValues) => {
    if (!activeWorkspace) return;
    setErrorMsg(null);
    try {
      await apiClient.updateOrganization(activeWorkspace.organization.id, values);
      await restoreSession();
      pushToast({ type: 'success', title: t('workspace.settings.orgSaved') });
    } catch (error) {
      setErrorMsg(error instanceof ApiClientError ? error.message : t('contact.form.errorDesc'));
    }
  };

  const handleLogoutAll = async () => {
    await logoutAll();
    navigate(localizedPath('/login'));
  };

  return (
    <>
      <SeoHead
        title={t('seo.workspace.title')}
        description={t('seo.workspace.description')}
        basePath="/app/settings"
        noindex
      />

      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-ink-primary">{t('workspace.settings.title')}</h1>
          <p className="mt-1 text-sm text-ink-secondary">{t('workspace.settings.subtitle')}</p>
        </div>

        <Card className="p-6 space-y-4">
          <h2 className="text-lg font-semibold text-ink-primary">{user?.fullName}</h2>
          <p className="text-sm text-ink-secondary">{user?.email}</p>
          <div className="flex flex-wrap gap-3">
            {!user?.emailVerifiedAt && (
              <Link
                to={localizedPath('/verify-email')}
                className={buttonClassName({ variant: 'outline', size: 'sm' })}
              >
                {t('auth.verify.submit')}
              </Link>
            )}
            <Button variant="danger" size="sm" onClick={() => void handleLogoutAll()}>
              {t('auth.logoutAll')}
            </Button>
          </div>
        </Card>

        <Card className="p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-lg font-semibold text-ink-primary">
                <Globe className="h-5 w-5 text-brand-600" aria-hidden="true" />
                <span>{t('settings.languageTitle')}</span>
              </h2>
              <p className="mt-1 text-sm text-ink-secondary">{t('settings.languageSubtitle')}</p>
            </div>
            <span className="rounded-full bg-brand-50 px-2.5 py-1 text-xs font-semibold text-brand-700 dark:bg-brand-900/40 dark:text-brand-200">
              {t('settings.coverageLabel')}: {langCoverage.percentage}%
            </span>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <Select
                aria-label={t('common.selectLanguage')}
                value={selectedLang}
                onChange={(e) => setSelectedLang(e.target.value as SupportedLocale)}
                options={SUPPORTED_LOCALES.map((item) => ({
                  value: item.code,
                  label: `${item.nativeLabel} — ${item.englishLabel} (${item.dir.toUpperCase()})`,
                }))}
              />
            </div>
            <div className="flex items-end">
              <Button
                type="button"
                variant="primary"
                className="w-full"
                loading={savingLang}
                data-testid="save-language-preference-btn"
                onClick={() => void handleSaveLanguage()}
              >
                {t('settings.saveLanguage')}
              </Button>
            </div>
          </div>
        </Card>

        {canUpdateOrg && activeWorkspace && (
          <Card className="p-6">
            <h2 className="text-lg font-semibold text-ink-primary">
              {activeWorkspace.organization.name}
            </h2>

            {errorMsg && (
              <div className="mt-4">
                <ErrorState title={t('workspace.settings.title')} description={errorMsg} />
              </div>
            )}

            <form
              onSubmit={handleSubmit(onSaveOrg)}
              noValidate
              className="mt-4 grid gap-4 sm:grid-cols-3"
            >
              <Input
                label={t('workspace.org.name')}
                error={translateValidation(errors.name?.message)}
                {...register('name')}
              />
              <Select
                label={t('workspace.org.businessType')}
                options={[
                  { value: 'pg', label: 'Paying Guest (PG)' },
                  { value: 'hostel', label: 'Hostel' },
                  { value: 'coliving', label: 'Co-Living' },
                  { value: 'rental', label: 'Rental' },
                ]}
                {...register('businessType')}
              />
              <div className="flex items-end">
                <Button type="submit" variant="primary" className="w-full" loading={isSubmitting}>
                  {t('workspace.settings.saveOrg')}
                </Button>
              </div>
            </form>
          </Card>
        )}
      </div>
    </>
  );
}
