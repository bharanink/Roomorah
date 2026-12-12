import { ApiClientError } from '@roomorah/api-client';
import type {
  AllocationDashboardSummaryData,
  AllocationStatus,
  AvailabilityBedSlot,
  AvailabilityCalendarPayload,
  AvailabilityCalendarView,
  AvailabilityOverviewPayload,
  BedAllocationData,
  BedReservationData,
  PropertyData,
  ReservationStatus,
  TenantData,
} from '@roomorah/shared-types';
import {
  ArrowRight,
  ArrowRightLeft,
  CalendarClock,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Plus,
  RefreshCw,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { SeoHead } from '../../seo/SeoHead';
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
  Select,
  Skeleton,
  Textarea,
  buttonClassName,
  useToast,
} from '../../components/ui';
import { useAuth } from '../../contexts/AuthContext';
import { useLocale } from '../../contexts/LocaleContext';
import { apiClient } from '../../lib/api';

type HubTab = 'overview' | 'reservations' | 'calendar' | 'history';

function getTodayIso(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function addDays(iso: string, delta: number): string {
  const dt = new Date(`${iso}T00:00:00.000Z`);
  dt.setUTCDate(dt.getUTCDate() + delta);
  return dt.toISOString().slice(0, 10);
}

export function AllocationsHubPage({ initialTab = 'overview' }: { initialTab?: HubTab }) {
  const { hasPermission } = useAuth();
  const { t, formatCurrency, localizedPath } = useLocale();
  const { pushToast } = useToast();

  const [tab, setTab] = useState<HubTab>(initialTab);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [properties, setProperties] = useState<readonly PropertyData[]>([]);
  const [propertyId, setPropertyId] = useState('');
  const [statusFilter, setStatusFilter] = useState<AllocationStatus | ''>('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const [allocations, setAllocations] = useState<readonly BedAllocationData[]>([]);
  const [totalPages, setTotalPages] = useState(1);
  const [summary, setSummary] = useState<AllocationDashboardSummaryData | null>(null);
  const [availability, setAvailability] = useState<AvailabilityOverviewPayload | null>(null);

  const [reservations, setReservations] = useState<readonly BedReservationData[]>([]);
  const [resStatusFilter, setResStatusFilter] = useState<ReservationStatus | ''>('');

  const [calendarView, setCalendarView] = useState<AvailabilityCalendarView>('weekly');
  const [anchorDate, setAnchorDate] = useState(getTodayIso());
  const [calendarData, setCalendarData] = useState<AvailabilityCalendarPayload | null>(null);

  // New Reservation Modal
  const [resModalOpen, setResModalOpen] = useState(false);
  const [eligibleTenants, setEligibleTenants] = useState<readonly TenantData[]>([]);
  const [resBeds, setResBeds] = useState<readonly AvailabilityBedSlot[]>([]);
  const [resTenantId, setResTenantId] = useState('');
  const [resBedId, setResBedId] = useState('');
  const [resStart, setResStart] = useState(getTodayIso());
  const [resMoveIn, setResMoveIn] = useState(getTodayIso());
  const [resExpiry, setResExpiry] = useState(addDays(getTodayIso(), 7));
  const [resRent, setResRent] = useState('8500.00');
  const [resNotes, setResNotes] = useState('');
  const [savingRes, setSavingRes] = useState(false);

  // Cancel Reservation Modal
  const [cancelResId, setCancelResId] = useState<string | null>(null);
  const [cancelResReason, setCancelResReason] = useState('');
  const [cancellingRes, setCancellingRes] = useState(false);

  const canCreate = hasPermission('allocations.create');
  const canManageReservations = hasPermission('reservations.manage');

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [propsRes, allocRes, availRes, resListRes, calRes] = await Promise.all([
        apiClient.listProperties(),
        apiClient.listAllocations({
          propertyId: propertyId || undefined,
          status: statusFilter || undefined,
          search: search || undefined,
          page,
          limit: 15,
        }),
        apiClient.getAvailabilityOverview({ propertyId: propertyId || undefined }),
        apiClient.listReservations({
          propertyId: propertyId || undefined,
          status: resStatusFilter || undefined,
          search: search || undefined,
          limit: 30,
        }),
        apiClient.getAvailabilityCalendar({
          view: calendarView,
          anchorDate,
          propertyId: propertyId || undefined,
        }),
      ]);

      setProperties(propsRes.data.properties);
      setAllocations(allocRes.data.items);
      setSummary(allocRes.data.summary);
      setTotalPages(allocRes.data.totalPages);
      setAvailability(availRes.data);
      setReservations(resListRes.data.items);
      setCalendarData(calRes.data);
    } catch (error) {
      setErrorMsg(error instanceof ApiClientError ? error.message : t('common.offlineDescription'));
    } finally {
      setLoading(false);
    }
  }, [propertyId, statusFilter, resStatusFilter, search, page, calendarView, anchorDate, t]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const openNewReservationModal = async () => {
    setResModalOpen(true);
    try {
      const [tenantsRes, availRes] = await Promise.all([
        apiClient.listTenants({ status: 'active', limit: 50 }),
        apiClient.getAvailabilityOverview({ propertyId: propertyId || undefined }),
      ]);
      setEligibleTenants(tenantsRes.data.items);
      const selectableBeds = availRes.data.beds.filter(
        (b) => b.currentStatus !== 'maintenance' && b.currentStatus !== 'inactive',
      );
      setResBeds(selectableBeds);
      if (tenantsRes.data.items[0]) setResTenantId(tenantsRes.data.items[0].id);
      if (selectableBeds[0]) {
        setResBedId(selectableBeds[0].bedId);
        setResRent(selectableBeds[0].monthlyRent);
      }
    } catch {
      // ignore initial modal load failure; form shows empty select safely
    }
  };

  const handleCreateReservation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resTenantId || !resBedId) return;
    setSavingRes(true);
    try {
      await apiClient.createReservation({
        tenantId: resTenantId,
        bedId: resBedId,
        reservationStartDate: resStart,
        expectedMoveInDate: resMoveIn,
        expiryDate: resExpiry,
        agreedMonthlyRent: resRent,
        notes: resNotes || null,
      });
      pushToast({ type: 'success', title: t('allocations.reservations.createdToast') });
      setResModalOpen(false);
      await loadData();
    } catch (error) {
      pushToast({
        type: 'error',
        title: error instanceof ApiClientError ? error.message : t('common.offlineDescription'),
      });
    } finally {
      setSavingRes(false);
    }
  };

  const handleConfirmReservation = async (reservationId: string) => {
    try {
      await apiClient.updateReservation(reservationId, { status: 'confirmed' });
      await loadData();
    } catch (error) {
      pushToast({
        type: 'error',
        title: error instanceof ApiClientError ? error.message : t('common.offlineDescription'),
      });
    }
  };

  const handleConvertReservation = async (reservationId: string) => {
    try {
      await apiClient.convertReservation(reservationId, {});
      pushToast({ type: 'success', title: t('allocations.reservations.convertedToast') });
      await loadData();
    } catch (error) {
      pushToast({
        type: 'error',
        title: error instanceof ApiClientError ? error.message : t('common.offlineDescription'),
      });
    }
  };

  const handleCancelReservation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelResId) return;
    setCancellingRes(true);
    try {
      await apiClient.cancelReservation(cancelResId, cancelResReason);
      pushToast({ type: 'success', title: t('allocations.reservations.cancelledToast') });
      setCancelResId(null);
      setCancelResReason('');
      await loadData();
    } catch (error) {
      pushToast({
        type: 'error',
        title: error instanceof ApiClientError ? error.message : t('common.offlineDescription'),
      });
    } finally {
      setCancellingRes(false);
    }
  };

  return (
    <>
      <SeoHead
        title={`${t('allocations.title')} | Roomorah`}
        description={t('allocations.subtitle')}
        basePath="/app/allocations"
        noindex
      />

      <div className="space-y-6">
        <div className="flex flex-col gap-4 rounded-2xl border border-line-subtle bg-surface-card p-6 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h1 className="text-2xl font-extrabold text-ink-primary">{t('allocations.title')}</h1>
            <p className="mt-1 text-sm text-ink-secondary">{t('allocations.subtitle')}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => void loadData()}>
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              <span>{t('dashboard.refresh')}</span>
            </Button>
            {canManageReservations && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void openNewReservationModal()}
              >
                <CalendarClock className="h-4 w-4" aria-hidden="true" />
                <span>{t('allocations.actions.newReservation')}</span>
              </Button>
            )}
            {canCreate && (
              <Link
                to={localizedPath('/app/allocations/new')}
                className={buttonClassName({ variant: 'primary', size: 'sm' })}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>{t('allocations.actions.newAllocation')}</span>
              </Link>
            )}
          </div>
        </div>

        {/* Summary KPI Strip */}
        {summary && (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <Card>
              <CardContent className="p-4">
                <p className="text-xs font-medium text-ink-muted">
                  {t('allocations.kpi.activeAllocations')}
                </p>
                <p className="mt-1 text-2xl font-extrabold text-ink-primary">
                  {summary.activeAllocationsCount}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-xs font-medium text-ink-muted">
                  {t('allocations.kpi.activeReservations')}
                </p>
                <p className="mt-1 text-2xl font-extrabold text-ink-primary">
                  {summary.activeReservationsCount}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-xs font-medium text-ink-muted">
                  {t('allocations.kpi.upcomingCheckins')}
                </p>
                <p className="mt-1 text-2xl font-extrabold text-brand-600 dark:text-brand-400">
                  {summary.upcomingCheckinsCount}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-xs font-medium text-ink-muted">
                  {t('allocations.kpi.upcomingCheckouts')}
                </p>
                <p className="mt-1 text-2xl font-extrabold text-amber-600 dark:text-amber-400">
                  {summary.upcomingCheckoutsCount}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-xs font-medium text-ink-muted">
                  {t('allocations.kpi.recentTransfers')}
                </p>
                <p className="mt-1 text-2xl font-extrabold text-ink-primary">
                  {summary.recentTransfersCount}
                </p>
              </CardContent>
            </Card>
          </div>
        )}

        {/* Navigation Tabs & Filters */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            {(['overview', 'reservations', 'calendar', 'history'] as const).map((item) => (
              <Button
                key={item}
                type="button"
                size="sm"
                variant={tab === item ? 'primary' : 'outline'}
                onClick={() => setTab(item)}
              >
                {item === 'overview' && t('allocations.tabs.allocations')}
                {item === 'reservations' && t('allocations.tabs.reservations')}
                {item === 'calendar' && t('allocations.tabs.calendar')}
                {item === 'history' && t('allocations.tabs.history')}
              </Button>
            ))}
          </div>

          <div className="flex flex-wrap gap-3">
            <div className="w-48">
              <Select
                aria-label={t('dashboard.topNav.propertyFilter')}
                value={propertyId}
                onChange={(e) => {
                  setPropertyId(e.target.value);
                  setPage(1);
                }}
                options={[
                  { value: '', label: t('dashboard.topNav.allProperties') },
                  ...properties.map((p) => ({
                    value: p.id,
                    label: `${p.propertyName} (${p.propertyCode})`,
                  })),
                ]}
              />
            </div>
            <div className="w-56">
              <Input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder={t('tenants.filters.searchPlaceholder')}
              />
            </div>
          </div>
        </div>

        {loading && <Skeleton className="h-64 w-full" />}
        {errorMsg && (
          <ErrorState
            title={t('allocations.title')}
            description={errorMsg}
            retryLabel={t('common.retry')}
            onRetry={() => void loadData()}
          />
        )}

        {/* Tab 1: Allocations List & Upcoming Movements */}
        {!loading && !errorMsg && tab === 'overview' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="w-48">
                <Select
                  label={t('common.status')}
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value as AllocationStatus | '');
                    setPage(1);
                  }}
                  options={[
                    { value: '', label: t('common.all') },
                    { value: 'reserved', label: t('allocations.status.reserved') },
                    { value: 'confirmed', label: t('allocations.status.confirmed') },
                    { value: 'checked_in', label: t('allocations.status.checked_in') },
                    { value: 'checked_out', label: t('allocations.status.checked_out') },
                    { value: 'transferred', label: t('allocations.status.transferred') },
                    { value: 'cancelled', label: t('allocations.status.cancelled') },
                  ]}
                />
              </div>
            </div>

            {allocations.length === 0 ? (
              <EmptyState
                icon={<CalendarDays className="h-7 w-7" />}
                title={t('allocations.empty')}
                description={t('allocations.subtitle')}
              />
            ) : (
              <div className="grid gap-3">
                {allocations.map((alloc) => (
                  <Card key={alloc.id}>
                    <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-bold text-brand-600 dark:text-brand-400">
                            {alloc.allocationCode}
                          </span>
                          <Badge
                            variant={
                              alloc.status === 'checked_in'
                                ? 'success'
                                : alloc.status === 'confirmed'
                                  ? 'brand'
                                  : alloc.status === 'cancelled'
                                    ? 'error'
                                    : 'neutral'
                            }
                          >
                            {t(`allocations.status.${alloc.status}` as const)}
                          </Badge>
                        </div>
                        <p className="mt-1 text-base font-bold text-ink-primary">
                          {alloc.tenantFullName} ({alloc.tenantCode})
                        </p>
                        <p className="text-xs text-ink-secondary">
                          {alloc.propertyName} · {alloc.buildingName} · Room {alloc.roomNumber} ·{' '}
                          {alloc.bedLabel} · Start {alloc.startDate}
                          {alloc.expectedEndDate ? ` → ${alloc.expectedEndDate}` : ''}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-3">
                        <span className="text-sm font-bold text-ink-primary">
                          {formatCurrency(Number(alloc.agreedMonthlyRent))}
                        </span>
                        <Link
                          to={localizedPath(`/app/allocations/${alloc.id}`)}
                          className={buttonClassName({ variant: 'outline', size: 'sm' })}
                        >
                          <span>{t('allocations.actions.viewDetails')}</span>
                          <ArrowRight className="h-4 w-4" aria-hidden="true" />
                        </Link>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}

            {totalPages > 1 && (
              <div className="flex items-center justify-end gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                >
                  {t('common.previous')}
                </Button>
                <span className="text-xs text-ink-muted">
                  {page} / {totalPages}
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  {t('common.next')}
                </Button>
              </div>
            )}

            {availability &&
              (availability.upcomingCheckins.length > 0 ||
                availability.upcomingCheckouts.length > 0) && (
                <div className="grid gap-4 lg:grid-cols-2">
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-base">
                        {t('allocations.kpi.upcomingCheckins')}
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-2 text-sm">
                      {availability.upcomingCheckins.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-center justify-between rounded-xl bg-surface-subtle/60 px-3 py-2"
                        >
                          <div>
                            <p className="font-semibold text-ink-primary">{item.tenantFullName}</p>
                            <p className="text-xs text-ink-secondary">
                              {item.propertyName} · Room {item.roomNumber} · {item.bedLabel}
                            </p>
                          </div>
                          <Badge variant="brand">{item.expectedDate}</Badge>
                        </div>
                      ))}
                    </CardContent>
                  </Card>

                  <Card>
                    <CardHeader>
                      <CardTitle className="text-base">
                        {t('allocations.kpi.upcomingCheckouts')}
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-2 text-sm">
                      {availability.upcomingCheckouts.map((item) => (
                        <div
                          key={item.allocationId}
                          className="flex items-center justify-between rounded-xl bg-surface-subtle/60 px-3 py-2"
                        >
                          <div>
                            <p className="font-semibold text-ink-primary">{item.tenantFullName}</p>
                            <p className="text-xs text-ink-secondary">
                              {item.propertyName} · Room {item.roomNumber} · {item.bedLabel}
                            </p>
                          </div>
                          <Badge variant="warning">{item.expectedEndDate}</Badge>
                        </div>
                      ))}
                    </CardContent>
                  </Card>
                </div>
              )}
          </div>
        )}

        {/* Tab 2: Reservations */}
        {!loading && !errorMsg && tab === 'reservations' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-ink-muted">
                {t('allocations.reservations.noPaymentNote')}
              </p>
              <div className="w-48">
                <Select
                  label={t('common.status')}
                  value={resStatusFilter}
                  onChange={(e) => setResStatusFilter(e.target.value as ReservationStatus | '')}
                  options={[
                    { value: '', label: t('common.all') },
                    { value: 'pending', label: t('allocations.status.pending') },
                    { value: 'confirmed', label: t('allocations.status.confirmed') },
                    { value: 'checked_in', label: t('allocations.status.checked_in') },
                    { value: 'cancelled', label: t('allocations.status.cancelled') },
                    { value: 'expired', label: t('allocations.status.expired') },
                  ]}
                />
              </div>
            </div>

            {reservations.length === 0 ? (
              <EmptyState
                icon={<CalendarClock className="h-7 w-7" />}
                title={t('allocations.reservations.empty')}
                description={t('allocations.reservations.subtitle')}
              />
            ) : (
              <div className="grid gap-3">
                {reservations.map((res) => (
                  <Card key={res.id}>
                    <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-bold text-brand-600">
                            {res.reservationCode}
                          </span>
                          <Badge
                            variant={
                              res.status === 'confirmed'
                                ? 'brand'
                                : res.status === 'checked_in'
                                  ? 'success'
                                  : res.status === 'cancelled' || res.status === 'expired'
                                    ? 'error'
                                    : 'warning'
                            }
                          >
                            {t(`allocations.status.${res.status}` as const)}
                          </Badge>
                        </div>
                        <p className="mt-1 text-base font-bold text-ink-primary">
                          {res.tenantFullName} ({res.tenantCode})
                        </p>
                        <p className="text-xs text-ink-secondary">
                          {res.propertyName} · Room {res.roomNumber} · {res.bedLabel} ·{' '}
                          {res.reservationStartDate} → {res.expiryDate} (Move-in:{' '}
                          {res.expectedMoveInDate})
                        </p>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        {canManageReservations && res.status === 'pending' && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => void handleConfirmReservation(res.id)}
                          >
                            {t('allocations.actions.confirmReservation')}
                          </Button>
                        )}
                        {canCreate &&
                          canManageReservations &&
                          (res.status === 'pending' || res.status === 'confirmed') && (
                            <Button
                              type="button"
                              size="sm"
                              onClick={() => void handleConvertReservation(res.id)}
                            >
                              {t('allocations.actions.convert')}
                            </Button>
                          )}
                        {canManageReservations &&
                          (res.status === 'pending' || res.status === 'confirmed') && (
                            <Button
                              type="button"
                              size="sm"
                              variant="danger"
                              onClick={() => setCancelResId(res.id)}
                            >
                              {t('allocations.actions.cancel')}
                            </Button>
                          )}
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Tab 3: Availability Calendar (Daily / Weekly / Monthly) */}
        {!loading && !errorMsg && tab === 'calendar' && calendarData && (
          <Card>
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle>{t('allocations.calendar.title')}</CardTitle>
                <p className="mt-1 text-xs text-ink-secondary">
                  {t('allocations.calendar.subtitle')} ({calendarData.fromDate} →{' '}
                  {calendarData.toDate})
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {(['daily', 'weekly', 'monthly'] as const).map((v) => (
                  <Button
                    key={v}
                    type="button"
                    size="sm"
                    variant={calendarView === v ? 'primary' : 'outline'}
                    onClick={() => setCalendarView(v)}
                  >
                    {t(`allocations.calendar.view.${v}` as const)}
                  </Button>
                ))}
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    setAnchorDate((d) => addDays(d, calendarView === 'daily' ? -1 : -7))
                  }
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setAnchorDate(getTodayIso())}
                >
                  Today
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setAnchorDate((d) => addDays(d, calendarView === 'daily' ? 1 : 7))}
                >
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-4 overflow-x-auto">
              <div className="flex flex-wrap gap-3 text-xs">
                <Badge variant="success">{t('allocations.calendar.legend.available')}</Badge>
                <Badge variant="brand">{t('allocations.calendar.legend.occupied')}</Badge>
                <Badge variant="warning">{t('allocations.calendar.legend.reserved')}</Badge>
                <Badge variant="neutral">{t('allocations.calendar.legend.expected_vacancy')}</Badge>
                <Badge variant="error">{t('allocations.calendar.legend.maintenance')}</Badge>
              </div>

              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-line-subtle">
                    <th className="py-2 pr-3 font-semibold text-ink-muted">Bed</th>
                    {calendarData.dates.map((d) => (
                      <th key={d} className="px-1.5 py-2 text-center font-mono text-ink-muted">
                        {d.slice(5)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {calendarData.rows.map((row) => (
                    <tr key={row.bedId} className="border-b border-line-subtle/60">
                      <td className="py-2 pr-3 font-medium text-ink-primary whitespace-nowrap">
                        {row.propertyName} · {row.roomNumber} · {row.bedLabel}
                      </td>
                      {row.cells.map((cell) => {
                        const colorCls =
                          cell.status === 'available'
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : cell.status === 'occupied'
                              ? 'bg-brand-500/20 text-brand-700 dark:text-brand-300'
                              : cell.status === 'reserved' || cell.status === 'confirmed'
                                ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                                : cell.status === 'expected_vacancy'
                                  ? 'bg-sky-500/20 text-sky-700 dark:text-sky-300'
                                  : 'bg-rose-500/20 text-rose-700 dark:text-rose-300';
                        return (
                          <td key={cell.date} className="p-1 text-center">
                            <div
                              title={`${cell.date}: ${cell.status}${cell.tenantFullName ? ` — ${cell.tenantFullName}` : ''}`}
                              className={`rounded-md px-1.5 py-1 font-semibold ${colorCls}`}
                            >
                              {cell.status === 'available'
                                ? 'AV'
                                : cell.status === 'occupied'
                                  ? 'OC'
                                  : cell.status === 'expected_vacancy'
                                    ? 'CO'
                                    : cell.status === 'maintenance'
                                      ? 'MT'
                                      : 'RS'}
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        )}

        {/* Tab 4: History & Transfers */}
        {!loading && !errorMsg && tab === 'history' && summary && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <ArrowRightLeft className="h-4 w-4 text-brand-600" aria-hidden="true" />
                <span>{t('allocations.history.transfersTitle')}</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {summary.recentTransfers.length === 0 ? (
                <EmptyState title={t('allocations.history.empty')} description="" />
              ) : (
                summary.recentTransfers.map((tr) => (
                  <div
                    key={tr.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line-subtle p-3 text-sm"
                  >
                    <div>
                      <p className="font-bold text-ink-primary">
                        {tr.tenantFullName} ({tr.tenantCode})
                      </p>
                      <p className="text-xs text-ink-secondary">
                        {tr.fromPropertyName} · {tr.fromRoomNumber} ({tr.fromBedLabel}) →{' '}
                        {tr.toPropertyName} · {tr.toRoomNumber} ({tr.toBedLabel})
                      </p>
                      <p className="text-xs text-ink-muted">{tr.transferReason}</p>
                    </div>
                    <div className="text-right text-xs text-ink-muted">
                      <p>{tr.effectiveDate}</p>
                      <p>
                        {formatCurrency(Number(tr.fromMonthlyRent))} →{' '}
                        {formatCurrency(Number(tr.toMonthlyRent))}
                      </p>
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        )}
      </div>

      {/* New Reservation Modal */}
      <Modal
        open={resModalOpen}
        onClose={() => setResModalOpen(false)}
        title={t('allocations.actions.newReservation')}
      >
        <form onSubmit={(e) => void handleCreateReservation(e)} className="space-y-3">
          <p className="text-xs text-ink-muted">{t('allocations.reservations.noPaymentNote')}</p>
          <Select
            label={t('allocations.wizard.selectTenant')}
            value={resTenantId}
            onChange={(e) => setResTenantId(e.target.value)}
            options={eligibleTenants.map((ten) => ({
              value: ten.id,
              label: `${ten.fullName} (${ten.tenantCode})`,
            }))}
          />
          <Select
            label={t('allocations.wizard.selectBed')}
            value={resBedId}
            onChange={(e) => {
              setResBedId(e.target.value);
              const found = resBeds.find((b) => b.bedId === e.target.value);
              if (found) setResRent(found.monthlyRent);
            }}
            options={resBeds.map((b) => ({
              value: b.bedId,
              label: `${b.propertyName} · ${b.roomNumber} · ${b.bedLabel} (${b.currentStatus})`,
            }))}
          />
          <div className="grid gap-3 sm:grid-cols-3">
            <Input
              type="date"
              label={t('allocations.reservations.startDate')}
              value={resStart}
              onChange={(e) => setResStart(e.target.value)}
              required
            />
            <Input
              type="date"
              label={t('allocations.reservations.moveInDate')}
              value={resMoveIn}
              onChange={(e) => setResMoveIn(e.target.value)}
              required
            />
            <Input
              type="date"
              label={t('allocations.reservations.expiryDate')}
              value={resExpiry}
              onChange={(e) => setResExpiry(e.target.value)}
              required
            />
          </div>
          <Input
            label={t('allocations.wizard.agreedMonthlyRent')}
            value={resRent}
            onChange={(e) => setResRent(e.target.value)}
            required
          />
          <Textarea
            label={t('allocations.reservations.notes')}
            value={resNotes}
            onChange={(e) => setResNotes(e.target.value)}
            rows={2}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setResModalOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={!resTenantId || !resBedId} loading={savingRes}>
              {t('allocations.actions.newReservation')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Cancel Reservation Modal */}
      <Modal
        open={Boolean(cancelResId)}
        onClose={() => setCancelResId(null)}
        title={t('allocations.actions.cancel')}
      >
        <form onSubmit={(e) => void handleCancelReservation(e)} className="space-y-3">
          <Textarea
            label={t('allocations.cancelModal.reason')}
            value={cancelResReason}
            onChange={(e) => setCancelResReason(e.target.value)}
            rows={2}
            required
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setCancelResId(null)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" variant="danger" loading={cancellingRes}>
              {t('allocations.actions.cancel')}
            </Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
