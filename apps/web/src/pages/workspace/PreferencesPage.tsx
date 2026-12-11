import { ApiClientError } from '@roomorah/api-client';
import type { OrganizationPreferencesData } from '@roomorah/shared-types';
import { useCallback, useEffect, useState } from 'react';
import { ErrorState, LoadingState } from '../../components/ui';
import { FinancialPreferencesFormCard } from '../../components/workspace/FinancialPreferencesFormCard';
import { useAuth } from '../../contexts/AuthContext';
import { useLocale } from '../../contexts/LocaleContext';
import { apiClient } from '../../lib/api';
import { SeoHead } from '../../seo/SeoHead';

export function PreferencesPage() {
  const { activeWorkspace, hasPermission } = useAuth();
  const { t } = useLocale();
  const [preferences, setPreferences] = useState<OrganizationPreferencesData | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const canEdit = hasPermission('organization_preferences.manage');

  const loadPreferences = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiClient.getOrganizationPreferences();
      setPreferences(res.data.preferences);
    } catch (error) {
      setErrorMsg(error instanceof ApiClientError ? error.message : t('contact.form.errorDesc'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void loadPreferences();
  }, [loadPreferences, activeWorkspace?.organization.id]);

  return (
    <>
      <SeoHead
        title={t('seo.workspace.title')}
        description={t('seo.workspace.description')}
        basePath="/app/preferences"
        noindex
      />

      <div className="space-y-6">
        {loading && <LoadingState label={t('common.loading')} />}

        {!loading && errorMsg && (
          <ErrorState
            title={t('prefs.title')}
            description={errorMsg}
            retryLabel={t('common.retry')}
            onRetry={() => void loadPreferences()}
          />
        )}

        {!loading && !errorMsg && (
          <FinancialPreferencesFormCard
            initialData={preferences}
            defaultReceiptName={activeWorkspace?.organization.name ?? ''}
            canEdit={canEdit}
            onSaved={(saved) => setPreferences(saved)}
          />
        )}
      </div>
    </>
  );
}
