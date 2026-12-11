import { ApiClientError } from '@roomorah/api-client';
import type { BusinessProfileData } from '@roomorah/shared-types';
import { useCallback, useEffect, useState } from 'react';
import { ErrorState, LoadingState } from '../../components/ui';
import { BusinessProfileFormCard } from '../../components/workspace/BusinessProfileFormCard';
import { useAuth } from '../../contexts/AuthContext';
import { useLocale } from '../../contexts/LocaleContext';
import { apiClient } from '../../lib/api';
import { SeoHead } from '../../seo/SeoHead';

export function BusinessProfilePage() {
  const { activeWorkspace, hasPermission } = useAuth();
  const { t } = useLocale();
  const [profile, setProfile] = useState<BusinessProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const canEdit = hasPermission('business_profile.manage');

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiClient.getBusinessProfile();
      setProfile(res.data.businessProfile);
    } catch (error) {
      setErrorMsg(error instanceof ApiClientError ? error.message : t('contact.form.errorDesc'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile, activeWorkspace?.organization.id]);

  return (
    <>
      <SeoHead
        title={t('seo.workspace.title')}
        description={t('seo.workspace.description')}
        basePath="/app/business-profile"
        noindex
      />

      <div className="space-y-6">
        {loading && <LoadingState label={t('common.loading')} />}

        {!loading && errorMsg && (
          <ErrorState
            title={t('business.title')}
            description={errorMsg}
            retryLabel={t('common.retry')}
            onRetry={() => void loadProfile()}
          />
        )}

        {!loading && !errorMsg && (
          <BusinessProfileFormCard
            initialData={profile}
            canEdit={canEdit}
            onSaved={(saved) => setProfile(saved)}
          />
        )}
      </div>
    </>
  );
}
