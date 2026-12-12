import { ApiClientError } from '@roomorah/api-client';
import type {
  PropertyData,
  TenantData,
  TenantStatus,
  TenantSummaryData,
} from '@roomorah/shared-types';
import {
  Download,
  Eye,
  LayoutGrid,
  List,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  UserCheck,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  ErrorState,
  Input,
  Modal,
  Pagination,
  Select,
  Skeleton,
  Table,
  type TableColumn,
  Textarea,
  buttonClassName,
  useToast,
} from '../../components/ui';
import { useAuth } from '../../contexts/AuthContext';
import { useLocale } from '../../contexts/LocaleContext';
import { useWorkspaceFilter } from '../../contexts/WorkspaceFilterContext';
import { apiClient } from '../../lib/api';
import { SeoHead } from '../../seo/SeoHead';

const TENANT_STATUS_VARIANT: Record<TenantStatus, 'warning' | 'success' | 'neutral' | 'error'> = {
  pending: 'warning',
  active: 'success',
  inactive: 'neutral',
  blacklisted: 'error',
  archived: 'neutral',
};

export function TenantsDirectoryPage() {
  const { activeWorkspace, hasPermission } = useAuth();
  const { t, localizedPath, formatDate } = useLocale();
  const { selectedPropertyId, setSelectedPropertyId } = useWorkspaceFilter();
  const { pushToast } = useToast();
  const navigate = useNavigate();

  const [properties, setProperties] = useState<readonly PropertyData[]>([]);
  const [summary, setSummary] = useState<TenantSummaryData | null>(null);
  const [tenants, setTenants] = useState<readonly TenantData[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  const [propertyId, setPropertyId] = useState(selectedPropertyId);
  const [statusFilter, setStatusFilter] = useState<TenantStatus | ''>('');
  const [registeredFrom, setRegisteredFrom] = useState('');
  const [registeredTo, setRegisteredTo] = useState('');
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'registeredAt' | 'fullName' | 'tenantCode'>('registeredAt');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const [viewMode, setViewMode] = useState<'card' | 'table'>('card');

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [statusTarget, setStatusTarget] = useState<TenantData | null>(null);
  const [nextStatus, setNextStatus] = useState<TenantStatus>('active');
  const [statusReason, setStatusReason] = useState('');
  const [savingStatus, setSavingStatus] = useState(false);

  const canCreate = hasPermission('tenants.create');
  const canUpdate = hasPermission('tenants.update');
  const canChangeStatus = hasPermission('tenants.status.update');
  const canExport = hasPermission('tenants.export');

  useEffect(() => {
    setPropertyId(selectedPropertyId);
    setPage(1);
  }, [selectedPropertyId]);

  const loadTenants = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [propsRes, listRes] = await Promise.all([
        apiClient.listProperties(),
        apiClient.listTenants({
          propertyId: propertyId || undefined,
          status: statusFilter || undefined,
          registeredFrom: registeredFrom || undefined,
          registeredTo: registeredTo || undefined,
          search: search.trim() || undefined,
          sortBy,
          sortOrder,
          page,
          limit: 12,
        }),
      ]);
      setProperties(propsRes.data.properties);
      setTenants(listRes.data.items);
      setSummary(listRes.data.summary);
      setTotal(listRes.data.total);
      setTotalPages(listRes.data.totalPages);
    } catch (error) {
      setErrorMsg(error instanceof ApiClientError ? error.message : t('common.offlineDescription'));
    } finally {
      setLoading(false);
    }
  }, [propertyId, statusFilter, registeredFrom, registeredTo, search, sortBy, sortOrder, page, t]);

  useEffect(() => {
    void loadTenants();
  }, [loadTenants, activeWorkspace?.organization.id]);

  const handleExport = async (format: 'csv' | 'pdf') => {
    const url = apiClient.getTenantExportUrl({
      format,
      propertyId: propertyId || undefined,
      status: statusFilter || undefined,
      registeredFrom: registeredFrom || undefined,
      registeredTo: registeredTo || undefined,
      search: search.trim() || undefined,
    });
    try {
      const res = await fetch(url, { credentials: 'include' });
      if (!res.ok) {
        throw new Error(t('common.offlineDescription'));
      }
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = blobUrl;
      anchor.download = `roomorah-tenants.${format}`;
      anchor.click();
      URL.revokeObjectURL(blobUrl);
    } catch {
      pushToast({ type: 'error', title: t('common.offlineDescription') });
    }
  };

  const handleSaveStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!statusTarget) return;
    setSavingStatus(true);
    try {
      await apiClient.updateTenantStatus(statusTarget.id, {
        status: nextStatus,
        reason: statusReason || null,
      });
      pushToast({ type: 'success', title: t('tenants.statusUpdatedToast') });
      setStatusTarget(null);
      setStatusReason('');
      await loadTenants();
    } catch (error) {
      pushToast({
        type: 'error',
        title: error instanceof ApiClientError ? error.message : t('common.offlineDescription'),
      });
    } finally {
      setSavingStatus(false);
    }
  };

  const columns: readonly TableColumn<TenantData>[] = [
    {
      key: 'tenantCode',
      header: t('tenants.sort.tenantCode'),
      render: (item) => (
        <Link
          to={localizedPath(`/app/tenants/${item.id}`)}
          className="font-mono text-xs font-semibold text-brand-600 hover:underline dark:text-brand-400"
        >
          {item.tenantCode}
        </Link>
      ),
    },
    {
      key: 'fullName',
      header: t('tenants.form.fullName'),
      render: (item) => (
        <div>
          <p className="font-semibold text-ink-primary">{item.fullName}</p>
          <p className="text-xs text-ink-muted">{item.occupation ?? '—'}</p>
        </div>
      ),
    },
    {
      key: 'contact',
      header: t('tenants.form.phoneNumber'),
      render: (item) => (
        <div className="text-xs">
          <p className="font-medium text-ink-primary">{item.phoneNumber}</p>
          <p className="text-ink-muted">{item.email ?? '—'}</p>
        </div>
      ),
    },
    {
      key: 'property',
      header: t('tenants.form.property'),
      render: (item) => (
        <span className="text-xs text-ink-secondary">{item.propertyName ?? '—'}</span>
      ),
    },
    {
      key: 'status',
      header: t('tenants.filters.allStatuses'),
      render: (item) => (
        <Badge variant={TENANT_STATUS_VARIANT[item.status]}>
          {t(`tenants.status.${item.status}` as Parameters<typeof t>[0])}
        </Badge>
      ),
    },
    {
      key: 'registeredAt',
      header: t('tenants.sort.registeredAt'),
      render: (item) => (
        <span className="text-xs text-ink-secondary">
          {formatDate(new Date(item.registeredAt))}
        </span>
      ),
    },
    {
      key: 'actions',
      header: t('tenants.actions.viewProfile'),
      align: 'right',
      render: (item) => (
        <div className="inline-flex items-center gap-1">
          <Link
            to={localizedPath(`/app/tenants/${item.id}`)}
            className={buttonClassName({ variant: 'ghost', size: 'sm' })}
            aria-label={t('tenants.actions.viewProfile')}
          >
            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
          {canUpdate && (
            <Link
              to={localizedPath(`/app/tenants/${item.id}/edit`)}
              className={buttonClassName({ variant: 'ghost', size: 'sm' })}
              aria-label={t('tenants.actions.edit')}
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          )}
          {canChangeStatus && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label={t('tenants.actions.changeStatus')}
              onClick={() => {
                setStatusTarget(item);
                setNextStatus(item.status);
                setStatusReason(item.statusReason ?? '');
              }}
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <>
      <SeoHead
        title={`${t('tenants.title')} — Roomorah`}
        description={t('tenants.subtitle')}
        basePath="/app/tenants"
        noindex
      />

      <div className="space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-ink-primary">
              {t('tenants.title')}
            </h1>
            <p className="mt-1 text-sm text-ink-secondary">{t('tenants.subtitle')}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {canExport && (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void handleExport('csv')}
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  <span>{t('tenants.actions.exportCsv')}</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void handleExport('pdf')}
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  <span>{t('tenants.actions.exportPdf')}</span>
                </Button>
              </>
            )}
            {canCreate && (
              <Link
                to={localizedPath('/app/tenants/new')}
                className={buttonClassName({ variant: 'primary', size: 'sm' })}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>{t('tenants.actions.register')}</span>
              </Link>
            )}
          </div>
        </div>

        {/* Live Tenant Dashboard Summary */}
        {summary && (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
            <Card>
              <CardContent className="p-4">
                <p className="text-xs font-medium text-ink-muted">{t('tenants.summary.total')}</p>
                <p className="mt-1 text-2xl font-bold text-ink-primary">{summary.totalTenants}</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                  {t('tenants.summary.active')}
                </p>
                <p className="mt-1 text-2xl font-bold text-ink-primary">{summary.activeTenants}</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-xs font-medium text-amber-600 dark:text-amber-400">
                  {t('tenants.summary.pending')}
                </p>
                <p className="mt-1 text-2xl font-bold text-ink-primary">{summary.pendingTenants}</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                  {t('tenants.summary.blacklisted')}
                </p>
                <p className="mt-1 text-2xl font-bold text-ink-primary">
                  {summary.blacklistedTenants}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-xs font-medium text-brand-600 dark:text-brand-400">
                  {t('tenants.summary.verifiedDocs')}
                </p>
                <p className="mt-1 text-2xl font-bold text-ink-primary">
                  {summary.verifiedDocumentsCount}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-xs font-medium text-ink-muted">
                  {t('tenants.summary.pendingDocs')}
                </p>
                <p className="mt-1 text-2xl font-bold text-ink-primary">
                  {summary.pendingDocumentsCount}
                </p>
              </CardContent>
            </Card>
          </div>
        )}

        {/* Filter & Search Bar */}
        <Card>
          <CardContent className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6">
            <div className="relative sm:col-span-2">
              <Search
                className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-ink-muted"
                aria-hidden="true"
              />
              <Input
                placeholder={t('tenants.filters.searchPlaceholder')}
                aria-label={t('tenants.filters.searchPlaceholder')}
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                className="pl-9"
              />
            </div>

            <Select
              aria-label={t('tenants.form.property')}
              value={propertyId}
              onChange={(e) => {
                setPropertyId(e.target.value);
                setSelectedPropertyId(e.target.value);
                setPage(1);
              }}
              options={[
                { value: '', label: t('dashboard.topNav.allProperties') },
                ...properties.map((p) => ({ value: p.id, label: p.propertyName })),
              ]}
            />

            <Select
              aria-label={t('tenants.filters.allStatuses')}
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as TenantStatus | '');
                setPage(1);
              }}
              options={[
                { value: '', label: t('tenants.filters.allStatuses') },
                { value: 'pending', label: t('tenants.status.pending') },
                { value: 'active', label: t('tenants.status.active') },
                { value: 'inactive', label: t('tenants.status.inactive') },
                { value: 'blacklisted', label: t('tenants.status.blacklisted') },
                { value: 'archived', label: t('tenants.status.archived') },
              ]}
            />

            <Input
              type="date"
              aria-label={t('tenants.filters.registeredFrom')}
              value={registeredFrom}
              onChange={(e) => {
                setRegisteredFrom(e.target.value);
                setPage(1);
              }}
            />

            <Input
              type="date"
              aria-label={t('tenants.filters.registeredTo')}
              value={registeredTo}
              onChange={(e) => {
                setRegisteredTo(e.target.value);
                setPage(1);
              }}
            />

            <Select
              aria-label={t('tenants.sort.registeredAt')}
              value={`${sortBy}:${sortOrder}`}
              onChange={(e) => {
                const [field, order] = e.target.value.split(':') as [
                  'registeredAt' | 'fullName' | 'tenantCode',
                  'asc' | 'desc',
                ];
                setSortBy(field);
                setSortOrder(order);
                setPage(1);
              }}
              options={[
                { value: 'registeredAt:desc', label: `${t('tenants.sort.registeredAt')} (Newest)` },
                { value: 'registeredAt:asc', label: `${t('tenants.sort.registeredAt')} (Oldest)` },
                { value: 'fullName:asc', label: `${t('tenants.sort.fullName')} (A–Z)` },
                { value: 'fullName:desc', label: `${t('tenants.sort.fullName')} (Z–A)` },
                { value: 'tenantCode:asc', label: t('tenants.sort.tenantCode') },
              ]}
            />

            <div className="flex items-center justify-end gap-1.5 sm:col-span-2 lg:col-span-3 xl:col-span-5">
              <Button
                type="button"
                variant={viewMode === 'card' ? 'primary' : 'outline'}
                size="sm"
                onClick={() => setViewMode('card')}
                aria-label={t('tenants.actions.cardView')}
              >
                <LayoutGrid className="h-4 w-4" aria-hidden="true" />
              </Button>
              <Button
                type="button"
                variant={viewMode === 'table' ? 'primary' : 'outline'}
                size="sm"
                onClick={() => setViewMode('table')}
                aria-label={t('tenants.actions.tableView')}
              >
                <List className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          </CardContent>
        </Card>

        {loading && (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, idx) => (
              <Skeleton key={idx} className="h-44 w-full" />
            ))}
          </div>
        )}

        {!loading && errorMsg && (
          <ErrorState
            title={t('tenants.title')}
            description={errorMsg}
            retryLabel={t('common.retry')}
            onRetry={() => void loadTenants()}
          />
        )}

        {!loading && !errorMsg && tenants.length === 0 && (
          <EmptyState
            title={t('tenants.emptyTitle')}
            description={t('tenants.emptyDesc')}
            icon={<UserCheck className="h-8 w-8 text-brand-600" aria-hidden="true" />}
            actionLabel={canCreate ? t('tenants.actions.register') : undefined}
            onAction={canCreate ? () => navigate(localizedPath('/app/tenants/new')) : undefined}
          />
        )}

        {!loading && !errorMsg && tenants.length > 0 && (
          <>
            {viewMode === 'table' ? (
              <Table<TenantData>
                caption={t('tenants.title')}
                rows={tenants}
                rowKey={(row) => row.id}
                columns={columns}
              />
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {tenants.map((item) => (
                  <Card key={item.id} className="flex flex-col justify-between">
                    <CardHeader className="pb-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-mono text-xs font-semibold text-brand-600 dark:text-brand-400">
                            {item.tenantCode}
                          </p>
                          <CardTitle className="mt-1 text-lg">{item.fullName}</CardTitle>
                        </div>
                        <Badge variant={TENANT_STATUS_VARIANT[item.status]}>
                          {t(`tenants.status.${item.status}` as Parameters<typeof t>[0])}
                        </Badge>
                      </div>
                      <p className="mt-1 text-xs text-ink-secondary">
                        {item.phoneNumber} {item.email ? `· ${item.email}` : ''}
                      </p>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      <div className="rounded-xl bg-surface-subtle/60 p-3 text-xs text-ink-secondary">
                        <p>{item.propertyName ?? t('tenants.profile.noAllocation')}</p>
                        <p className="mt-1 text-ink-muted">
                          {item.occupation ?? '—'}{' '}
                          {item.organizationOrCollege ? `· ${item.organizationOrCollege}` : ''}
                        </p>
                      </div>

                      <div className="flex items-center justify-between gap-2 border-t border-line-subtle pt-3">
                        <Link
                          to={localizedPath(`/app/tenants/${item.id}`)}
                          className={buttonClassName({ variant: 'primary', size: 'sm' })}
                        >
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{t('tenants.actions.viewProfile')}</span>
                        </Link>
                        <div className="flex items-center gap-1.5">
                          {canUpdate && (
                            <Link
                              to={localizedPath(`/app/tenants/${item.id}/edit`)}
                              className={buttonClassName({ variant: 'outline', size: 'sm' })}
                              aria-label={t('tenants.actions.edit')}
                            >
                              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                            </Link>
                          )}
                          {canChangeStatus && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              aria-label={t('tenants.actions.changeStatus')}
                              onClick={() => {
                                setStatusTarget(item);
                                setNextStatus(item.status);
                                setStatusReason(item.statusReason ?? '');
                              }}
                            >
                              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                            </Button>
                          )}
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}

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
      </div>

      {/* Status Update Modal */}
      <Modal
        open={Boolean(statusTarget)}
        onClose={() => setStatusTarget(null)}
        title={t('tenants.statusModal.title', { name: statusTarget?.fullName ?? '' })}
      >
        <form onSubmit={(e) => void handleSaveStatus(e)} className="space-y-4">
          <Select
            label={t('tenants.filters.allStatuses')}
            value={nextStatus}
            onChange={(e) => setNextStatus(e.target.value as TenantStatus)}
            options={[
              { value: 'pending', label: t('tenants.status.pending') },
              { value: 'active', label: t('tenants.status.active') },
              { value: 'inactive', label: t('tenants.status.inactive') },
              { value: 'blacklisted', label: t('tenants.status.blacklisted') },
              ...(hasPermission('tenants.archive')
                ? [{ value: 'archived', label: t('tenants.status.archived') }]
                : []),
            ]}
          />
          <Textarea
            label={t('tenants.statusModal.reason')}
            value={statusReason}
            onChange={(e) => setStatusReason(e.target.value)}
            required={nextStatus === 'blacklisted'}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setStatusTarget(null)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" loading={savingStatus}>
              {t('common.save')}
            </Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
