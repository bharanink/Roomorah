import { ApiClientError } from '@roomorah/api-client';
import type {
  PropertyData,
  RoomPricingHistoryItem,
  RoomType,
  RoomTypePricingDefaultData,
} from '@roomorah/shared-types';
import { ArrowLeft, IndianRupee, Save } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  ErrorState,
  Input,
  Pagination,
  Select,
  Skeleton,
  Table,
  useToast,
} from '../../components/ui';
import { useAuth } from '../../contexts/AuthContext';
import { useLocale } from '../../contexts/LocaleContext';
import { apiClient } from '../../lib/api';
import { SeoHead } from '../../seo/SeoHead';

export function PricingManagementPage() {
  const { activeWorkspace, hasPermission } = useAuth();
  const { t, localizedPath, formatCurrency, formatDate } = useLocale();
  const { pushToast } = useToast();

  const [properties, setProperties] = useState<readonly PropertyData[]>([]);
  const [defaults, setDefaults] = useState<readonly RoomTypePricingDefaultData[]>([]);
  const [history, setHistory] = useState<readonly RoomPricingHistoryItem[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);

  const [propertyId, setPropertyId] = useState('');
  const [roomType, setRoomType] = useState<RoomType>('double');
  const [defaultRent, setDefaultRent] = useState('8500.00');
  const [defaultDeposit, setDefaultDeposit] = useState('10000.00');
  const [applyToRooms, setApplyToRooms] = useState(false);
  const [reason, setReason] = useState('');

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const canManagePricing = hasPermission('pricing.manage');

  const loadPricingData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [propsRes, defsRes, histRes] = await Promise.all([
        apiClient.listProperties(),
        apiClient.listRoomTypePricingDefaults(propertyId ? { propertyId } : undefined),
        apiClient.listPricingHistory({
          propertyId: propertyId || undefined,
          page,
          limit: 15,
        }),
      ]);
      setProperties(propsRes.data.properties);
      setDefaults(defsRes.data.defaults);
      setHistory(histRes.data.items);
      setTotal(histRes.data.total);
      setTotalPages(histRes.data.totalPages);
    } catch (error) {
      setErrorMsg(error instanceof ApiClientError ? error.message : t('common.offlineDescription'));
    } finally {
      setLoading(false);
    }
  }, [propertyId, page, t]);

  useEffect(() => {
    void loadPricingData();
  }, [loadPricingData, activeWorkspace?.organization.id]);

  const handleSaveDefault = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiClient.upsertRoomTypePricingDefault({
        propertyId: propertyId || null,
        roomType,
        defaultMonthlyRent: defaultRent,
        defaultSecurityDeposit: defaultDeposit || null,
        applyToExistingRooms: applyToRooms,
        reason: reason || null,
      });
      pushToast({ type: 'success', title: t('pricing.savedToast') });
      setReason('');
      setApplyToRooms(false);
      await loadPricingData();
    } catch (error) {
      pushToast({
        type: 'error',
        title: error instanceof ApiClientError ? error.message : t('common.offlineDescription'),
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <SeoHead
        title={`${t('roomPricing.title')} — Roomorah`}
        description={t('roomPricing.subtitle')}
        basePath="/app/rooms/pricing"
        noindex
      />

      <div className="space-y-6">
        <div>
          <Link
            to={localizedPath('/app/rooms')}
            className="inline-flex items-center gap-1 text-xs font-medium text-brand-600 hover:underline dark:text-brand-400"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t('rooms.title')}</span>
          </Link>
          <h1 className="mt-1 text-2xl font-bold text-ink-primary">{t('roomPricing.title')}</h1>
          <p className="mt-1 text-sm text-ink-secondary">{t('roomPricing.subtitle')}</p>
        </div>

        {loading && <Skeleton className="h-72 w-full" />}

        {!loading && errorMsg && (
          <ErrorState
            title={t('roomPricing.title')}
            description={errorMsg}
            retryLabel={t('common.retry')}
            onRetry={() => void loadPricingData()}
          />
        )}

        {!loading && !errorMsg && (
          <>
            {canManagePricing && (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <IndianRupee className="h-4 w-4 text-brand-600" aria-hidden="true" />
                    <span>{t('pricing.defaultsTitle')}</span>
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <form onSubmit={(e) => void handleSaveDefault(e)} className="space-y-4">
                    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                      <Select
                        label={t('rooms.form.property')}
                        value={propertyId}
                        onChange={(e) => {
                          setPropertyId(e.target.value);
                          setPage(1);
                        }}
                        options={[
                          { value: '', label: t('pricing.scopeAll') },
                          ...properties.map((p) => ({ value: p.id, label: p.propertyName })),
                        ]}
                      />
                      <Select
                        label={t('rooms.form.roomType')}
                        value={roomType}
                        onChange={(e) => setRoomType(e.target.value as RoomType)}
                        options={[
                          { value: 'single', label: t('rooms.types.single') },
                          { value: 'double', label: t('rooms.types.double') },
                          { value: 'triple', label: t('rooms.types.triple') },
                          { value: 'dormitory', label: t('rooms.types.dormitory') },
                          { value: 'custom', label: t('rooms.types.custom') },
                        ]}
                      />
                      <Input
                        label={t('pricing.defaultRent')}
                        value={defaultRent}
                        onChange={(e) => setDefaultRent(e.target.value)}
                        required
                      />
                      <Input
                        label={t('pricing.defaultDeposit')}
                        value={defaultDeposit}
                        onChange={(e) => setDefaultDeposit(e.target.value)}
                      />
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <Input
                        label={t('rooms.form.pricingReason')}
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                      />
                      <label className="flex items-center gap-2 pt-6 text-sm text-ink-primary">
                        <input
                          type="checkbox"
                          checked={applyToRooms}
                          onChange={(e) => setApplyToRooms(e.target.checked)}
                          className="h-4 w-4 rounded border-line-subtle text-brand-600"
                        />
                        <span>{t('pricing.applyToRooms')}</span>
                      </label>
                    </div>

                    <div className="flex justify-end">
                      <Button type="submit" loading={saving}>
                        <Save className="h-4 w-4" aria-hidden="true" />
                        <span>{t('pricing.saveDefault')}</span>
                      </Button>
                    </div>
                  </form>
                </CardContent>
              </Card>
            )}

            <Card>
              <CardHeader>
                <CardTitle className="text-base">{t('pricing.defaultsTitle')}</CardTitle>
              </CardHeader>
              <CardContent>
                {defaults.length === 0 ? (
                  <p className="text-sm text-ink-secondary">{t('pricing.historyEmpty')}</p>
                ) : (
                  <Table
                    caption={t('pricing.defaultsTitle')}
                    rows={defaults}
                    rowKey={(row) => row.id}
                    columns={[
                      {
                        key: 'scope',
                        header: t('rooms.form.property'),
                        render: (row) =>
                          row.propertyId
                            ? (properties.find((p) => p.id === row.propertyId)?.propertyName ??
                              t('pricing.scopeProperty'))
                            : t('pricing.scopeAll'),
                      },
                      {
                        key: 'type',
                        header: t('rooms.form.roomType'),
                        render: (row) => (
                          <Badge variant="brand">
                            {t(`rooms.types.${row.roomType}` as Parameters<typeof t>[0])}
                          </Badge>
                        ),
                      },
                      {
                        key: 'rent',
                        header: t('pricing.defaultRent'),
                        render: (row) => formatCurrency(Number(row.defaultMonthlyRent)),
                      },
                      {
                        key: 'deposit',
                        header: t('pricing.defaultDeposit'),
                        render: (row) =>
                          row.defaultSecurityDeposit
                            ? formatCurrency(Number(row.defaultSecurityDeposit))
                            : '—',
                      },
                    ]}
                  />
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">{t('pricing.historyTitle')}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {history.length === 0 ? (
                  <p className="text-sm text-ink-secondary">{t('pricing.historyEmpty')}</p>
                ) : (
                  <>
                    <Table
                      caption={t('pricing.historyTitle')}
                      rows={history}
                      rowKey={(row) => row.id}
                      columns={[
                        {
                          key: 'scope',
                          header: t('rooms.form.roomType'),
                          render: (row) =>
                            t(`pricing.scope.${row.pricingScope}` as Parameters<typeof t>[0]),
                        },
                        {
                          key: 'prev',
                          header: t('pricing.previousRent'),
                          render: (row) =>
                            row.previousMonthlyRent
                              ? formatCurrency(Number(row.previousMonthlyRent))
                              : '—',
                        },
                        {
                          key: 'next',
                          header: t('pricing.newRent'),
                          render: (row) => formatCurrency(Number(row.newMonthlyRent)),
                        },
                        {
                          key: 'by',
                          header: t('pricing.changedBy'),
                          render: (row) => row.changedByName ?? '—',
                        },
                        {
                          key: 'reason',
                          header: t('beds.statusReason'),
                          render: (row) => row.reason ?? '—',
                        },
                        {
                          key: 'date',
                          header: t('pricing.effectiveFrom'),
                          render: (row) => formatDate(new Date(row.effectiveFrom)),
                        },
                      ]}
                    />
                    <Pagination
                      currentPage={page}
                      totalPages={totalPages}
                      onPageChange={setPage}
                      previousLabel={t('common.previous')}
                      nextLabel={t('common.next')}
                      summaryText={`${page} / ${totalPages} (${total})`}
                    />
                  </>
                )}
              </CardContent>
            </Card>
          </>
        )}
      </div>
    </>
  );
}
