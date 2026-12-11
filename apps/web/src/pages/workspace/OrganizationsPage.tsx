import { ApiClientError } from '@roomorah/api-client';
import { zodResolver } from '@hookform/resolvers/zod';
import { createOrganizationSchema } from '@roomorah/validation';
import { Building2, Check } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import { Badge, Button, Card, ErrorState, Input, Select, useToast } from '../../components/ui';
import { useAuth } from '../../contexts/AuthContext';
import { useLocale } from '../../contexts/LocaleContext';
import { SeoHead } from '../../seo/SeoHead';

type CreateOrgValues = z.infer<typeof createOrganizationSchema>;

export function OrganizationsPage() {
  const { organizations, activeWorkspace, createOrganization, switchOrganization } = useAuth();
  const { t } = useLocale();
  const { pushToast } = useToast();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<CreateOrgValues>({
    resolver: zodResolver(createOrganizationSchema),
    defaultValues: { businessType: 'pg' },
  });

  const translateValidation = (code?: string) => {
    if (!code) return undefined;
    return code.startsWith('validation.') ? t(code as Parameters<typeof t>[0]) : code;
  };

  const onCreate = async (values: CreateOrgValues) => {
    setErrorMsg(null);
    try {
      await createOrganization(values);
      reset();
      pushToast({ type: 'success', title: t('workspace.org.createdToast') });
    } catch (error) {
      setErrorMsg(error instanceof ApiClientError ? error.message : t('contact.form.errorDesc'));
    }
  };

  const handleSwitch = async (orgId: string) => {
    setErrorMsg(null);
    try {
      await switchOrganization(orgId);
      pushToast({ type: 'success', title: t('workspace.org.switchedToast') });
    } catch (error) {
      setErrorMsg(error instanceof ApiClientError ? error.message : t('auth.sessionExpired'));
    }
  };

  return (
    <>
      <SeoHead
        title={t('seo.workspace.title')}
        description={t('seo.workspace.description')}
        basePath="/app/organizations"
        noindex
      />

      <div className="space-y-6">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-bold text-ink-primary">
            {t('workspace.nav.organizations')}
          </h1>
          <p className="text-sm text-ink-secondary">{t('workspace.org.label')}</p>
        </div>

        {errorMsg && <ErrorState title={t('workspace.nav.organizations')} description={errorMsg} />}

        <div className="grid gap-4 sm:grid-cols-2">
          {organizations.map((org) => {
            const isActive = activeWorkspace?.organization.id === org.id;
            return (
              <Card
                key={org.id}
                className={`p-5 ${isActive ? 'border-brand-600 dark:border-brand-500' : ''}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600 dark:bg-brand-900/40 dark:text-brand-300">
                      <Building2 className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <div>
                      <h2 className="text-base font-semibold text-ink-primary">{org.name}</h2>
                      <p className="text-xs text-ink-muted">
                        {org.roleDisplayName} • {org.businessType.toUpperCase()}
                      </p>
                    </div>
                  </div>
                  {isActive ? (
                    <Badge variant="success">
                      <Check className="h-3 w-3" aria-hidden="true" />
                      <span>Active</span>
                    </Badge>
                  ) : (
                    <Button variant="outline" size="sm" onClick={() => void handleSwitch(org.id)}>
                      {t('workspace.org.switch')}
                    </Button>
                  )}
                </div>
              </Card>
            );
          })}
        </div>

        <Card className="p-6">
          <h2 className="text-lg font-semibold text-ink-primary">
            {t('workspace.org.createTitle')}
          </h2>
          <form
            onSubmit={handleSubmit(onCreate)}
            noValidate
            className="mt-4 grid gap-4 sm:grid-cols-3"
          >
            <Input
              label={t('workspace.org.name')}
              placeholder="Lakshmi Residency PG"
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
                {t('workspace.org.createBtn')}
              </Button>
            </div>
          </form>
        </Card>
      </div>
    </>
  );
}
