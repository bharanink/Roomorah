import { ApiClientError } from '@roomorah/api-client';
import { zodResolver } from '@hookform/resolvers/zod';
import { updateOrganizationSchema } from '@roomorah/validation';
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
  const { user, activeWorkspace, hasPermission, restoreSession, logoutAll } = useAuth();
  const { t, localizedPath } = useLocale();
  const { pushToast } = useToast();
  const navigate = useNavigate();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const canUpdateOrg = hasPermission('organization.update');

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
