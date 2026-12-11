import { ApiClientError } from '@roomorah/api-client';
import type { PropertyData, PropertySettingsData, PropertyStatus } from '@roomorah/shared-types';
import { ArrowLeft, MapPin, Pencil, Phone, Settings2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ErrorState,
  LoadingState,
  buttonClassName,
} from '../../components/ui';
import { useAuth } from '../../contexts/AuthContext';
import { useLocale } from '../../contexts/LocaleContext';
import { apiClient } from '../../lib/api';
import { SeoHead } from '../../seo/SeoHead';

const STATUS_VARIANTS: Record<PropertyStatus, 'success' | 'neutral' | 'warning'> = {
  active: 'success',
  inactive: 'neutral',
  under_maintenance: 'warning',
};

export function PropertyDetailsPage() {
  const { propertyId = '' } = useParams<{ propertyId: string }>();
  const { hasPermission } = useAuth();
  const { t, localizedPath } = useLocale();

  const [property, setProperty] = useState<PropertyData | null>(null);
  const [settings, setSettings] = useState<PropertySettingsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadDetails = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const propRes = await apiClient.getProperty(propertyId);
      setProperty(propRes.data.property);
      if (hasPermission('property_settings.view')) {
        const settingsRes = await apiClient.getPropertySettings(propertyId);
        setSettings(settingsRes.data.settings);
      }
    } catch (error) {
      setErrorMsg(error instanceof ApiClientError ? error.message : t('contact.form.errorDesc'));
    } finally {
      setLoading(false);
    }
  }, [propertyId, hasPermission, t]);

  useEffect(() => {
    void loadDetails();
  }, [loadDetails]);

  return (
    <>
      <SeoHead
        title={t('seo.workspace.title')}
        description={t('seo.workspace.description')}
        basePath={`/app/properties/${propertyId}`}
        noindex
      />

      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            to={localizedPath('/app/properties')}
            className={buttonClassName({ variant: 'ghost', size: 'sm' })}
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>{t('properties.title')}</span>
          </Link>

          {property && (
            <div className="flex flex-wrap gap-2">
              {hasPermission('properties.update') && (
                <Link
                  to={localizedPath(`/app/properties/${property.id}/edit`)}
                  className={buttonClassName({ variant: 'outline', size: 'sm' })}
                >
                  <Pencil className="h-4 w-4" aria-hidden="true" />
                  <span>{t('properties.edit')}</span>
                </Link>
              )}
              {hasPermission('property_settings.view') && (
                <Link
                  to={localizedPath(`/app/properties/${property.id}/settings`)}
                  className={buttonClassName({ variant: 'primary', size: 'sm' })}
                >
                  <Settings2 className="h-4 w-4" aria-hidden="true" />
                  <span>{t('properties.settings')}</span>
                </Link>
              )}
            </div>
          )}
        </div>

        {loading && <LoadingState label={t('common.loading')} />}

        {!loading && errorMsg && (
          <ErrorState
            title={t('properties.details')}
            description={errorMsg}
            retryLabel={t('common.retry')}
            onRetry={() => void loadDetails()}
          />
        )}

        {!loading && !errorMsg && property && (
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="brand">{property.propertyCode}</Badge>
                  <Badge variant={STATUS_VARIANTS[property.status]}>
                    {t(`properties.status.${property.status}` as Parameters<typeof t>[0])}
                  </Badge>
                </div>
                <CardTitle className="mt-2 text-2xl">{property.propertyName}</CardTitle>
                <CardDescription>
                  {t(`business.type.${property.propertyType}` as Parameters<typeof t>[0])} ·{' '}
                  {t(
                    `properties.accommodation.${property.accommodationType}` as Parameters<
                      typeof t
                    >[0],
                  )}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 text-sm text-ink-secondary">
                <div className="flex items-start gap-2.5">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" aria-hidden="true" />
                  <div>
                    <p className="font-medium text-ink-primary">{property.addressLine1}</p>
                    {property.addressLine2 && <p>{property.addressLine2}</p>}
                    <p>
                      {property.city}, {property.district}, {property.state} - {property.postalCode}
                    </p>
                    <p>{property.country}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2.5">
                  <Phone className="h-4 w-4 shrink-0 text-tealAccent-600" aria-hidden="true" />
                  <span>
                    {property.contactPerson} · {property.contactPhone}
                  </span>
                </div>
                {property.description && <p className="pt-2">{property.description}</p>}
              </CardContent>
            </Card>

            {settings && (
              <Card>
                <CardHeader>
                  <CardTitle>{t('propSettings.title')}</CardTitle>
                  <CardDescription>{t('propSettings.subtitle')}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3 text-sm text-ink-secondary">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <p className="text-xs font-medium text-ink-muted">
                        {t('propSettings.checkIn')}
                      </p>
                      <p className="font-semibold text-ink-primary">{settings.checkInPolicy}</p>
                    </div>
                    <div>
                      <p className="text-xs font-medium text-ink-muted">
                        {t('propSettings.checkOut')}
                      </p>
                      <p className="font-semibold text-ink-primary">{settings.checkOutPolicy}</p>
                    </div>
                    <div>
                      <p className="text-xs font-medium text-ink-muted">
                        {t('propSettings.foodAvailability')}
                      </p>
                      <p className="font-semibold text-ink-primary">
                        {t(
                          `propSettings.food.${settings.foodAvailable}` as Parameters<typeof t>[0],
                        )}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2 pt-2">
                    {settings.wifiAvailable && (
                      <Badge variant="success">{t('propSettings.wifi')}</Badge>
                    )}
                    {settings.laundryAvailable && (
                      <Badge variant="success">{t('propSettings.laundry')}</Badge>
                    )}
                    {settings.parkingAvailable && (
                      <Badge variant="success">{t('propSettings.parking')}</Badge>
                    )}
                  </div>
                  {settings.visitorPolicy && (
                    <div>
                      <p className="text-xs font-medium text-ink-muted">
                        {t('propSettings.visitorPolicy')}
                      </p>
                      <p>{settings.visitorPolicy}</p>
                    </div>
                  )}
                  {settings.houseRules && (
                    <div>
                      <p className="text-xs font-medium text-ink-muted">
                        {t('propSettings.houseRules')}
                      </p>
                      <p>{settings.houseRules}</p>
                    </div>
                  )}
                </CardContent>
              </Card>
            )}
          </div>
        )}
      </div>
    </>
  );
}
