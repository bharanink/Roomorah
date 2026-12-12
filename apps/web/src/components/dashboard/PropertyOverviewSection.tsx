import type {
  DashboardPropertyOverviewItem,
  DashboardPropertySortField,
  PropertyStatus,
  SortDirection,
} from '@roomorah/shared-types';
import { Building2, MapPin, Pencil, Phone, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useLocale } from '../../contexts/LocaleContext';
import {
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  Input,
  Select,
  buttonClassName,
} from '../ui';

const STATUS_VARIANTS: Record<PropertyStatus, 'success' | 'neutral' | 'warning'> = {
  active: 'success',
  inactive: 'neutral',
  under_maintenance: 'warning',
};

type SortPreset = 'created_desc' | 'created_asc' | 'name_asc' | 'name_desc';

export function PropertyOverviewSection({
  properties,
}: {
  properties: readonly DashboardPropertyOverviewItem[];
}) {
  const { hasPermission } = useAuth();
  const { t, localizedPath, formatDate } = useLocale();
  const navigate = useNavigate();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<PropertyStatus | ''>('');
  const [sortPreset, setSortPreset] = useState<SortPreset>('created_desc');

  const canCreate = hasPermission('properties.create');
  const canUpdate = hasPermission('properties.update');

  const visibleProperties = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = properties.filter((item) => {
      if (statusFilter && item.status !== statusFilter) return false;
      if (!q) return true;
      return (
        item.propertyName.toLowerCase().includes(q) ||
        item.propertyCode.toLowerCase().includes(q) ||
        item.city.toLowerCase().includes(q)
      );
    });

    const sortMap: Record<SortPreset, { by: DashboardPropertySortField; dir: SortDirection }> = {
      name_asc: { by: 'name', dir: 'asc' },
      name_desc: { by: 'name', dir: 'desc' },
      created_desc: { by: 'createdAt', dir: 'desc' },
      created_asc: { by: 'createdAt', dir: 'asc' },
    };
    const { by, dir } = sortMap[sortPreset];

    return [...filtered].sort((a, b) => {
      const cmp =
        by === 'name'
          ? a.propertyName.localeCompare(b.propertyName)
          : new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      return dir === 'asc' ? cmp : -cmp;
    });
  }, [properties, search, statusFilter, sortPreset]);

  return (
    <Card>
      <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle className="flex items-center gap-2">
            <Building2 className="h-5 w-5 text-brand-600 dark:text-brand-400" aria-hidden="true" />
            <span>{t('dashboard.properties.title')}</span>
          </CardTitle>
          <CardDescription>{t('dashboard.properties.subtitle')}</CardDescription>
        </div>
        <Link
          to={localizedPath('/app/properties')}
          className={buttonClassName({ variant: 'outline', size: 'sm' })}
        >
          {t('dashboard.properties.viewAll')}
        </Link>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="relative">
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
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as PropertyStatus | '')}
            options={[
              { value: '', label: t('properties.filterAll') },
              { value: 'active', label: t('properties.status.active') },
              { value: 'inactive', label: t('properties.status.inactive') },
              { value: 'under_maintenance', label: t('properties.status.under_maintenance') },
            ]}
          />

          <Select
            aria-label={t('dashboard.properties.sortNewest')}
            value={sortPreset}
            onChange={(e) => setSortPreset(e.target.value as SortPreset)}
            options={[
              { value: 'created_desc', label: t('dashboard.properties.sortNewest') },
              { value: 'created_asc', label: t('dashboard.properties.sortOldest') },
              { value: 'name_asc', label: t('dashboard.properties.sortNameAsc') },
              { value: 'name_desc', label: t('dashboard.properties.sortNameDesc') },
            ]}
          />
        </div>

        {visibleProperties.length === 0 ? (
          <EmptyState
            title={t('properties.emptyTitle')}
            description={t('properties.emptyDesc')}
            actionLabel={canCreate ? t('properties.add') : undefined}
            onAction={canCreate ? () => navigate(localizedPath('/app/properties/new')) : undefined}
          />
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {visibleProperties.map((property) => (
              <div
                key={property.id}
                className="rounded-xl border border-line-subtle bg-surface-subtle/30 p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="brand">{property.propertyCode}</Badge>
                      <Badge variant={STATUS_VARIANTS[property.status]}>
                        {t(`properties.status.${property.status}` as Parameters<typeof t>[0])}
                      </Badge>
                      <Badge variant="neutral">
                        {t(
                          `properties.accommodation.${property.accommodationType}` as Parameters<
                            typeof t
                          >[0],
                        )}
                      </Badge>
                    </div>
                    <h3 className="mt-2 text-base font-bold text-ink-primary">
                      {property.propertyName}
                    </h3>
                  </div>
                </div>

                <div className="space-y-1 text-xs text-ink-secondary">
                  <p className="flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 shrink-0 text-ink-muted" aria-hidden="true" />
                    <span>
                      {property.addressLine1}, {property.city}, {property.state} -{' '}
                      {property.postalCode}
                    </span>
                  </p>
                  <p className="flex items-center gap-1.5">
                    <Phone className="h-3.5 w-3.5 shrink-0 text-ink-muted" aria-hidden="true" />
                    <span>
                      {property.contactPerson} · {property.contactPhone}
                    </span>
                  </p>
                  <p className="text-ink-muted">
                    {t('dashboard.properties.createdOn', { date: formatDate(property.createdAt) })}
                  </p>
                </div>

                {property.settings && (
                  <div className="flex flex-wrap gap-1.5 text-[11px]">
                    <Badge variant="neutral">
                      {t(
                        `propSettings.food.${property.settings.foodAvailable}` as Parameters<
                          typeof t
                        >[0],
                      )}
                    </Badge>
                    {property.settings.wifiAvailable && (
                      <Badge variant="success">{t('propSettings.wifi')}</Badge>
                    )}
                    {property.settings.laundryAvailable && (
                      <Badge variant="success">{t('propSettings.laundry')}</Badge>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap gap-2 border-t border-line-subtle pt-3">
                  <Link
                    to={localizedPath(`/app/properties/${property.id}`)}
                    className={buttonClassName({ variant: 'outline', size: 'sm' })}
                  >
                    {t('properties.details')}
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
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
