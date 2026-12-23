import { ApiClientError } from '@roomorah/api-client';
import type {
  ComplaintData,
  DashboardOverviewPayload,
  DashboardPeriod,
} from '@roomorah/shared-types';
import {
  ArrowRight,
  Building2,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  DoorOpen,
  MailWarning,
  MessageSquareWarning,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ActivityCenterCard } from '../../components/dashboard/ActivityCenterCard';
import { AnalyticsCharts } from '../../components/dashboard/AnalyticsCharts';
import { FinancialOverviewCard } from '../../components/dashboard/FinancialOverviewCard';
import { KpiGrid } from '../../components/dashboard/KpiGrid';
import {
  NotificationsCard,
  QuickActionsCard,
} from '../../components/dashboard/NotificationsAndQuickActions';
import { PropertyOverviewSection } from '../../components/dashboard/PropertyOverviewSection';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ErrorState,
  Select,
  Skeleton,
  buttonClassName,
} from '../../components/ui';
import { useAuth } from '../../contexts/AuthContext';
import { useLocale } from '../../contexts/LocaleContext';
import { useWorkspaceFilter } from '../../contexts/WorkspaceFilterContext';
import { apiClient } from '../../lib/api';
import { SeoHead } from '../../seo/SeoHead';

function FallbackDashboard() {
  const { user, activeWorkspace, hasPermission } = useAuth();
  const { t, localizedPath } = useLocale();
  const { notifications, setNotifications } = useWorkspaceFilter();
  const orgName = activeWorkspace?.organization.name ?? 'Roomorah';

  const handleFallbackMarkRead = async (id: string) => {
    try {
      const res = await apiClient.markMemberNotificationRead(id);
      if (notifications) {
        setNotifications({
          items: notifications.items.map((item) =>
            item.id === id ? { ...item, isRead: true } : item,
          ),
          unreadCount: res.data.unreadCount,
        });
      }
    } catch {
      // Non-blocking fallback update
    }
  };

  const handleFallbackMarkAllRead = async () => {
    try {
      await apiClient.markAllMemberNotificationsRead();
      if (notifications) {
        setNotifications({
          items: notifications.items.map((item) => ({ ...item, isRead: true })),
          unreadCount: 0,
        });
      }
    } catch {
      // Non-blocking fallback update
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-line-subtle bg-surface-card p-6">
        <Badge variant="brand">{activeWorkspace?.role.displayName ?? ''}</Badge>
        <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-ink-primary sm:text-3xl">
          {t('workspace.dashboard.title', { orgName })}
        </h1>
        <p className="mt-2 text-sm text-ink-secondary">{t('workspace.dashboard.subtitle')}</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader>
            <CardDescription>{t('workspace.org.label')}</CardDescription>
            <CardTitle className="flex items-center gap-2 text-base">
              <Building2
                className="h-4 w-4 text-brand-600 dark:text-brand-400"
                aria-hidden="true"
              />
              <span>{orgName}</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Link
              to={localizedPath('/app/organizations')}
              className={buttonClassName({ variant: 'outline', size: 'sm' })}
            >
              {t('workspace.org.switch')}
            </Link>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardDescription>{t('workspace.dashboard.roleLabel')}</CardDescription>
            <CardTitle className="flex items-center gap-2 text-base">
              <ShieldCheck className="h-4 w-4 text-tealAccent-600" aria-hidden="true" />
              <span>{activeWorkspace?.role.displayName}</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            {hasPermission('users.view') && (
              <Link
                to={localizedPath('/app/team')}
                className={buttonClassName({ variant: 'outline', size: 'sm' })}
              >
                {t('workspace.nav.team')}
              </Link>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardDescription>{t('workspace.dashboard.emailStatus')}</CardDescription>
            <CardTitle className="flex items-center gap-2 text-base">
              {user?.emailVerifiedAt ? (
                <>
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                  <span>{t('workspace.dashboard.verified')}</span>
                </>
              ) : (
                <>
                  <MailWarning className="h-4 w-4 text-amber-500" aria-hidden="true" />
                  <span>{t('workspace.dashboard.unverified')}</span>
                </>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {!user?.emailVerifiedAt && (
              <Link
                to={localizedPath('/verify-email')}
                className={buttonClassName({ variant: 'outline', size: 'sm' })}
              >
                {t('auth.verify.submit')}
              </Link>
            )}
          </CardContent>
        </Card>
      </div>

      {notifications && (
        <NotificationsCard
          notifications={notifications}
          onMarkRead={handleFallbackMarkRead}
          onMarkAllRead={handleFallbackMarkAllRead}
        />
      )}
    </div>
  );
}

function TenantSelfServiceHub() {
  const { t, localizedPath, formatDate } = useLocale();
  const [recentComplaints, setRecentComplaints] = useState<readonly ComplaintData[]>([]);
  const [loadedComplaints, setLoadedComplaints] = useState(false);

  useEffect(() => {
    let active = true;
    apiClient
      .listComplaints({ limit: 5 })
      .then((res) => {
        if (active) {
          setRecentComplaints(Array.isArray(res?.data?.items) ? res.data.items : []);
          setLoadedComplaints(true);
        }
      })
      .catch(() => {
        if (active) setLoadedComplaints(true);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="mt-6 space-y-6" data-testid="tenant-self-service-hub">
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-lg">
              <MessageSquareWarning className="h-5 w-5 text-brand-600" aria-hidden="true" />
              <span>{t('tenantHub.title')}</span>
            </CardTitle>
            <CardDescription>{t('tenantHub.subtitle')}</CardDescription>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              to={localizedPath('/app/complaints?new=1')}
              className={buttonClassName({ variant: 'primary', size: 'sm' })}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>{t('complaints.newButton')}</span>
            </Link>
            <Link
              to={localizedPath('/app/complaints')}
              className={buttonClassName({ variant: 'outline', size: 'sm' })}
            >
              <span>{t('tenantHub.openComplaintsCta')}</span>
            </Link>
          </div>
        </CardHeader>
        <CardContent>
          {!loadedComplaints ? (
            <Skeleton className="h-20 w-full" />
          ) : recentComplaints.length === 0 ? (
            <p className="text-sm text-ink-secondary">{t('complaints.emptyDesc')}</p>
          ) : (
            <ul className="space-y-2.5">
              {recentComplaints.map((c) => (
                <li
                  key={c.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line-subtle bg-surface-subtle/30 p-3 text-sm"
                >
                  <div>
                    <Link
                      to={localizedPath(`/app/complaints/${c.id}`)}
                      className="font-semibold text-ink-primary hover:text-brand-600"
                    >
                      {c.title}
                    </Link>
                    <p className="text-xs text-ink-muted">
                      {c.complaintCode} • {formatDate(c.createdAt)}
                    </p>
                  </div>
                  <Badge variant={c.status === 'resolved' ? 'success' : 'brand'}>
                    {t(`complaints.status.${c.status}`)}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export function DashboardPage() {
  const { user, activeWorkspace, hasPermission } = useAuth();
  const { t, localizedPath, formatDate, formatCurrency } = useLocale();
  const {
    selectedPropertyId,
    setSelectedPropertyId,
    period,
    setPeriod,
    globalSearch,
    setPropertyOptions,
    setNotifications,
  } = useWorkspaceFilter();

  const [overview, setOverview] = useState<DashboardOverviewPayload | null>(null);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [dateError, setDateError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  const isTenant = activeWorkspace?.role.name === 'TENANT';
  const canViewOwnerDashboard = !isTenant && hasPermission('owner_dashboard.view');

  const loadDashboard = useCallback(async () => {
    if (!canViewOwnerDashboard) {
      setLoading(false);
      return;
    }

    if (period === 'custom') {
      if (!fromDate || !toDate || Date.parse(fromDate) > Date.parse(toDate)) {
        setDateError(t('validation.dateRangeInvalid'));
        return;
      }
    }
    setDateError(null);
    setLoading(true);
    setErrorMsg(null);

    try {
      const res = await apiClient.getDashboardOverview({
        propertyId: selectedPropertyId || undefined,
        period,
        fromDate: period === 'custom' ? fromDate : undefined,
        toDate: period === 'custom' ? toDate : undefined,
        search: globalSearch || undefined,
      });
      setOverview(res.data);
      setPropertyOptions(res.data.allPropertiesSummary);
      setNotifications(res.data.notifications);
    } catch (error) {
      setErrorMsg(error instanceof ApiClientError ? error.message : t('contact.form.errorDesc'));
    } finally {
      setLoading(false);
    }
  }, [
    canViewOwnerDashboard,
    selectedPropertyId,
    period,
    fromDate,
    toDate,
    globalSearch,
    setPropertyOptions,
    setNotifications,
    t,
  ]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard, activeWorkspace?.organization.id, refreshTick]);

  const handlePropertyFilterSelect = async (nextPropId: string) => {
    setSelectedPropertyId(nextPropId);
    try {
      await apiClient.updateDashboardPreferences({
        selectedPropertyId: nextPropId ? nextPropId : null,
      });
    } catch {
      // Non-blocking preference save
    }
  };

  const handlePeriodChange = async (nextPeriod: DashboardPeriod) => {
    setPeriod(nextPeriod);
    if (nextPeriod !== 'custom') {
      try {
        await apiClient.updateDashboardPreferences({ defaultPeriod: nextPeriod });
      } catch {
        // Non-blocking preference save
      }
    }
  };

  const handleMarkNotificationRead = async (id: string) => {
    const res = await apiClient.markNotificationRead(id);
    if (overview) {
      const updatedNotifications = {
        items: overview.notifications.items.map((item) =>
          item.id === id ? { ...item, isRead: true } : item,
        ),
        unreadCount: res.data.unreadCount,
      };
      setOverview({ ...overview, notifications: updatedNotifications });
      setNotifications(updatedNotifications);
    }
  };

  const handleMarkAllRead = async () => {
    await apiClient.markAllNotificationsRead();
    if (overview) {
      const updatedNotifications = {
        items: overview.notifications.items.map((item) => ({ ...item, isRead: true })),
        unreadCount: 0,
      };
      setOverview({ ...overview, notifications: updatedNotifications });
      setNotifications(updatedNotifications);
    }
  };

  return (
    <>
      <SeoHead
        title={t('seo.workspace.title')}
        description={t('seo.workspace.description')}
        basePath="/app"
        noindex
      />

      {isTenant && (
        <>
          <ErrorState
            title={t('dashboard.tenantRestrictedTitle')}
            description={t('dashboard.tenantRestrictedDesc')}
          />
          <TenantSelfServiceHub />
        </>
      )}

      {!isTenant && !canViewOwnerDashboard && <FallbackDashboard />}

      {canViewOwnerDashboard && (
        <div className="space-y-6">
          <div className="flex flex-col gap-4 rounded-2xl border border-line-subtle bg-surface-card p-6 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="brand">{activeWorkspace?.role.displayName ?? ''}</Badge>
                {overview?.onboardingProgress?.isCompleted && (
                  <Badge variant="success">{t('workspace.dashboard.onboardingDone')}</Badge>
                )}
                <span className="inline-flex items-center gap-1 text-xs text-ink-muted">
                  <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{formatDate(new Date())}</span>
                </span>
              </div>
              <h1 className="mt-2.5 text-2xl font-extrabold tracking-tight text-ink-primary sm:text-3xl">
                {t('dashboard.welcome.title', { name: user?.fullName ?? '' })}
              </h1>
              <p className="mt-1 text-sm text-ink-secondary">
                {t('dashboard.welcome.subtitle', {
                  orgName:
                    overview?.businessProfile?.displayName ??
                    activeWorkspace?.organization.name ??
                    'Roomorah',
                })}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {overview && overview.allPropertiesSummary.length > 0 && (
                <div className="w-full sm:w-56">
                  <Select
                    aria-label={t('dashboard.topNav.propertyFilter')}
                    value={selectedPropertyId}
                    onChange={(e) => void handlePropertyFilterSelect(e.target.value)}
                    options={[
                      { value: '', label: t('dashboard.topNav.allProperties') },
                      ...overview.allPropertiesSummary.map((prop) => ({
                        value: prop.id,
                        label: `${prop.propertyName} (${prop.propertyCode})`,
                      })),
                    ]}
                  />
                </div>
              )}

              <Button
                type="button"
                variant="outline"
                size="sm"
                loading={loading}
                onClick={() => setRefreshTick((c) => c + 1)}
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                <span>{t('dashboard.refresh')}</span>
              </Button>
            </div>
          </div>

          {overview?.onboardingProgress && !overview.onboardingProgress.isCompleted && (
            <Card className="border-brand-500/40 bg-brand-50/50 dark:bg-brand-950/30">
              <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3">
                  <Sparkles
                    className="mt-0.5 h-5 w-5 shrink-0 text-brand-600 dark:text-brand-400"
                    aria-hidden="true"
                  />
                  <div>
                    <h2 className="text-base font-semibold text-ink-primary">
                      {t('workspace.dashboard.onboardingIncompleteTitle')}
                    </h2>
                    <p className="mt-1 text-sm text-ink-secondary">
                      {t('workspace.dashboard.onboardingIncompleteDesc', {
                        step: overview.onboardingProgress.currentStep,
                      })}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Link
                    to={localizedPath('/app/quick-setup')}
                    className={buttonClassName({ variant: 'primary', size: 'sm' })}
                  >
                    <span>{t('dashboard.simple.openSetupCta')}</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                  <Link
                    to={localizedPath('/app/onboarding')}
                    className={buttonClassName({ variant: 'outline', size: 'sm' })}
                  >
                    <span>{t('workspace.dashboard.resumeOnboarding')}</span>
                  </Link>
                </div>
              </CardContent>
            </Card>
          )}

          {loading && !overview && (
            <div className="space-y-4">
              <KpiGrid kpis={[]} loading />
              <Skeleton className="h-64 w-full" />
            </div>
          )}

          {errorMsg && (
            <ErrorState
              title={t('workspace.nav.overview')}
              description={errorMsg}
              retryLabel={t('common.retry')}
              onRetry={() => void loadDashboard()}
            />
          )}

          {overview && (
            <>
              {/* Everyday PG Owner Snapshot & Simple Quick Actions */}
              <div className="grid gap-4 lg:grid-cols-3">
                <Card>
                  <CardContent className="flex flex-wrap items-center justify-between gap-3 p-5">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                        {t('dashboard.simple.newComplaints')}
                      </p>
                      <p className="mt-1 text-2xl font-extrabold text-ink-primary">
                        {overview.complaintSummary?.openComplaintsCount ?? 0}
                      </p>
                    </div>
                    <Link
                      to={localizedPath('/app/complaints')}
                      className={buttonClassName({ variant: 'outline', size: 'sm' })}
                    >
                      <MessageSquareWarning className="h-4 w-4" aria-hidden="true" />
                      <span>{t('dashboard.quickActions.viewComplaints')}</span>
                    </Link>
                  </CardContent>
                </Card>

                <Card>
                  <CardContent className="flex flex-wrap items-center justify-between gap-3 p-5">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                        {t('dashboard.simple.vacantRooms')}
                      </p>
                      <p className="mt-1 text-2xl font-extrabold text-ink-primary">
                        {overview.kpis.find((k) => k.key === 'vacant_beds')?.value ?? '—'}
                      </p>
                    </div>
                    <Link
                      to={localizedPath('/app/rooms')}
                      className={buttonClassName({ variant: 'outline', size: 'sm' })}
                    >
                      <DoorOpen className="h-4 w-4" aria-hidden="true" />
                      <span>{t('workspace.nav.roomsBeds')}</span>
                    </Link>
                  </CardContent>
                </Card>

                <Card>
                  <CardContent className="flex flex-wrap items-center gap-2 p-4">
                    {hasPermission('tenants.create') && (
                      <Link
                        to={localizedPath('/app/tenants/new')}
                        className={buttonClassName({ variant: 'primary', size: 'sm' })}
                      >
                        {t('dashboard.quickActions.addTenant')}
                      </Link>
                    )}
                    {hasPermission('rooms.create') && (
                      <Link
                        to={localizedPath('/app/rooms/new')}
                        className={buttonClassName({ variant: 'outline', size: 'sm' })}
                      >
                        {t('dashboard.quickActions.addRoom')}
                      </Link>
                    )}
                    {hasPermission('allocations.create') && (
                      <Link
                        to={localizedPath('/app/allocations/new')}
                        className={buttonClassName({ variant: 'outline', size: 'sm' })}
                      >
                        {t('dashboard.quickActions.assignBed')}
                      </Link>
                    )}
                    {hasPermission('payments.collect') && (
                      <Link
                        to={localizedPath('/app/payments')}
                        className={buttonClassName({ variant: 'outline', size: 'sm' })}
                      >
                        {t('dashboard.quickActions.collectRent')}
                      </Link>
                    )}
                    {hasPermission('expenses.create') && (
                      <Link
                        to={localizedPath('/app/expenses')}
                        className={buttonClassName({ variant: 'outline', size: 'sm' })}
                      >
                        {t('dashboard.quickActions.addExpense')}
                      </Link>
                    )}
                    {hasPermission('business_profile.view') && (
                      <Link
                        to={localizedPath('/app/business-profile')}
                        className={buttonClassName({ variant: 'outline', size: 'sm' })}
                      >
                        {t('dashboard.quickActions.editPg')}
                      </Link>
                    )}
                  </CardContent>
                </Card>
              </div>

              <QuickActionsCard actions={overview.availableQuickActions} />

              <KpiGrid kpis={overview.kpis} loading={loading} />

              {overview.tenantSummary && hasPermission('tenants.view') && (
                <Card>
                  <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <CardTitle className="flex items-center gap-2 text-base">
                        <UserCheck className="h-5 w-5 text-brand-600" aria-hidden="true" />
                        <span>{t('tenants.title')}</span>
                      </CardTitle>
                      <CardDescription>{t('tenants.subtitle')}</CardDescription>
                    </div>
                    <Link
                      to={localizedPath('/app/tenants')}
                      className={buttonClassName({ variant: 'outline', size: 'sm' })}
                    >
                      <span>{t('tenants.title')}</span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  </CardHeader>
                  <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                    <div className="rounded-xl bg-surface-subtle/60 p-3">
                      <p className="text-xs text-ink-muted">{t('tenants.summary.total')}</p>
                      <p className="mt-1 text-xl font-bold text-ink-primary">
                        {overview.tenantSummary.totalTenants}
                      </p>
                    </div>
                    <div className="rounded-xl bg-surface-subtle/60 p-3">
                      <p className="text-xs text-emerald-600 dark:text-emerald-400">
                        {t('tenants.summary.active')}
                      </p>
                      <p className="mt-1 text-xl font-bold text-ink-primary">
                        {overview.tenantSummary.activeTenants}
                      </p>
                    </div>
                    <div className="rounded-xl bg-surface-subtle/60 p-3">
                      <p className="text-xs text-amber-600 dark:text-amber-400">
                        {t('tenants.summary.pending')}
                      </p>
                      <p className="mt-1 text-xl font-bold text-ink-primary">
                        {overview.tenantSummary.pendingTenants}
                      </p>
                    </div>
                    <div className="rounded-xl bg-surface-subtle/60 p-3">
                      <p className="text-xs text-rose-600 dark:text-rose-400">
                        {t('tenants.summary.blacklisted')}
                      </p>
                      <p className="mt-1 text-xl font-bold text-ink-primary">
                        {overview.tenantSummary.blacklistedTenants}
                      </p>
                    </div>
                    <div className="rounded-xl bg-surface-subtle/60 p-3">
                      <p className="text-xs text-ink-muted">{t('tenants.summary.verifiedDocs')}</p>
                      <p className="mt-1 text-xl font-bold text-ink-primary">
                        {overview.tenantSummary.verifiedDocumentsCount}
                      </p>
                    </div>
                  </CardContent>
                </Card>
              )}

              {overview.allocationSummary && hasPermission('allocations.view') && (
                <Card>
                  <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <CardTitle className="flex items-center gap-2 text-base">
                        <CalendarClock className="h-5 w-5 text-brand-600" aria-hidden="true" />
                        <span>{t('allocations.title')}</span>
                      </CardTitle>
                      <CardDescription>{t('allocations.subtitle')}</CardDescription>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Link
                        to={localizedPath('/app/allocations/calendar')}
                        className={buttonClassName({ variant: 'ghost', size: 'sm' })}
                      >
                        <span>{t('allocations.actions.viewCalendar')}</span>
                      </Link>
                      <Link
                        to={localizedPath('/app/allocations')}
                        className={buttonClassName({ variant: 'outline', size: 'sm' })}
                      >
                        <span>{t('allocations.title')}</span>
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </Link>
                    </div>
                  </CardHeader>
                  <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                    <div className="rounded-xl bg-surface-subtle/60 p-3">
                      <p className="text-xs text-ink-muted">
                        {t('allocations.kpi.activeAllocations')}
                      </p>
                      <p className="mt-1 text-xl font-bold text-ink-primary">
                        {overview.allocationSummary.activeAllocationsCount}
                      </p>
                    </div>
                    <div className="rounded-xl bg-surface-subtle/60 p-3">
                      <p className="text-xs text-ink-muted">
                        {t('allocations.kpi.activeReservations')}
                      </p>
                      <p className="mt-1 text-xl font-bold text-ink-primary">
                        {overview.allocationSummary.activeReservationsCount}
                      </p>
                    </div>
                    <div className="rounded-xl bg-surface-subtle/60 p-3">
                      <p className="text-xs text-brand-600 dark:text-brand-400">
                        {t('allocations.kpi.upcomingCheckins')}
                      </p>
                      <p className="mt-1 text-xl font-bold text-ink-primary">
                        {overview.allocationSummary.upcomingCheckinsCount}
                      </p>
                    </div>
                    <div className="rounded-xl bg-surface-subtle/60 p-3">
                      <p className="text-xs text-amber-600 dark:text-amber-400">
                        {t('allocations.kpi.upcomingCheckouts')}
                      </p>
                      <p className="mt-1 text-xl font-bold text-ink-primary">
                        {overview.allocationSummary.upcomingCheckoutsCount}
                      </p>
                    </div>
                    <div className="rounded-xl bg-surface-subtle/60 p-3">
                      <p className="text-xs text-ink-muted">
                        {t('allocations.kpi.recentTransfers')}
                      </p>
                      <p className="mt-1 text-xl font-bold text-ink-primary">
                        {overview.allocationSummary.recentTransfersCount}
                      </p>
                    </div>
                  </CardContent>
                </Card>
              )}

              {overview.staffSummary && hasPermission('staff.view') && (
                <Card>
                  <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <CardTitle className="flex items-center gap-2 text-base">
                        <Users className="h-5 w-5 text-brand-600" aria-hidden="true" />
                        <span>{t('staff.title')}</span>
                      </CardTitle>
                      <CardDescription>{t('staff.subtitle')}</CardDescription>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Link
                        to={localizedPath('/app/staff/attendance')}
                        className={buttonClassName({ variant: 'ghost', size: 'sm' })}
                      >
                        <span>{t('staff.actions.markAttendance')}</span>
                      </Link>
                      <Link
                        to={localizedPath('/app/staff')}
                        className={buttonClassName({ variant: 'outline', size: 'sm' })}
                      >
                        <span>{t('workspace.nav.staff')}</span>
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </Link>
                    </div>
                  </CardHeader>
                  <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                    <div className="rounded-xl bg-surface-subtle/60 p-3">
                      <p className="text-xs text-ink-muted">{t('staff.kpis.total')}</p>
                      <p className="mt-1 text-xl font-bold text-ink-primary">
                        {overview.staffSummary.totalEmployees}
                      </p>
                    </div>
                    <div className="rounded-xl bg-surface-subtle/60 p-3">
                      <p className="text-xs text-emerald-600 dark:text-emerald-400">
                        {t('staff.kpis.todayPresent')}
                      </p>
                      <p className="mt-1 text-xl font-bold text-ink-primary">
                        {overview.staffSummary.presentTodayCount}
                      </p>
                    </div>
                    <div className="rounded-xl bg-surface-subtle/60 p-3">
                      <p className="text-xs text-amber-600 dark:text-amber-400">
                        {t('staff.kpis.pendingLeaves')}
                      </p>
                      <p className="mt-1 text-xl font-bold text-ink-primary">
                        {overview.staffSummary.pendingLeaveRequestsCount}
                      </p>
                    </div>
                    <div className="rounded-xl bg-surface-subtle/60 p-3">
                      <p className="text-xs text-ink-muted">{t('staff.kpis.upcomingShifts')}</p>
                      <p className="mt-1 text-xl font-bold text-ink-primary">
                        {overview.staffSummary.upcomingShiftsCount}
                      </p>
                    </div>
                    <div className="rounded-xl bg-surface-subtle/60 p-3">
                      <p className="text-xs text-ink-muted">{t('staff.kpis.pendingSalaries')}</p>
                      <p className="mt-1 text-lg font-bold text-ink-primary">
                        {hasPermission('staff.payroll.view')
                          ? formatCurrency(Number(overview.staffSummary.pendingSalaryPaymentsTotal))
                          : '••••'}
                      </p>
                    </div>
                  </CardContent>
                </Card>
              )}

              <AnalyticsCharts
                distribution={overview.propertyDistribution}
                properties={overview.properties}
                kpis={overview.kpis}
                period={period}
                onPeriodChange={(nextPeriod) => void handlePeriodChange(nextPeriod)}
                fromDate={fromDate}
                toDate={toDate}
                onDateChange={(f, to) => {
                  setFromDate(f);
                  setToDate(to);
                }}
                dateError={dateError}
                financialPermitted={overview.financialOverview.permitted}
                accountingSummary={overview.accountingSummary}
              />

              <FinancialOverviewCard summary={overview.financialOverview} />

              {hasPermission('properties.view') && (
                <PropertyOverviewSection properties={overview.properties} />
              )}

              <div className="grid gap-6 lg:grid-cols-2">
                <NotificationsCard
                  notifications={overview.notifications}
                  onMarkRead={handleMarkNotificationRead}
                  onMarkAllRead={handleMarkAllRead}
                />
                <ActivityCenterCard
                  propertyId={overview.selectedPropertyId ?? undefined}
                  organizationId={overview.organization.id}
                  refreshToken={refreshTick}
                />
              </div>
            </>
          )}
        </div>
      )}
    </>
  );
}
