import type {
  BedAllocationData,
  BillingReportsSummaryData,
  InvoiceData,
  InvoiceGenerationLogData,
  InvoiceStatus,
  PropertyData,
} from '@roomorah/shared-types';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Filter,
  IndianRupee,
  Layers,
  Play,
  Plus,
  RefreshCw,
  Search,
  Settings,
  SlidersHorizontal,
  Zap,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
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
  Pagination,
  Select,
  Skeleton,
  Table,
  buttonClassName,
  useToast,
} from '../../components/ui';
import { useAuth } from '../../contexts/AuthContext';
import { useLocale } from '../../contexts/LocaleContext';
import { useWorkspaceFilter } from '../../contexts/WorkspaceFilterContext';
import { apiClient } from '../../lib/api';
import { SeoHead } from '../../seo/SeoHead';

export type BillingHubTab = 'dashboard' | 'invoices' | 'generate';

const INVOICE_STATUS_VARIANT: Record<
  InvoiceStatus,
  'brand' | 'neutral' | 'success' | 'warning' | 'error'
> = {
  draft: 'neutral',
  issued: 'brand',
  partially_paid: 'warning',
  paid: 'success',
  overdue: 'error',
  cancelled: 'neutral',
  void: 'neutral',
};

function currentIsoMonth(): string {
  const ist = new Date(Date.now() + 330 * 60 * 1000);
  return ist.toISOString().slice(0, 7);
}

function defaultMonthBounds(periodKey: string): { start: string; end: string; due: string } {
  const [yRaw, mRaw] = periodKey.split('-');
  const y = Number.parseInt(yRaw ?? '2026', 10) || 2026;
  const m = Number.parseInt(mRaw ?? '12', 10) || 12;
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const ym = `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}`;
  return {
    start: `${ym}-01`,
    end: `${ym}-${String(lastDay).padStart(2, '0')}`,
    due: `${ym}-05`,
  };
}

