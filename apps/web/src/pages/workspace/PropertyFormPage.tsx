import { ApiClientError } from '@roomorah/api-client';
import type { PropertyData } from '@roomorah/shared-types';
import { ArrowLeft } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ErrorState, LoadingState, buttonClassName } from '../../components/ui';
import { PropertyFormCard } from '../../components/workspace/PropertyFormCard';
import { useAuth } from '../../contexts/AuthContext';
import { useLocale } from '../../contexts/LocaleContext';
import { apiClient } from '../../lib/api';
import { SeoHead } from '../../seo/SeoHead';

export function PropertyFormPage() {
  const { propertyId } = useParams<{ propertyId?: string }>();
  const isEditing = Boolean(propertyId);
  const { hasPermission } = useAuth();
  const { t, localizedPath } = useLocale();
  const navigate = useNavigate();

  const [property, setProperty] = useState<PropertyData | null>(null);
  const [loading, setLoading] = useState(isEditing);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const canEdit = isEditing
    ? hasPermission('properties.update')
    : hasPermission('properties.create');

  const loadProperty = useCallback(async () => {
    if (!propertyId) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiClient.getProperty(propertyId);
      setProperty(res.data.property);
    } catch (error) {
      setErrorMsg(error instanceof ApiClientError ? error.message : t('contact.form.errorDesc'));
    } finally {
      setLoading(false);
    }
  }, [propertyId, t]);

  useEffect(() => {
    if (isEditing) {
      void loadProperty();
    }
  }, [isEditing, loadProperty]);

  return (
    <>
      <SeoHead
        title={t('seo.workspace.title')}
        description={t('seo.workspace.description')}
        basePath={
          isEditing && propertyId ? `/app/properties/${propertyId}/edit` : '/app/properties/new'
        }
        noindex
      />

      <div className="space-y-6">
        <div>
          <Link
            to={localizedPath('/app/properties')}
            className={buttonClassName({ variant: 'ghost', size: 'sm' })}
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>{t('properties.title')}</span>
          </Link>
        </div>

        {loading && <LoadingState label={t('common.loading')} />}

        {!loading && errorMsg && (
          <ErrorState
            title={t('properties.title')}
            description={errorMsg}
            retryLabel={t('common.retry')}
            onRetry={() => void loadProperty()}
          />
        )}

        {!loading && !errorMsg && (
          <PropertyFormCard
            initialData={property}
            canEdit={canEdit}
            onSaved={(saved) => navigate(localizedPath(`/app/properties/${saved.id}`))}
          />
        )}
      </div>
    </>
  );
}
