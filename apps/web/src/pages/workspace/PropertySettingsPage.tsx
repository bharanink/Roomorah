import { ApiClientError } from '@roomorah/api-client';
import type { PropertyData, PropertySettingsData } from '@roomorah/shared-types';
import { ArrowLeft } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ErrorState, LoadingState, buttonClassName } from '../../components/ui';
import { PropertySettingsFormCard } from '../../components/workspace/PropertySettingsFormCard';
import { useAuth } from '../../contexts/AuthContext';
import { useLocale } from '../../contexts/LocaleContext';
import { apiClient } from '../../lib/api';
import { SeoHead } from '../../seo/SeoHead';

export function PropertySettingsPage() {
  const { propertyId = '' } = useParams<{ propertyId: string }>();
  const { hasPermission } = useAuth();
  const { t, localizedPath } = useLocale();

  const [property, setProperty] = useState<PropertyData | null>(null);
  const [settings, setSettings] = useState<PropertySettingsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const canEdit = hasPermission('property_settings.manage');

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [propRes, settingsRes] = await Promise.all([
        apiClient.getProperty(propertyId),
        apiClient.getPropertySettings(propertyId),
      ]);
      setProperty(propRes.data.property);
      setSettings(settingsRes.data.settings);
    } catch (error) {
      setErrorMsg(error instanceof ApiClientError ? error.message : t('contact.form.errorDesc'));
    } finally {
      setLoading(false);
    }
  }, [propertyId, t]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  return (
    <>
      <SeoHead
        title={t('seo.workspace.title')}
        description={t('seo.workspace.description')}
        basePath={`/app/properties/${propertyId}/settings`}
        noindex
      />

      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            to={localizedPath(`/app/properties/${propertyId}`)}
            className={buttonClassName({ variant: 'ghost', size: 'sm' })}
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>{property ? property.propertyName : t('properties.details')}</span>
          </Link>
        </div>

        {loading && <LoadingState label={t('common.loading')} />}

        {!loading && errorMsg && (
          <ErrorState
            title={t('propSettings.title')}
            description={errorMsg}
            retryLabel={t('common.retry')}
            onRetry={() => void loadData()}
          />
        )}

        {!loading && !errorMsg && (
          <PropertySettingsFormCard
            propertyId={propertyId}
            initialData={settings}
            canEdit={canEdit}
            onSaved={(saved) => setSettings(saved)}
          />
        )}
      </div>
    </>
  );
}
