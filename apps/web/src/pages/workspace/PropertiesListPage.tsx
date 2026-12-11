import { ApiClientError } from '@roomorah/api-client';
import type { PropertyData, PropertyStatus } from '@roomorah/shared-types';
import { Building2, MapPin, Pencil, Plus, Search, Settings2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  ErrorState,
  Input,
  Modal,
  Select,
  Skeleton,
  buttonClassName,
  useToast,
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

export function PropertiesListPage() {
  const { activeWorkspace, hasPermission } = useAuth();
  const { t, localizedPath } = useLocale();
  const { pushToast } = useToast();
  const navigate = useNavigate();

  const [properties, setProperties] = useState<readonly PropertyData[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<PropertyStatus | ''>('');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pendingStatusChange, setPendingStatusChange] = useState<{
    property: PropertyData;
    nextStatus: PropertyStatus;
  } | null>(null);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  const canCreate = hasPermission('properties.create');
  const canUpdate = hasPermission('properties.update');
  const canDeactivate = hasPermission('properties.deactivate');
  const canViewSettings = hasPermission('property_settings.view');

  const loadProperties = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiClient.listProperties({ search, status: statusFilter });
      setProperties(res.data.properties);
    } catch (error) {
      setErrorMsg(error instanceof ApiClientError ? error.message : t('contact.form.errorDesc'));
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, t]);

  useEffect(() => {
    void loadProperties();
  }, [loadProperties, activeWorkspace?.organization.id]);

  const confirmStatusChange = async () => {
    if (!pendingStatusChange) return;
    setUpdatingStatus(true);
    try {
      const res = await apiClient.updatePropertyStatus(
        pendingStatusChange.property.id,
        pendingStatusChange.nextStatus,
      );
      setProperties((prev) =>
        prev.map((item) => (item.id === res.data.property.id ? res.data.property : item)),
      );
      setPendingStatusChange(null);
      pushToast({ type: 'success', title: t('properties.statusUpdatedToast') });
    } catch (error) {
      pushToast({
        type: 'error',
        title: error instanceof ApiClientError ? error.message : t('properties.title'),
      });
    } finally {
      setUpdatingStatus(false);
    }
  };

  const statusOptions = [
    { value: '', label: t('properties.filterAll') },
    { value: 'active', label: t('properties.status.active') },
    { value: 'inactive', label: t('properties.status.inactive') },
    { value: 'under_maintenance', label: t('properties.status.under_maintenance') },
  ];

  return (
    <>
      <SeoHead
        title={t('seo.workspace.title')}
        description={t('seo.workspace.description')}
        basePath="/app/properties"
        noindex
      />

      <div className="space-y-6">
        <div className="flex flex-col gap-4 rounded-2xl border border-line-subtle bg-surface-card p-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold text-ink-primary">{t('properties.title')}</h1>
            <p className="mt-1 text-sm text-ink-secondary">{t('properties.subtitle')}</p>
          </div>
          {canCreate && (
            <Link
              to={localizedPath('/app/properties/new')}
              className={buttonClassName({ variant: 'primary', size: 'md' })}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>{t('properties.add')}</span>
            </Link>
          )}
        </div>

        <Card>
          <CardContent className="p-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2 relative">
                <Search
                  className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-ink-muted"
                  aria-hidden="true"
                />
                <Input
                  aria-label={t('properties.searchPlaceholder')}
                  placeholder={t('properties.searchPlaceholder')}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="pl-10"
                />
              </div>
              <Select
                aria-label={t('properties.filterAll')}
                options={statusOptions}
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as PropertyStatus | '')}
              />
            </div>
          </CardContent>
        </Card>

        {loading && (
          <div className="grid gap-4 md:grid-cols-2">
            <Skeleton className="h-48 w-full" />
            <Skeleton className="h-48 w-full" />
          </div>
        )}

        {!loading && errorMsg && (
          <ErrorState
            title={t('properties.title')}
            description={errorMsg}
            retryLabel={t('common.retry')}
            onRetry={() => void loadProperties()}
          />
        )}

        {!loading && !errorMsg && properties.length === 0 && (
          <EmptyState
            title={t('properties.emptyTitle')}
            description={t('properties.emptyDesc')}
            actionLabel={canCreate ? t('properties.add') : undefined}
            onAction={canCreate ? () => navigate(localizedPath('/app/properties/new')) : undefined}
          />
        )}

        {!loading && !errorMsg && properties.length > 0 && (
          <div className="grid gap-4 md:grid-cols-2">
            {properties.map((property) => (
              <Card key={property.id} className="transition-shadow hover:shadow-md">
                <CardHeader>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="brand">{property.propertyCode}</Badge>
                        <Badge variant={STATUS_VARIANTS[property.status]}>
                          {t(`properties.status.${property.status}` as Parameters<typeof t>[0])}
                        </Badge>
                      </div>
                      <CardTitle className="mt-2.5 text-lg">{property.propertyName}</CardTitle>
                      <CardDescription className="mt-1 flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>
                          {property.city}, {property.state} - {property.postalCode}
                        </span>
                      </CardDescription>
                    </div>
                    <Building2
                      className="h-5 w-5 shrink-0 text-brand-600 dark:text-brand-400"
                      aria-hidden="true"
                    />
                  </div>
                </CardHeader>

                <CardContent className="space-y-4">
                  <div className="flex flex-wrap gap-2 text-xs text-ink-secondary">
                    <Badge variant="neutral">
                      {t(`business.type.${property.propertyType}` as Parameters<typeof t>[0])}
                    </Badge>
                    <Badge variant="neutral">
                      {t(
                        `properties.accommodation.${property.accommodationType}` as Parameters<
                          typeof t
                        >[0],
                      )}
                    </Badge>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 border-t border-line-subtle pt-3">
                    <Link
                      to={localizedPath(`/app/properties/${property.id}`)}
                      className={buttonClassName({ variant: 'outline', size: 'sm' })}
                    >
                      <span>{t('properties.details')}</span>
                    </Link>

                    {canUpdate && (
                      <Link
                        to={localizedPath(`/app/properties/${property.id}/edit`)}
                        className={buttonClassName({ variant: 'ghost', size: 'sm' })}
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t('properties.edit')}</span>
                      </Link>
                    )}

                    {canViewSettings && (
                      <Link
                        to={localizedPath(`/app/properties/${property.id}/settings`)}
                        className={buttonClassName({ variant: 'ghost', size: 'sm' })}
                      >
                        <Settings2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t('properties.settings')}</span>
                      </Link>
                    )}

                    {canDeactivate && property.status !== 'active' && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setPendingStatusChange({ property, nextStatus: 'active' })}
                      >
                        {t('properties.activate')}
                      </Button>
                    )}

                    {canDeactivate && property.status === 'active' && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setPendingStatusChange({ property, nextStatus: 'inactive' })}
                      >
                        {t('properties.deactivate')}
                      </Button>
                    )}

                    {canDeactivate && property.status !== 'under_maintenance' && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          setPendingStatusChange({ property, nextStatus: 'under_maintenance' })
                        }
                      >
                        {t('properties.markMaintenance')}
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>

      <Modal
        open={Boolean(pendingStatusChange)}
        onClose={() => setPendingStatusChange(null)}
        title={t('properties.statusConfirmTitle')}
        description={t('properties.statusConfirmDesc')}
        closeLabel={t('common.close')}
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setPendingStatusChange(null)}
            >
              {t('common.close')}
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              loading={updatingStatus}
              onClick={confirmStatusChange}
            >
              {pendingStatusChange
                ? t(
                    `properties.status.${pendingStatusChange.nextStatus}` as Parameters<
                      typeof t
                    >[0],
                  )
                : ''}
            </Button>
          </>
        }
      >
        <p className="text-sm text-ink-secondary">
          {pendingStatusChange?.property.propertyName} ({pendingStatusChange?.property.propertyCode}
          )
        </p>
      </Modal>
    </>
  );
}