export function BillingHubPage({ initialTab = 'dashboard' }: { initialTab?: BillingHubTab }) {
  const { hasPermission } = useAuth();
  const { t, localizedPath, formatCurrency, formatDate } = useLocale();
  const { selectedPropertyId } = useWorkspaceFilter();
  const { pushToast } = useToast();

  const [activeTab, setActiveTab] = useState<BillingHubTab>(initialTab);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [properties, setProperties] = useState<readonly PropertyData[]>([]);
  const [summary, setSummary] = useState<BillingReportsSummaryData | null>(null);
  const [invoices, setInvoices] = useState<readonly InvoiceData[]>([]);
  const [invoiceTotal, setInvoiceTotal] = useState(0);
  const [invoiceTotalPages, setInvoiceTotalPages] = useState(1);
  const [invoicePage, setInvoicePage] = useState(1);
  const [statusFilter, setStatusFilter] = useState<InvoiceStatus | ''>('');
  const [propertyFilter, setPropertyFilter] = useState<string>(selectedPropertyId || '');
  const [periodFilter, setPeriodFilter] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'createdAt' | 'dueDate' | 'totalAmount'>('createdAt');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');

  // Generation tab state
  const [allocations, setAllocations] = useState<readonly BedAllocationData[]>([]);
  const [jobs, setJobs] = useState<readonly InvoiceGenerationLogData[]>([]);
  const [genPeriodKey, setGenPeriodKey] = useState(currentIsoMonth);
  const initialBounds = defaultMonthBounds(currentIsoMonth());
  const [genStartDate, setGenStartDate] = useState(initialBounds.start);
  const [genEndDate, setGenEndDate] = useState(initialBounds.end);
  const [genDueDate, setGenDueDate] = useState(initialBounds.due);
  const [selectedAllocId, setSelectedAllocId] = useState('');
  const [issueImmediately, setIssueImmediately] = useState(true);
  const [includeFutureReservations, setIncludeFutureReservations] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const canGenerate = hasPermission('billing.generate');
  const canConfigure = hasPermission('billing.settings.manage');
  const canCharges = hasPermission('billing.charges.manage');

  useEffect(() => {
    setPropertyFilter(selectedPropertyId || '');
    setInvoicePage(1);
  }, [selectedPropertyId]);

  const loadBillingData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [propsRes, reportRes, invRes, jobsRes, allocRes] = await Promise.all([
        apiClient.listProperties(),
        apiClient.getBillingReportsSummary({
          propertyId: propertyFilter || undefined,
          billingPeriodKey: periodFilter || undefined,
        }),
        apiClient.listInvoices({
          propertyId: propertyFilter || undefined,
          billingPeriodKey: periodFilter || undefined,
          status: statusFilter || undefined,
          search: searchQuery.trim() || undefined,
          sortBy,
          sortOrder,
          page: invoicePage,
          limit: 12,
        }),
        canGenerate ? apiClient.listGenerationJobs() : Promise.resolve(null),
        canGenerate
          ? apiClient.listAllocations({ propertyId: propertyFilter || undefined, limit: 50 })
          : Promise.resolve(null),
      ]);

      setProperties(propsRes.data.properties);
      setSummary(reportRes.data);
      setInvoices(invRes.data.items);
      setInvoiceTotal(invRes.data.total);
      setInvoiceTotalPages(invRes.data.totalPages);
      if (jobsRes) setJobs(jobsRes.data.jobs);
      if (allocRes) {
        const eligible = allocRes.data.items.filter((a) => a.status !== 'cancelled');
        setAllocations(eligible);
        if (!selectedAllocId && eligible[0]) {
          setSelectedAllocId(eligible[0].id);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'));
    } finally {
      setLoading(false);
    }
  }, [
    canGenerate,
    invoicePage,
    periodFilter,
    propertyFilter,
    searchQuery,
    selectedAllocId,
    sortBy,
    sortOrder,
    statusFilter,
    t,
  ]);

  useEffect(() => {
    void loadBillingData();
  }, [loadBillingData]);

  const handlePeriodKeyChange = (val: string) => {
    setGenPeriodKey(val);
    if (/^\d{4}-\d{2}$/.test(val)) {
      const b = defaultMonthBounds(val);
      setGenStartDate(b.start);
      setGenEndDate(b.end);
      setGenDueDate(b.due);
    }
  };

  const handleGenerateSingle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAllocId) return;
    setSubmitting(true);
    try {
      const res = await apiClient.generateInvoice({
        allocationId: selectedAllocId,
        billingPeriodKey: genPeriodKey,
        periodStart: genStartDate,
        periodEnd: genEndDate,
        dueDate: genDueDate,
        issueImmediately,
      });
      pushToast({ type: 'success', title: t('billing.generate.singleSuccess') });
      setActiveTab('invoices');
      void res;
      await loadBillingData();
    } catch (err) {
      pushToast({
        type: 'error',
        title: err instanceof Error ? err.message : t('common.error'),
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleBulkGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await apiClient.bulkGenerateInvoices({
        propertyId: propertyFilter || undefined,
        billingPeriodKey: genPeriodKey,
        periodStart: genStartDate,
        periodEnd: genEndDate,
        dueDate: genDueDate,
        issueImmediately,
        includeFutureReservations,
      });
      pushToast({
        type: 'success',
        title: `${t('billing.generate.bulkSuccess')} (${res.data.invoicesCreated} created, ${res.data.invoicesSkipped} skipped)`,
      });
      await loadBillingData();
    } catch (err) {
      pushToast({
        type: 'error',
        title: err instanceof Error ? err.message : t('common.error'),
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleRetryJob = async (jobId: string) => {
    setSubmitting(true);
    try {
      await apiClient.retryGenerationJob(jobId);
      pushToast({ type: 'success', title: t('billing.generate.jobRetried') });
      await loadBillingData();
    } catch (err) {
      pushToast({
        type: 'error',
        title: err instanceof Error ? err.message : t('common.error'),
      });
    } finally {
      setSubmitting(false);
    }
  };

  const maxTrendAmount = Math.max(
    1,
    ...(summary?.monthlyTrend.map((m) => Number(m.totalBilled)) ?? [0]),
  );

  return (
    <>
      <SeoHead
        title={t('seo.billing.title')}
        description={t('seo.billing.description')}
        basePath="/app/billing"
        noindex
      />

      <div className="space-y-6">
        {/* Header & Quick Navigation */}
        <div className="flex flex-col gap-4 rounded-2xl border border-line-subtle bg-surface-card p-6 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <IndianRupee className="h-5 w-5 text-brand-600" aria-hidden="true" />
              <h1 className="text-2xl font-extrabold tracking-tight text-ink-primary">
                {t('billing.title')}
              </h1>
            </div>
            <p className="mt-1 text-sm text-ink-secondary">{t('billing.subtitle')}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(canCharges || hasPermission('billing.view')) && (
              <Link
                to={localizedPath('/app/billing/charges')}
                className={buttonClassName({ variant: 'outline', size: 'sm' })}
              >
                <Zap className="h-4 w-4" aria-hidden="true" />
                <span>
                  {t('billing.nav.charges')} &amp; {t('billing.nav.utilities')}
                </span>
              </Link>
            )}
            {(canConfigure ||
              hasPermission('billing.discounts.manage') ||
              hasPermission('billing.latefees.manage')) && (
              <Link
                to={localizedPath('/app/billing/config')}
                className={buttonClassName({ variant: 'outline', size: 'sm' })}
              >
                <Settings className="h-4 w-4" aria-hidden="true" />
                <span>{t('billing.nav.config')}</span>
              </Link>
            )}
            {canGenerate && (
              <Button
                type="button"
                size="sm"
                onClick={() => setActiveTab('generate')}
                leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
              >
                {t('billing.generate.submitSingle')}
              </Button>
            )}
          </div>
        </div>

        {/* Sub-navigation tabs */}
        <div
          role="tablist"
          aria-label={t('billing.title')}
          className="flex flex-wrap gap-2 rounded-2xl border border-line-subtle bg-surface-card p-2"
        >
          {(
            [
              { id: 'dashboard', label: t('billing.nav.dashboard'), icon: BarChart3 },
              {
                id: 'invoices',
                label: `${t('billing.nav.invoices')} (${invoiceTotal})`,
                icon: FileSpreadsheet,
              },
              ...(canGenerate
                ? [{ id: 'generate' as const, label: t('billing.nav.generate'), icon: Play }]
                : []),
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={selected}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors ${
                  selected
                    ? 'bg-brand-600 text-white shadow-sm'
                    : 'text-ink-secondary hover:bg-surface-subtle hover:text-ink-primary'
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Property & Period Filter Strip */}
        <Card>
          <CardContent className="grid gap-3 pt-5 sm:grid-cols-2 lg:grid-cols-4">
            <Select
              aria-label={t('dashboard.topNav.propertyFilter')}
              value={propertyFilter}
              onChange={(e) => {
                setPropertyFilter(e.target.value);
                setInvoicePage(1);
              }}
              options={[
                { value: '', label: t('dashboard.topNav.allProperties') },
                ...properties.map((p) => ({
                  value: p.id,
                  label: `${p.propertyName} (${p.propertyCode})`,
                })),
              ]}
            />
            <Input
              aria-label={t('billing.invoices.period')}
              placeholder="YYYY-MM (e.g. 2026-12)"
              value={periodFilter}
              onChange={(e) => {
                setPeriodFilter(e.target.value);
                setInvoicePage(1);
              }}
            />
            {activeTab === 'invoices' && (
              <>
                <Select
                  aria-label={t('billing.invoices.status')}
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter((e.target.value as InvoiceStatus | '') || '');
                    setInvoicePage(1);
                  }}
                  options={[
                    { value: '', label: t('common.all') },
                    { value: 'draft', label: t('billing.invoices.status.draft') },
                    { value: 'issued', label: t('billing.invoices.status.issued') },
                    { value: 'overdue', label: t('billing.invoices.status.overdue') },
                    { value: 'partially_paid', label: t('billing.invoices.status.partially_paid') },
                    { value: 'paid', label: t('billing.invoices.status.paid') },
                    { value: 'cancelled', label: t('billing.invoices.status.cancelled') },
                  ]}
                />
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-ink-muted"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setInvoicePage(1);
                    }}
                    placeholder={`${t('common.search')}...`}
                    aria-label={t('common.search')}
                    className="h-10 w-full rounded-xl border border-line-subtle bg-surface-card pl-9 pr-3 text-sm text-ink-primary placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-brand-500"
                  />
                </div>
              </>
            )}
          </CardContent>
        </Card>

        {loading && (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Skeleton className="h-28" />
            <Skeleton className="h-28" />
            <Skeleton className="h-28" />
            <Skeleton className="h-28" />
          </div>
        )}

        {!loading && error && (
          <ErrorState
            title={t('billing.title')}
            description={error}
            retryLabel={t('common.retry')}
            onRetry={() => void loadBillingData()}
          />
        )}

        {/* TAB 1: Rent Overview & Billing Reports */}
        {!loading && !error && summary && activeTab === 'dashboard' && (
          <div className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Card>
                <CardHeader className="pb-2">
                  <CardDescription>{t('billing.kpis.totalBilled')}</CardDescription>
                  <CardTitle className="text-2xl text-brand-700 dark:text-brand-300">
                    {formatCurrency(Number(summary.totalRentBilled))}
                  </CardTitle>
                </CardHeader>
                <CardContent className="text-xs text-ink-muted">
                  {summary.totalInvoices} {t('billing.nav.invoices')}
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-2">
                  <CardDescription>{t('billing.kpis.totalOutstanding')}</CardDescription>
                  <CardTitle className="text-2xl text-amber-600 dark:text-amber-400">
                    {formatCurrency(Number(summary.totalOutstanding))}
                  </CardTitle>
                </CardHeader>
                <CardContent className="text-xs text-ink-muted">
                  {t('billing.kpis.currentMonthBilled')}:{' '}
                  {formatCurrency(Number(summary.currentMonthBilled))}
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-2">
                  <CardDescription>{t('billing.kpis.overdueAmount')}</CardDescription>
                  <CardTitle className="text-2xl text-rose-600 dark:text-rose-400">
                    {formatCurrency(Number(summary.overdueAmount))}
                  </CardTitle>
                </CardHeader>
                <CardContent className="text-xs text-ink-muted">
                  {summary.overdueInvoicesCount} {t('billing.invoices.status.overdue')} ·{' '}
                  {t('billing.kpis.upcomingDue')}: {summary.upcomingDueCount}
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-2">
                  <CardDescription>{t('billing.kpis.paidAmount')}</CardDescription>
                  <CardTitle className="text-2xl text-emerald-600 dark:text-emerald-400">
                    {formatCurrency(Number(summary.paidAmount))}
                  </CardTitle>
                </CardHeader>
                <CardContent className="text-xs text-ink-muted">
                  {t('billing.kpis.paidFromPaymentsOnly')}
                </CardContent>
              </Card>
            </div>

            {/* Secondary metrics + Late fees / Charges */}
            <div className="grid gap-4 sm:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">{t('billing.charts.monthlyTrend')}</CardTitle>
                  <CardDescription>
                    {t('billing.kpis.currentMonthBilled')}: {summary.currentPeriodKey}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {summary.monthlyTrend.length === 0 ? (
                    <EmptyState
                      title={t('billing.charts.monthlyTrend')}
                      description={t('billing.charts.empty')}
                    />
                  ) : (
                    <div className="space-y-3">
                      {summary.monthlyTrend.map((point) => {
                        const pct = Math.max(
                          6,
                          Math.round((Number(point.totalBilled) / maxTrendAmount) * 100),
                        );
                        return (
                          <div key={point.billingPeriodKey} className="space-y-1">
                            <div className="flex items-center justify-between text-xs font-medium">
                              <span className="font-mono text-ink-primary">
                                {point.billingPeriodKey}
                              </span>
                              <span className="text-ink-secondary">
                                {formatCurrency(Number(point.totalBilled))} ({point.invoiceCount})
                              </span>
                            </div>
                            <div className="h-2.5 w-full overflow-hidden rounded-full bg-surface-subtle">
                              <div
                                className="h-full rounded-full bg-gradient-to-r from-brand-500 to-indigo-500"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-base">
                    {t('billing.charts.propertyBreakdown')}
                  </CardTitle>
                  <CardDescription>
                    {t('billing.kpis.additionalCharges')}:{' '}
                    {formatCurrency(Number(summary.additionalChargesTotal))} ·{' '}
                    {t('billing.kpis.lateFees')}: {formatCurrency(Number(summary.lateFeesTotal))}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {summary.byProperty.length === 0 ? (
                    <EmptyState
                      title={t('billing.charts.propertyBreakdown')}
                      description={t('billing.charts.empty')}
                    />
                  ) : (
                    <div className="space-y-3">
                      {summary.byProperty.map((item) => (
                        <div
                          key={item.propertyId}
                          className="flex items-center justify-between rounded-xl border border-line-subtle bg-surface-subtle/40 px-4 py-3"
                        >
                          <div>
                            <p className="text-sm font-semibold text-ink-primary">
                              {item.propertyName}
                            </p>
                            <p className="text-xs text-ink-muted">
                              {item.invoiceCount} {t('billing.nav.invoices')} ·{' '}
                              {t('billing.kpis.overdueAmount')}:{' '}
                              {formatCurrency(Number(item.overdueAmount))}
                            </p>
                          </div>
                          <div className="text-right">
                            <p className="text-sm font-bold text-ink-primary">
                              {formatCurrency(Number(item.totalBilled))}
                            </p>
                            <p className="text-xs text-amber-600">
                              {t('billing.invoices.balanceDue')}:{' '}
                              {formatCurrency(Number(item.outstandingAmount))}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>

            {summary.chargeBreakdown.length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">
                    {t('billing.charts.chargeCategories')}
                  </CardTitle>
                </CardHeader>
                <CardContent className="flex flex-wrap gap-3">
                  {summary.chargeBreakdown.map((ch) => (
                    <div
                      key={ch.categoryKey}
                      className="rounded-xl border border-line-subtle bg-surface-subtle/50 px-4 py-2.5"
                    >
                      <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                        {ch.categoryKey}
                      </p>
                      <p className="mt-1 text-base font-bold text-ink-primary">
                        {formatCurrency(Number(ch.totalAmount))}
                      </p>
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}
          </div>
        )}

        {/* TAB 2: Invoices Directory */}
        {!loading && !error && activeTab === 'invoices' && (
          <Card>
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle>{t('billing.invoices.title')}</CardTitle>
                <CardDescription>{t('billing.invoices.subtitle')}</CardDescription>
              </div>
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="h-4 w-4 text-ink-muted" aria-hidden="true" />
                <Select
                  aria-label="Sort invoices"
                  value={`${sortBy}:${sortOrder}`}
                  onChange={(e) => {
                    const [field, dir] = e.target.value.split(':');
                    setSortBy((field as typeof sortBy) ?? 'createdAt');
                    setSortOrder((dir as 'asc' | 'desc') ?? 'desc');
                  }}
                  options={[
                    { value: 'createdAt:desc', label: 'Newest First' },
                    { value: 'dueDate:asc', label: 'Due Date (Earliest)' },
                    { value: 'totalAmount:desc', label: 'Highest Total' },
                  ]}
                />
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {invoices.length === 0 ? (
                <EmptyState
                  title={t('billing.invoices.title')}
                  description={t('billing.invoices.empty')}
                />
              ) : (
                <>
                  <div className="hidden md:block">
                    <Table
                      caption={t('billing.invoices.title')}
                      rows={invoices}
                      rowKey={(inv) => inv.id}
                      columns={[
                        {
                          key: 'number',
                          header: t('billing.invoices.number'),
                          render: (inv) => (
                            <Link
                              to={localizedPath(`/app/billing/invoices/${inv.id}`)}
                              className="font-mono text-xs font-bold text-brand-600 hover:underline"
                            >
                              {inv.invoiceNumber}
                            </Link>
                          ),
                        },
                        {
                          key: 'tenant',
                          header: t('billing.invoices.tenant'),
                          render: (inv) => (
                            <div>
                              <p className="font-semibold text-ink-primary">
                                {inv.tenantNameSnapshot}
                              </p>
                              <p className="text-xs text-ink-muted">
                                {inv.propertyNameSnapshot} · Room {inv.roomNumberSnapshot} (
                                {inv.bedLabelSnapshot})
                              </p>
                            </div>
                          ),
                        },
                        {
                          key: 'period',
                          header: t('billing.invoices.period'),
                          render: (inv) => (
                            <span className="text-xs text-ink-secondary">
                              {inv.billingPeriodKey} ({inv.prorationDetails.eligibleDays}/
                              {inv.prorationDetails.totalDaysInPeriod}d)
                            </span>
                          ),
                        },
                        {
                          key: 'dueDate',
                          header: t('billing.invoices.dueDate'),
                          render: (inv) => (
                            <span className="text-xs text-ink-secondary">
                              {formatDate(inv.dueDate)}
                            </span>
                          ),
                        },
                        {
                          key: 'total',
                          header: t('billing.invoices.total'),
                          align: 'right',
                          render: (inv) => (
                            <div className="text-right">
                              <p className="font-semibold text-ink-primary">
                                {formatCurrency(Number(inv.totalAmount))}
                              </p>
                              <p className="text-xs text-ink-muted">
                                {t('billing.invoices.balanceDue')}:{' '}
                                {formatCurrency(Number(inv.balanceDue))}
                              </p>
                            </div>
                          ),
                        },
                        {
                          key: 'status',
                          header: t('billing.invoices.status'),
                          render: (inv) => (
                            <Badge variant={INVOICE_STATUS_VARIANT[inv.status]}>
                              {t(
                                `billing.invoices.status.${inv.status}` as Parameters<typeof t>[0],
                              )}
                            </Badge>
                          ),
                        },
                        {
                          key: 'actions',
                          header: t('common.actions'),
                          align: 'right',
                          render: (inv) => (
                            <div className="flex justify-end gap-2">
                              <Link
                                to={localizedPath(`/app/billing/invoices/${inv.id}`)}
                                className={buttonClassName({ variant: 'outline', size: 'sm' })}
                              >
                                {t('common.view')}
                              </Link>
                              <a
                                href={apiClient.getInvoicePdfUrl(inv.id)}
                                target="_blank"
                                rel="noreferrer"
                                aria-label={`${t('billing.invoices.downloadPdf')} ${inv.invoiceNumber}`}
                                className={buttonClassName({ variant: 'ghost', size: 'sm' })}
                              >
                                <Download className="h-4 w-4" aria-hidden="true" />
                              </a>
                            </div>
                          ),
                        },
                      ]}
                    />
                  </div>

                  {/* Mobile responsive cards */}
                  <div className="space-y-3 md:hidden">
                    {invoices.map((inv) => (
                      <div
                        key={inv.id}
                        className="rounded-xl border border-line-subtle bg-surface-subtle/30 p-4 space-y-2"
                      >
                        <div className="flex items-center justify-between">
                          <Link
                            to={localizedPath(`/app/billing/invoices/${inv.id}`)}
                            className="font-mono text-xs font-bold text-brand-600"
                          >
                            {inv.invoiceNumber}
                          </Link>
                          <Badge variant={INVOICE_STATUS_VARIANT[inv.status]}>
                            {t(`billing.invoices.status.${inv.status}` as Parameters<typeof t>[0])}
                          </Badge>
                        </div>
                        <p className="text-sm font-semibold text-ink-primary">
                          {inv.tenantNameSnapshot}
                        </p>
                        <p className="text-xs text-ink-muted">
                          {inv.propertyNameSnapshot} · Room {inv.roomNumberSnapshot} ·{' '}
                          {inv.billingPeriodKey}
                        </p>
                        <div className="flex items-center justify-between pt-2">
                          <span className="text-sm font-bold text-ink-primary">
                            {formatCurrency(Number(inv.totalAmount))}
                          </span>
                          <Link
                            to={localizedPath(`/app/billing/invoices/${inv.id}`)}
                            className={buttonClassName({ variant: 'outline', size: 'sm' })}
                          >
                            {t('common.view')}
                          </Link>
                        </div>
                      </div>
                    ))}
                  </div>

                  <Pagination
                    currentPage={invoicePage}
                    totalPages={invoiceTotalPages}
                    onPageChange={setInvoicePage}
                    previousLabel={t('common.previous')}
                    nextLabel={t('common.next')}
                    summaryText={`${invoicePage} / ${invoiceTotalPages} (${invoiceTotal})`}
                  />
                </>
              )}
            </CardContent>
          </Card>
        )}

        {/* TAB 3: Generate Invoices & Jobs History */}
        {!loading && !error && canGenerate && activeTab === 'generate' && (
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>{t('billing.generate.singleTab')}</CardTitle>
                <CardDescription>{t('billing.generate.subtitle')}</CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={(e) => void handleGenerateSingle(e)} className="space-y-4">
                  <Select
                    label={t('billing.generate.allocationLabel')}
                    value={selectedAllocId}
                    onChange={(e) => setSelectedAllocId(e.target.value)}
                    options={
                      allocations.length > 0
                        ? allocations.map((a) => ({
                            value: a.id,
                            label: `${a.tenantFullName} — ${a.propertyName} Room ${a.roomNumber} (${a.allocationCode})`,
                          }))
                        : [{ value: '', label: t('allocations.empty') }]
                    }
                  />
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Input
                      label={t('billing.invoices.period')}
                      value={genPeriodKey}
                      onChange={(e) => handlePeriodKeyChange(e.target.value)}
                      required
                    />
                    <Input
                      label={t('billing.invoices.dueDate')}
                      type="date"
                      value={genDueDate}
                      onChange={(e) => setGenDueDate(e.target.value)}
                      required
                    />
                    <Input
                      label={t('billing.generate.periodStart')}
                      type="date"
                      value={genStartDate}
                      onChange={(e) => setGenStartDate(e.target.value)}
                      required
                    />
                    <Input
                      label={t('billing.generate.periodEnd')}
                      type="date"
                      value={genEndDate}
                      onChange={(e) => setGenEndDate(e.target.value)}
                      required
                    />
                  </div>
                  <label className="flex items-center gap-2 text-sm text-ink-primary">
                    <input
                      type="checkbox"
                      checked={issueImmediately}
                      onChange={(e) => setIssueImmediately(e.target.checked)}
                    />
                    <span>{t('billing.generate.autoIssue')}</span>
                  </label>
                  <Button
                    type="submit"
                    disabled={submitting || !selectedAllocId}
                    loading={submitting}
                  >
                    {t('billing.generate.submitSingle')}
                  </Button>
                </form>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>{t('billing.generate.bulkTab')}</CardTitle>
                <CardDescription>
                  {propertyFilter
                    ? t('dashboard.topNav.propertyFilter')
                    : t('dashboard.topNav.allProperties')}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={(e) => void handleBulkGenerate(e)} className="space-y-4">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Input
                      label={t('billing.invoices.period')}
                      value={genPeriodKey}
                      onChange={(e) => handlePeriodKeyChange(e.target.value)}
                      required
                    />
                    <Input
                      label={t('billing.invoices.dueDate')}
                      type="date"
                      value={genDueDate}
                      onChange={(e) => setGenDueDate(e.target.value)}
                      required
                    />
                  </div>
                  <label className="flex items-center gap-2 text-sm text-ink-primary">
                    <input
                      type="checkbox"
                      checked={includeFutureReservations}
                      onChange={(e) => setIncludeFutureReservations(e.target.checked)}
                    />
                    <span>Include confirmed/reserved future move-ins</span>
                  </label>
                  <Button
                    type="submit"
                    disabled={submitting}
                    loading={submitting}
                    variant="primary"
                  >
                    <Layers className="h-4 w-4" aria-hidden="true" />
                    <span>{t('billing.generate.submitBulk')}</span>
                  </Button>
                </form>

                <div className="mt-6 border-t border-line-subtle pt-4">
                  <h3 className="text-sm font-bold text-ink-primary">
                    {t('billing.generate.jobsTab')}
                  </h3>
                  <div className="mt-3 space-y-2">
                    {jobs.length === 0 ? (
                      <p className="text-xs text-ink-muted">—</p>
                    ) : (
                      jobs.slice(0, 6).map((job) => (
                        <div
                          key={job.id}
                          className="flex items-center justify-between rounded-xl border border-line-subtle bg-surface-subtle/40 px-3 py-2 text-xs"
                        >
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-bold text-ink-primary">
                                {job.billingPeriodKey}
                              </span>
                              <Badge
                                variant={
                                  job.status === 'completed'
                                    ? 'success'
                                    : job.status === 'failed'
                                      ? 'error'
                                      : 'warning'
                                }
                              >
                                {job.status}
                              </Badge>
                            </div>
                            <p className="text-ink-muted">
                              +{job.invoicesCreated} created · {job.invoicesSkipped} skipped ·{' '}
                              {job.failedCount} failed
                            </p>
                          </div>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={submitting}
                            onClick={() => void handleRetryJob(job.id)}
                          >
                            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{t('billing.generate.retryJob')}</span>
                          </Button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        )}
      </div>
    </>
  );
}

export { AlertTriangle, CheckCircle2, Filter };
