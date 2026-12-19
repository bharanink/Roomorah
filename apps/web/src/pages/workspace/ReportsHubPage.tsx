import type {
  BiBusinessOverviewData,
  BiDatePreset,
  BiExpenseAnalyticsData,
  BiExportFormat,
  BiFinancialReportsData,
  BiOccupancyAnalyticsData,
  BiPaymentAnalyticsData,
  BiReportGranularity,
  BiReportSection,
  BiRevenueAnalyticsData,
  BiStaffReportsData,
  BiTenantReportsData,
  PropertyData,
} from '@roomorah/shared-types';
import {
  Activity,
  BarChart3,
  BedDouble,
  Building2,
  CreditCard,
  Download,
  FileBarChart2,
  FileSpreadsheet,
  FileText,
  IndianRupee,
  Lock,
  PieChart,
  Receipt,
  RefreshCw,
  TrendingUp,
  UserCheck,
  Users,
  Wallet,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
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
  useToast,
} from '../../components/ui';
import { webEnv } from '../../config/env';
import { useAuth } from '../../contexts/AuthContext';
import { useLocale } from '../../contexts/LocaleContext';
import { apiClient } from '../../lib/api';
import { SeoHead } from '../../seo/SeoHead';

export type ReportsTab = BiReportSection;

function parsePaiseForChart(val: string | number | null | undefined): number {
  if (val === null || val === undefined) return 0;
  const num = Number(val);
  return Number.isFinite(num) ? Math.round(num * 100) : 0;
}

function getStatusBadgeVariant(
  status: string,
): 'success' | 'warning' | 'error' | 'info' | 'neutral' {
  switch (status.toLowerCase()) {
    case 'active':
    case 'paid':
    case 'successful':
      return 'success';
    case 'partially_paid':
    case 'pending':
    case 'issued':
    case 'on_leave':
      return 'warning';
    case 'overdue':
    case 'failed':
    case 'blacklisted':
    case 'inactive':
      return 'error';
    case 'reserved':
      return 'info';
    default:
      return 'neutral';
  }
}

function RevenueExpenseSvgChart({
  points,
  formatCurrency,
  revenueLabel,
  expenseLabel,
}: {
  points: readonly {
    label: string;
    collectedNet: string;
    expensesPaid: string;
    billedAccrued: string;
  }[];
  formatCurrency: (val: number | string) => string;
  revenueLabel: string;
  expenseLabel: string;
}) {
  if (points.length === 0) return null;

  const width = 680;
  const height = 220;
  const padX = 36;
  const padY = 24;
  const chartW = width - padX * 2;
  const chartH = height - padY * 2;

  const revValues = points.map((p) => Number(p.collectedNet) || 0);
  const expValues = points.map((p) => Number(p.expensesPaid) || 0);
  const maxVal = Math.max(100, ...revValues, ...expValues);

  const xFor = (i: number) =>
    points.length === 1 ? padX + chartW / 2 : padX + (i / (points.length - 1)) * chartW;
  const yFor = (val: number) => padY + chartH - (val / maxVal) * chartH;

  const revPath = points
    .map(
      (p, i) =>
        `${i === 0 ? 'M' : 'L'} ${xFor(i).toFixed(1)} ${yFor(Number(p.collectedNet) || 0).toFixed(1)}`,
    )
    .join(' ');
  const expPath = points
    .map(
      (p, i) =>
        `${i === 0 ? 'M' : 'L'} ${xFor(i).toFixed(1)} ${yFor(Number(p.expensesPaid) || 0).toFixed(1)}`,
    )
    .join(' ');
  const areaPath =
    points.length > 1
      ? `${revPath} L ${xFor(points.length - 1).toFixed(1)} ${(padY + chartH).toFixed(1)} L ${xFor(0).toFixed(1)} ${(padY + chartH).toFixed(1)} Z`
      : '';

  return (
    <div className="space-y-3" data-testid="bi-revenue-line-chart">
      <div className="flex flex-wrap items-center gap-4 text-xs font-medium text-ink-secondary">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-indigo-500" />
          {revenueLabel}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-rose-500" />
          {expenseLabel}
        </span>
      </div>
      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-56 w-full min-w-[420px]"
          role="img"
          aria-label={revenueLabel}
        >
          {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
            const y = padY + chartH * (1 - ratio);
            return (
              <line
                key={ratio}
                x1={padX}
                y1={y}
                x2={width - padX}
                y2={y}
                stroke="currentColor"
                strokeOpacity={0.12}
                strokeDasharray="3 3"
              />
            );
          })}
          {areaPath && <path d={areaPath} fill="#6366f1" fillOpacity={0.1} />}
          <path d={revPath} fill="none" stroke="#6366f1" strokeWidth={2.75} strokeLinecap="round" />
          <path d={expPath} fill="none" stroke="#f43f5e" strokeWidth={2.25} strokeLinecap="round" />
          {points.map((p, i) => {
            const x = xFor(i);
            const ry = yFor(Number(p.collectedNet) || 0);
            const ey = yFor(Number(p.expensesPaid) || 0);
            return (
              <g key={`${p.label}-${i}`}>
                <circle cx={x} cy={ry} r={4} fill="#6366f1">
                  <title>{`${p.label}: ${formatCurrency(p.collectedNet)}`}</title>
                </circle>
                <circle cx={x} cy={ey} r={3.5} fill="#f43f5e">
                  <title>{`${p.label}: ${formatCurrency(p.expensesPaid)}`}</title>
                </circle>
                {(points.length <= 10 ||
                  i % Math.ceil(points.length / 8) === 0 ||
                  i === points.length - 1) && (
                  <text
                    x={x}
                    y={height - 4}
                    textAnchor="middle"
                    fontSize={10}
                    fill="currentColor"
                    opacity={0.65}
                  >
                    {p.label.slice(-7)}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

function OccupancyDonutSvg({
  occupied,
  vacant,
  reserved,
  maintenance,
  occupancyPct,
}: {
  occupied: number;
  vacant: number;
  reserved: number;
  maintenance: number;
  occupancyPct: string;
}) {
  const total = Math.max(1, occupied + vacant + reserved + maintenance);
  const radius = 56;
  const circ = 2 * Math.PI * radius;
  const segments = [
    { label: 'Occupied', count: occupied, color: '#10b981' },
    { label: 'Vacant', count: vacant, color: '#6366f1' },
    { label: 'Reserved', count: reserved, color: '#f59e0b' },
    { label: 'Maintenance', count: maintenance, color: '#f43f5e' },
  ];

  let offset = 0;
  return (
    <div className="flex flex-col items-center gap-5 sm:flex-row" data-testid="bi-occupancy-donut">
      <div className="relative h-40 w-40 shrink-0">
        <svg viewBox="0 0 160 160" className="h-40 w-40 -rotate-90">
          <circle
            cx={80}
            cy={80}
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeOpacity={0.12}
            strokeWidth={18}
          />
          {segments.map((seg) => {
            if (seg.count <= 0) return null;
            const len = (seg.count / total) * circ;
            const el = (
              <circle
                key={seg.label}
                cx={80}
                cy={80}
                r={radius}
                fill="none"
                stroke={seg.color}
                strokeWidth={18}
                strokeDasharray={`${len} ${circ - len}`}
                strokeDashoffset={-offset}
              />
            );
            offset += len;
            return el;
          })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-xl font-bold text-ink-primary">{occupancyPct}%</span>
          <span className="text-[11px] font-medium text-ink-muted">Occupied</span>
        </div>
      </div>

      <div className="grid w-full grid-cols-2 gap-2.5 text-xs">
        {segments.map((seg) => (
          <div
            key={seg.label}
            className="flex items-center justify-between rounded-xl border border-line-subtle bg-surface-subtle/50 px-3 py-2"
          >
            <span className="flex items-center gap-2 text-ink-secondary">
              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: seg.color }} />
              {seg.label}
            </span>
            <span className="font-semibold text-ink-primary">{seg.count}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ReportsHubPage({ initialTab = 'overview' }: { initialTab?: ReportsTab }) {
  const { hasPermission } = useAuth();
  const { t, formatCurrency: rawFormatCurrency } = useLocale();
  const formatCurrency = useCallback(
    (val: number | string | null | undefined) => rawFormatCurrency(Number(val ?? 0)),
    [rawFormatCurrency],
  );
  const { pushToast } = useToast();

  const [activeTab, setActiveTab] = useState<ReportsTab>(initialTab);
  const [preset, setPreset] = useState<BiDatePreset>('this_month');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [selectedPropertyId, setSelectedPropertyId] = useState('');
  const [granularity, setGranularity] = useState<BiReportGranularity>('monthly');
  const [searchTerm, setSearchTerm] = useState('');
  const [tenantStatusFilter, setTenantStatusFilter] = useState('');
  const [page, setPage] = useState(1);

  const [properties, setProperties] = useState<readonly PropertyData[]>([]);
  const [overview, setOverview] = useState<BiBusinessOverviewData | null>(null);
  const [revenue, setRevenue] = useState<BiRevenueAnalyticsData | null>(null);
  const [payments, setPayments] = useState<BiPaymentAnalyticsData | null>(null);
  const [occupancy, setOccupancy] = useState<BiOccupancyAnalyticsData | null>(null);
  const [expenses, setExpenses] = useState<BiExpenseAnalyticsData | null>(null);
  const [financial, setFinancial] = useState<BiFinancialReportsData | null>(null);
  const [tenants, setTenants] = useState<BiTenantReportsData | null>(null);
  const [staff, setStaff] = useState<BiStaffReportsData | null>(null);

  const [loading, setLoading] = useState(true);
  const [exportingFormat, setExportingFormat] = useState<BiExportFormat | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const canFinancial =
    hasPermission('reports.financial.view') ||
    hasPermission('accounting.reports.view') ||
    hasPermission('expenses.manage');
  const canOccupancy =
    hasPermission('reports.occupancy.view') ||
    hasPermission('occupancy.view') ||
    hasPermission('rooms.view') ||
    hasPermission('reports.view');
  const canTenants =
    hasPermission('reports.tenants.view') ||
    hasPermission('tenants.view') ||
    hasPermission('reports.view');
  const canStaff = hasPermission('reports.staff.view') || hasPermission('staff.view');
  const canExport = hasPermission('reports.export');

  const tabs = useMemo(() => {
    return [
      {
        id: 'overview' as const,
        label: t('reports.nav.overview'),
        icon: FileBarChart2,
        visible: true,
      },
      {
        id: 'revenue' as const,
        label: t('reports.nav.revenue'),
        icon: TrendingUp,
        visible: canFinancial,
      },
      {
        id: 'payments' as const,
        label: t('reports.nav.payments'),
        icon: CreditCard,
        visible: canFinancial,
      },
      {
        id: 'occupancy' as const,
        label: t('reports.nav.occupancy'),
        icon: BedDouble,
        visible: canOccupancy,
      },
      {
        id: 'expenses' as const,
        label: t('reports.nav.expenses'),
        icon: Receipt,
        visible: canFinancial,
      },
      {
        id: 'financial' as const,
        label: t('reports.nav.financial'),
        icon: Wallet,
        visible: canFinancial,
      },
      { id: 'tenants' as const, label: t('reports.nav.tenants'), icon: Users, visible: canTenants },
      { id: 'staff' as const, label: t('reports.nav.staff'), icon: UserCheck, visible: canStaff },
    ].filter((item) => item.visible);
  }, [canFinancial, canOccupancy, canStaff, canTenants, t]);

  useEffect(() => {
    apiClient
      .listProperties()
      .then((res) => setProperties(res.data.properties))
      .catch(() => undefined);
  }, []);

  const queryParams = useMemo(() => {
    const base: {
      preset: BiDatePreset;
      propertyId?: string;
      fromDate?: string;
      toDate?: string;
    } = {
      preset,
      propertyId: selectedPropertyId || undefined,
    };
    if (preset === 'custom') {
      if (fromDate) base.fromDate = fromDate;
      if (toDate) base.toDate = toDate;
    }
    return base;
  }, [fromDate, preset, selectedPropertyId, toDate]);

  const loadActiveSection = useCallback(async () => {
    if (preset === 'custom' && (!fromDate || !toDate)) {
      return;
    }
    setLoading(true);
    setError(null);
    try {
      if (activeTab === 'overview') {
        const [ovRes, revRes, occRes] = await Promise.all([
          apiClient.getBiBusinessOverview(queryParams),
          canFinancial
            ? apiClient
                .getBiRevenueAnalytics({ ...queryParams, granularity: 'monthly' })
                .catch(() => null)
            : Promise.resolve(null),
          canOccupancy
            ? apiClient.getBiOccupancyAnalytics({ ...queryParams, limit: 10 }).catch(() => null)
            : Promise.resolve(null),
        ]);
        setOverview(ovRes.data.overview);
        if (revRes) setRevenue(revRes.data.revenue);
        if (occRes) setOccupancy(occRes.data.occupancy);
      } else if (activeTab === 'revenue') {
        const res = await apiClient.getBiRevenueAnalytics({ ...queryParams, granularity });
        setRevenue(res.data.revenue);
      } else if (activeTab === 'payments') {
        const res = await apiClient.getBiPaymentAnalytics({
          ...queryParams,
          search: searchTerm || undefined,
          page,
          limit: 15,
        });
        setPayments(res.data.payments);
      } else if (activeTab === 'occupancy') {
        const res = await apiClient.getBiOccupancyAnalytics({
          ...queryParams,
          search: searchTerm || undefined,
          page,
          limit: 15,
        });
        setOccupancy(res.data.occupancy);
      } else if (activeTab === 'expenses') {
        const res = await apiClient.getBiExpenseAnalytics(queryParams);
        setExpenses(res.data.expenses);
      } else if (activeTab === 'financial') {
        const res = await apiClient.getBiFinancialReports({
          ...queryParams,
          search: searchTerm || undefined,
          page,
          limit: 15,
        });
        setFinancial(res.data.financial);
      } else if (activeTab === 'tenants') {
        const res = await apiClient.getBiTenantReports({
          ...queryParams,
          search: searchTerm || undefined,
          status: tenantStatusFilter || undefined,
          page,
          limit: 15,
        });
        setTenants(res.data.tenants);
      } else if (activeTab === 'staff') {
        const res = await apiClient.getBiStaffReports({
          ...queryParams,
          search: searchTerm || undefined,
          page,
          limit: 15,
        });
        setStaff(res.data.staff);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'));
    } finally {
      setLoading(false);
    }
  }, [
    activeTab,
    canFinancial,
    canOccupancy,
    fromDate,
    granularity,
    page,
    preset,
    queryParams,
    searchTerm,
    t,
    tenantStatusFilter,
    toDate,
  ]);

  useEffect(() => {
    void loadActiveSection();
  }, [loadActiveSection]);

  const handleExport = async (format: BiExportFormat) => {
    setExportingFormat(format);
    try {
      const relativeUrl = apiClient.getBiReportExportUrl({
        reportType: activeTab,
        format,
        ...queryParams,
        granularity: activeTab === 'revenue' ? granularity : undefined,
      });
      const fullUrl = relativeUrl.startsWith('http')
        ? relativeUrl
        : `${webEnv.apiBaseUrl.replace(/\/+$/, '')}${relativeUrl}`;

      const res = await fetch(fullUrl, { credentials: 'include' });
      if (!res.ok) {
        throw new Error(`Export failed (${res.status})`);
      }
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = objUrl;
      anchor.download = `roomorah-${activeTab}-report.${format}`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(objUrl);
      pushToast({
        title: `Downloaded ${activeTab.toUpperCase()} (${format.toUpperCase()})`,
        type: 'success',
      });
    } catch (err) {
      pushToast({
        title: err instanceof Error ? err.message : t('common.error'),
        type: 'error',
      });
    } finally {
      setExportingFormat(null);
    }
  };

  return (
    <div className="space-y-6" data-testid="reports-hub-page">
      <SeoHead
        title={t('seo.reports.title')}
        description={t('seo.reports.description')}
        basePath="/app/reports"
        noindex={true}
      />

      {/* Header & Exports */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-brand-primary">
            <BarChart3 className="h-4 w-4" />
            <span>Roomorah Business Intelligence</span>
          </div>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-ink-primary sm:text-3xl">
            {t('reports.title')}
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">{t('reports.subtitle')}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => void loadActiveSection()}
            leftIcon={<RefreshCw className="h-4 w-4" />}
            data-testid="bi-refresh-btn"
          >
            {t('dashboard.refresh')}
          </Button>
          {canExport && (
            <>
              <Button
                variant="outline"
                size="sm"
                loading={exportingFormat === 'pdf'}
                onClick={() => void handleExport('pdf')}
                leftIcon={<FileText className="h-4 w-4 text-rose-500" />}
                data-testid="bi-export-pdf-btn"
              >
                {t('reports.export.pdf')}
              </Button>
              <Button
                variant="outline"
                size="sm"
                loading={exportingFormat === 'xlsx'}
                onClick={() => void handleExport('xlsx')}
                leftIcon={<FileSpreadsheet className="h-4 w-4 text-emerald-500" />}
                data-testid="bi-export-xlsx-btn"
              >
                {t('reports.export.xlsx')}
              </Button>
              <Button
                variant="outline"
                size="sm"
                loading={exportingFormat === 'csv'}
                onClick={() => void handleExport('csv')}
                leftIcon={<Download className="h-4 w-4 text-indigo-500" />}
                data-testid="bi-export-csv-btn"
              >
                {t('reports.export.csv')}
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Filters Toolbar */}
      <Card>
        <CardContent className="grid gap-3 pt-5 sm:grid-cols-2 lg:grid-cols-5">
          <Select
            label={t('reports.preset.this_month').split(' ')[0]}
            value={preset}
            onChange={(e) => {
              setPreset(e.target.value as BiDatePreset);
              setPage(1);
            }}
            data-testid="bi-preset-select"
            options={[
              { value: 'today', label: t('reports.preset.today') },
              { value: 'this_week', label: t('reports.preset.this_week') },
              { value: 'this_month', label: t('reports.preset.this_month') },
              { value: 'last_month', label: t('reports.preset.last_month') },
              { value: 'this_year', label: t('reports.preset.this_year') },
              { value: 'custom', label: t('reports.preset.custom') },
            ]}
          />

          <Select
            label={t('dashboard.topNav.propertyFilter')}
            value={selectedPropertyId}
            onChange={(e) => {
              setSelectedPropertyId(e.target.value);
              setPage(1);
            }}
            data-testid="bi-property-select"
            placeholder={t('dashboard.topNav.allProperties')}
            options={properties.map((p) => ({
              value: p.id,
              label: `${p.propertyName} (${p.propertyCode})`,
            }))}
          />

          {preset === 'custom' && (
            <>
              <Input
                type="date"
                label={t('dashboard.period.from')}
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                data-testid="bi-from-date"
              />
              <Input
                type="date"
                label={t('dashboard.period.to')}
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                data-testid="bi-to-date"
              />
            </>
          )}

          {activeTab === 'revenue' && (
            <Select
              label={t('reports.nav.revenue')}
              value={granularity}
              onChange={(e) => setGranularity(e.target.value as BiReportGranularity)}
              data-testid="bi-granularity-select"
              options={[
                { value: 'daily', label: t('reports.granularity.daily') },
                { value: 'weekly', label: t('reports.granularity.weekly') },
                { value: 'monthly', label: t('reports.granularity.monthly') },
                { value: 'annual', label: t('reports.granularity.annual') },
              ]}
            />
          )}

          {['payments', 'occupancy', 'financial', 'tenants', 'staff'].includes(activeTab) && (
            <Input
              label={t('common.search')}
              placeholder={t('common.search')}
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setPage(1);
              }}
              data-testid="bi-search-input"
            />
          )}

          {activeTab === 'tenants' && (
            <Select
              label={t('common.status')}
              value={tenantStatusFilter}
              onChange={(e) => {
                setTenantStatusFilter(e.target.value);
                setPage(1);
              }}
              data-testid="bi-tenant-status-select"
              placeholder={t('common.all')}
              options={[
                { value: 'active', label: 'Active' },
                { value: 'inactive', label: 'Inactive' },
                { value: 'pending', label: 'Pending' },
                { value: 'blacklisted', label: 'Blacklisted' },
              ]}
            />
          )}
        </CardContent>
      </Card>

      {/* Sub-navigation Tabs */}
      <nav
        aria-label={t('reports.title')}
        className="flex items-center gap-2 overflow-x-auto pb-1"
        data-testid="bi-tabs-nav"
      >
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setActiveTab(tab.id);
                setPage(1);
                setSearchTerm('');
              }}
              data-testid={`bi-tab-${tab.id}`}
              className={`inline-flex shrink-0 items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-medium transition-all ${
                active
                  ? 'border-brand-primary bg-brand-primary text-white shadow-sm'
                  : 'border-line-subtle bg-surface-card text-ink-secondary hover:border-brand-primary/50 hover:text-ink-primary'
              }`}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {error && (
        <ErrorState
          title={t('common.error')}
          description={error}
          onRetry={() => void loadActiveSection()}
        />
      )}

      {loading && !error && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-28 rounded-2xl" />
          ))}
        </div>
      )}

      {/* MODULE 1: Business Overview */}
      {!loading && !error && activeTab === 'overview' && overview && (
        <div className="space-y-6" data-testid="bi-overview-section">
          {!overview.financialPermitted && (
            <Card className="border-amber-500/30 bg-amber-500/10">
              <CardContent className="flex items-center gap-3 py-3 text-sm text-amber-800 dark:text-amber-200">
                <Lock className="h-4 w-4 shrink-0" />
                <span>{t('reports.restrictedFinancial')}</span>
              </CardContent>
            </Card>
          )}

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiMetricCard
              title={t('reports.kpi.totalProperties')}
              value={String(overview.totalProperties)}
              subtitle={`${overview.totalRooms} ${t('reports.kpi.totalRooms')}`}
              icon={Building2}
              accent="indigo"
            />
            <KpiMetricCard
              title={t('reports.kpi.totalBeds')}
              value={String(overview.totalBeds)}
              subtitle={`${overview.occupiedBeds} occupied · ${overview.vacantBeds} vacant · ${overview.reservedBeds} reserved`}
              icon={BedDouble}
              accent="emerald"
            />
            <KpiMetricCard
              title={t('reports.kpi.occupancyPct')}
              value={`${overview.occupancyPercentage}%`}
              subtitle={`${overview.totalActiveTenants} ${t('reports.kpi.activeTenants')}`}
              icon={Activity}
              accent="sky"
            />
            <KpiMetricCard
              title={t('reports.kpi.monthlyRevenue')}
              value={
                overview.collectedRevenue !== null
                  ? formatCurrency(overview.collectedRevenue)
                  : 'RBAC Restricted'
              }
              subtitle={
                overview.pendingRent !== null
                  ? `${t('reports.kpi.pendingRent')}: ${formatCurrency(overview.pendingRent)}`
                  : t('reports.restrictedFinancial')
              }
              icon={IndianRupee}
              accent="violet"
            />
          </div>

          {overview.financialPermitted && (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <KpiMetricCard
                title={t('reports.kpi.accruedIncome')}
                value={formatCurrency(overview.accruedIncome ?? '0')}
                subtitle={`${overview.fromDate} → ${overview.toDate}`}
                icon={TrendingUp}
                accent="indigo"
              />
              <KpiMetricCard
                title={t('reports.kpi.totalExpenses')}
                value={formatCurrency(overview.totalExpenses ?? '0')}
                subtitle={`Paid Cash: ${formatCurrency(overview.paidExpenses ?? '0')}`}
                icon={Receipt}
                accent="rose"
              />
              <KpiMetricCard
                title={t('reports.kpi.netProfit')}
                value={formatCurrency(overview.netProfit ?? '0')}
                subtitle="Accrual NOI (Billed - Approved)"
                icon={Wallet}
                accent="emerald"
              />
              <KpiMetricCard
                title="Net Cash Flow"
                value={formatCurrency(overview.netCashBalance ?? '0')}
                subtitle="Collected - Paid Expenses"
                icon={IndianRupee}
                accent="amber"
              />
            </div>
          )}

          <div className="grid gap-6 lg:grid-cols-3">
            {overview.financialPermitted && revenue && (
              <Card className="lg:col-span-2">
                <CardHeader>
                  <CardTitle>{t('reports.charts.revenueTrend')}</CardTitle>
                  <CardDescription>
                    {overview.fromDate} — {overview.toDate}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {revenue.trend.length > 0 ? (
                    <RevenueExpenseSvgChart
                      points={revenue.trend}
                      formatCurrency={formatCurrency}
                      revenueLabel={t('reports.kpi.monthlyRevenue')}
                      expenseLabel={t('reports.kpi.totalExpenses')}
                    />
                  ) : (
                    <EmptyState
                      title={t('reports.title')}
                      description={t('reports.empty')}
                      icon={<BarChart3 className="h-6 w-6" />}
                    />
                  )}
                </CardContent>
              </Card>
            )}

            {occupancy && (
              <Card className={overview.financialPermitted ? '' : 'lg:col-span-3'}>
                <CardHeader>
                  <CardTitle>{t('reports.charts.occupancyDonut')}</CardTitle>
                  <CardDescription>
                    {occupancy.totalBeds} {t('reports.kpi.totalBeds')}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <OccupancyDonutSvg
                    occupied={occupancy.occupiedBeds}
                    vacant={occupancy.vacantBeds}
                    reserved={occupancy.reservedBeds}
                    maintenance={occupancy.maintenanceBeds}
                    occupancyPct={occupancy.occupancyPercentage}
                  />
                </CardContent>
              </Card>
            )}
          </div>
        </div>
      )}

      {/* MODULE 2: Revenue Analytics */}
      {!loading && !error && activeTab === 'revenue' && revenue && (
        <div className="space-y-6" data-testid="bi-revenue-section">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiMetricCard
              title={t('reports.kpi.monthlyRevenue')}
              value={formatCurrency(revenue.totalCollectedNet)}
              subtitle={`Prev (${revenue.previousPeriodFromDate}): ${formatCurrency(revenue.previousPeriodCollectedNet)}`}
              icon={IndianRupee}
              accent="indigo"
            />
            <KpiMetricCard
              title={t('reports.kpi.accruedIncome')}
              value={formatCurrency(revenue.totalBilledAccrued)}
              subtitle={`Other Income: ${formatCurrency(revenue.totalOtherIncome)}`}
              icon={TrendingUp}
              accent="emerald"
            />
            <KpiMetricCard
              title="Period Change"
              value={`${Number(revenue.periodChangePercentage) >= 0 ? '+' : ''}${revenue.periodChangePercentage}%`}
              subtitle={formatCurrency(revenue.periodChangeAmount)}
              icon={Activity}
              accent={Number(revenue.periodChangePercentage) >= 0 ? 'emerald' : 'rose'}
            />
            <KpiMetricCard
              title={t('reports.nav.revenue')}
              value={t(`reports.granularity.${revenue.granularity}`)}
              subtitle={`${revenue.fromDate} → ${revenue.toDate}`}
              icon={BarChart3}
              accent="sky"
            />
          </div>

          <Card>
            <CardHeader>
              <CardTitle>{t('reports.charts.revenueTrend')}</CardTitle>
              <CardDescription>{revenue.granularity.toUpperCase()}</CardDescription>
            </CardHeader>
            <CardContent>
              {revenue.trend.length > 0 ? (
                <RevenueExpenseSvgChart
                  points={revenue.trend}
                  formatCurrency={formatCurrency}
                  revenueLabel={t('reports.kpi.monthlyRevenue')}
                  expenseLabel={t('reports.kpi.totalExpenses')}
                />
              ) : (
                <EmptyState
                  title={t('reports.nav.revenue')}
                  description={t('reports.empty')}
                  icon={<TrendingUp className="h-6 w-6" />}
                />
              )}
            </CardContent>
          </Card>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>{t('reports.charts.propertyComparison')}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {revenue.byProperty.map((prop) => (
                  <div key={prop.propertyId} className="space-y-1.5">
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-medium text-ink-primary">
                        {prop.propertyName} ({prop.propertyCode})
                      </span>
                      <span className="font-semibold text-ink-primary">
                        {formatCurrency(prop.collectedNet)} ({prop.sharePercentage}%)
                      </span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-surface-subtle">
                      <div
                        className="h-full rounded-full bg-indigo-500 transition-all"
                        style={{ width: `${Math.min(100, Number(prop.sharePercentage) || 0)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Revenue by Payment Method</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {revenue.byPaymentMethod.length === 0 ? (
                  <EmptyState
                    title="Payment Methods"
                    description={t('reports.empty')}
                    icon={<CreditCard className="h-6 w-6" />}
                  />
                ) : (
                  revenue.byPaymentMethod.map((item) => (
                    <div
                      key={item.method}
                      className="flex items-center justify-between rounded-xl border border-line-subtle bg-surface-subtle/40 px-3.5 py-2.5 text-sm"
                    >
                      <div>
                        <p className="font-semibold uppercase text-ink-primary">{item.method}</p>
                        <p className="text-xs text-ink-muted">
                          {item.transactionCount} transactions
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="font-semibold text-ink-primary">
                          {formatCurrency(item.collectedAmount)}
                        </p>
                        <p className="text-xs text-ink-muted">{item.percentage}%</p>
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {/* MODULE 3: Payment Analytics */}
      {!loading && !error && activeTab === 'payments' && payments && (
        <div className="space-y-6" data-testid="bi-payments-section">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiMetricCard
              title={t('reports.kpi.monthlyRevenue')}
              value={formatCurrency(payments.totalCollected)}
              subtitle={`${t('reports.kpi.collectionPct')}: ${payments.collectionPercentage}%`}
              icon={CreditCard}
              accent="emerald"
            />
            <KpiMetricCard
              title={t('reports.kpi.pendingRent')}
              value={formatCurrency(payments.pendingPaymentsAmount)}
              subtitle={`${t('reports.kpi.overduePayments')}: ${formatCurrency(payments.overduePaymentsAmount)}`}
              icon={Receipt}
              accent="rose"
            />
            <KpiMetricCard
              title={t('reports.kpi.partialPayments')}
              value={formatCurrency(payments.partialPaymentsAmount)}
              subtitle={`${t('reports.kpi.advancePayments')}: ${formatCurrency(payments.advancePaymentsAmount)}`}
              icon={Wallet}
              accent="amber"
            />
            <KpiMetricCard
              title={t('reports.kpi.refunds')}
              value={formatCurrency(payments.refundsTotal)}
              subtitle={`${payments.fromDate} → ${payments.toDate}`}
              icon={IndianRupee}
              accent="violet"
            />
          </div>

          <Card>
            <CardHeader>
              <CardTitle>{t('reports.charts.paymentStatus')}</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {payments.statusBreakdown.map((item) => (
                <div
                  key={item.status}
                  className="rounded-xl border border-line-subtle bg-surface-subtle/40 p-3.5"
                >
                  <div className="flex items-center justify-between">
                    <Badge variant={getStatusBadgeVariant(item.status)}>{item.status}</Badge>
                    <span className="text-xs font-medium text-ink-muted">{item.count}</span>
                  </div>
                  <p className="mt-2 text-lg font-bold text-ink-primary">
                    {formatCurrency(item.amount)}
                  </p>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Tenant Payment Ledger</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {payments.tenantReports.length === 0 ? (
                <EmptyState
                  title="Tenant Payments"
                  description={t('reports.empty')}
                  icon={<CreditCard className="h-6 w-6" />}
                />
              ) : (
                <Table
                  caption="Tenant Payment Reports"
                  rowKey={(row) => row.tenantId}
                  rows={payments.tenantReports}
                  columns={[
                    {
                      key: 'tenant',
                      header: 'Tenant',
                      render: (r) => (
                        <div>
                          <p className="font-semibold text-ink-primary">{r.fullName}</p>
                          <p className="text-xs text-ink-muted">{r.tenantCode}</p>
                        </div>
                      ),
                    },
                    { key: 'property', header: 'Property', render: (r) => r.propertyName ?? '—' },
                    {
                      key: 'billed',
                      header: 'Billed',
                      align: 'right',
                      render: (r) => formatCurrency(r.billedAmount),
                    },
                    {
                      key: 'paid',
                      header: 'Paid',
                      align: 'right',
                      render: (r) => formatCurrency(r.paidAmount),
                    },
                    {
                      key: 'pending',
                      header: 'Pending',
                      align: 'right',
                      render: (r) => formatCurrency(r.pendingAmount),
                    },
                    {
                      key: 'pct',
                      header: 'Collection %',
                      align: 'right',
                      render: (r) => `${r.collectionPercentage}%`,
                    },
                  ]}
                />
              )}
              <Pagination
                currentPage={payments.page}
                totalPages={payments.totalPages}
                onPageChange={setPage}
                previousLabel={t('common.previous')}
                nextLabel={t('common.next')}
                summaryText={t('common.pageOf', {
                  current: payments.page,
                  total: payments.totalPages,
                })}
              />
            </CardContent>
          </Card>
        </div>
      )}

      {/* MODULE 4: Occupancy Analytics */}
      {!loading && !error && activeTab === 'occupancy' && occupancy && (
        <div className="space-y-6" data-testid="bi-occupancy-section">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiMetricCard
              title={t('reports.kpi.totalBeds')}
              value={String(occupancy.totalBeds)}
              subtitle={`${occupancy.totalRooms} ${t('reports.kpi.totalRooms')}`}
              icon={BedDouble}
              accent="indigo"
            />
            <KpiMetricCard
              title={t('reports.kpi.occupiedBeds')}
              value={String(occupancy.occupiedBeds)}
              subtitle={`${occupancy.occupancyPercentage}%`}
              icon={Activity}
              accent="emerald"
            />
            <KpiMetricCard
              title={t('reports.kpi.vacantBeds')}
              value={String(occupancy.vacantBeds)}
              subtitle={`Available: ${occupancy.totalAvailableBeds}`}
              icon={Building2}
              accent="sky"
            />
            <KpiMetricCard
              title={t('reports.kpi.reservedBeds')}
              value={String(occupancy.reservedBeds)}
              subtitle={`Maintenance: ${occupancy.maintenanceBeds}`}
              icon={BedDouble}
              accent="amber"
            />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>{t('reports.charts.occupancyDonut')}</CardTitle>
              </CardHeader>
              <CardContent>
                <OccupancyDonutSvg
                  occupied={occupancy.occupiedBeds}
                  vacant={occupancy.vacantBeds}
                  reserved={occupancy.reservedBeds}
                  maintenance={occupancy.maintenanceBeds}
                  occupancyPct={occupancy.occupancyPercentage}
                />
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Property Occupancy Breakdown</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {occupancy.byProperty.map((prop) => (
                  <div key={prop.propertyId} className="space-y-1.5">
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-medium text-ink-primary">
                        {prop.propertyName} ({prop.occupiedBeds}/{prop.totalBeds})
                      </span>
                      <span className="font-semibold text-ink-primary">
                        {prop.occupancyPercentage}%
                      </span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-surface-subtle">
                      <div
                        className="h-full rounded-full bg-emerald-500 transition-all"
                        style={{
                          width: `${Math.min(100, Number(prop.occupancyPercentage) || 0)}%`,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Room-Wise Occupancy</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {occupancy.byRoom.length === 0 ? (
                <EmptyState
                  title="Room Occupancy"
                  description={t('reports.empty')}
                  icon={<BedDouble className="h-6 w-6" />}
                />
              ) : (
                <Table
                  caption="Room Occupancy"
                  rowKey={(r) => r.roomId}
                  rows={occupancy.byRoom}
                  columns={[
                    {
                      key: 'room',
                      header: 'Room',
                      render: (r) => `${r.roomNumber} (${r.roomType})`,
                    },
                    {
                      key: 'location',
                      header: 'Property / Building',
                      render: (r) => `${r.propertyName} · ${r.buildingName} (${r.floorName})`,
                    },
                    {
                      key: 'beds',
                      header: 'Occupied / Total',
                      align: 'right',
                      render: (r) => `${r.occupiedBeds} / ${r.totalBeds}`,
                    },
                    {
                      key: 'vacant',
                      header: 'Vacant',
                      align: 'right',
                      render: (r) => String(r.vacantBeds),
                    },
                    {
                      key: 'pct',
                      header: 'Rate',
                      align: 'right',
                      render: (r) => `${r.occupancyPercentage}%`,
                    },
                  ]}
                />
              )}
              <Pagination
                currentPage={occupancy.page}
                totalPages={occupancy.totalPages}
                onPageChange={setPage}
                previousLabel={t('common.previous')}
                nextLabel={t('common.next')}
                summaryText={t('common.pageOf', {
                  current: occupancy.page,
                  total: occupancy.totalPages,
                })}
              />
            </CardContent>
          </Card>
        </div>
      )}

      {/* MODULE 5: Expense Analytics */}
      {!loading && !error && activeTab === 'expenses' && expenses && (
        <div className="space-y-6" data-testid="bi-expenses-section">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <KpiMetricCard
              title={t('reports.kpi.totalExpenses')}
              value={formatCurrency(expenses.totalExpensesApproved)}
              subtitle={`Paid Cash: ${formatCurrency(expenses.totalExpensesPaid)}`}
              icon={Receipt}
              accent="rose"
            />
            <KpiMetricCard
              title="Payable Balance"
              value={formatCurrency(expenses.totalExpensesPayable)}
              subtitle="Approved but unpaid"
              icon={Wallet}
              accent="amber"
            />
            <KpiMetricCard
              title={t('reports.expense.electricity')}
              value={formatCurrency(expenses.electricityExpenses)}
              subtitle={`${t('reports.expense.water')}: ${formatCurrency(expenses.waterExpenses)} · ${t('reports.expense.food')}: ${formatCurrency(expenses.foodExpenses)}`}
              icon={PieChart}
              accent="indigo"
            />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>{t('reports.charts.expenseBreakdown')}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {[
                  {
                    label: t('reports.expense.electricity'),
                    val: expenses.electricityExpenses,
                    color: 'bg-amber-500',
                  },
                  {
                    label: t('reports.expense.water'),
                    val: expenses.waterExpenses,
                    color: 'bg-sky-500',
                  },
                  {
                    label: t('reports.expense.maintenance'),
                    val: expenses.maintenanceExpenses,
                    color: 'bg-rose-500',
                  },
                  {
                    label: t('reports.expense.food'),
                    val: expenses.foodExpenses,
                    color: 'bg-emerald-500',
                  },
                  {
                    label: t('reports.expense.staff'),
                    val: expenses.staffExpenses,
                    color: 'bg-violet-500',
                  },
                  {
                    label: t('reports.expense.other'),
                    val: expenses.otherExpenses,
                    color: 'bg-slate-500',
                  },
                ].map((group) => {
                  const totalP = Math.max(1, parsePaiseForChart(expenses.totalExpensesApproved));
                  const pct = Math.min(
                    100,
                    Math.round((parsePaiseForChart(group.val) / totalP) * 100),
                  );
                  return (
                    <div key={group.label} className="space-y-1.5">
                      <div className="flex items-center justify-between text-sm">
                        <span className="font-medium text-ink-primary">{group.label}</span>
                        <span className="font-semibold text-ink-primary">
                          {formatCurrency(group.val)} ({pct}%)
                        </span>
                      </div>
                      <div className="h-2.5 w-full overflow-hidden rounded-full bg-surface-subtle">
                        <div
                          className={`h-full rounded-full ${group.color}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Category Details</CardTitle>
              </CardHeader>
              <CardContent>
                {expenses.byCategory.length === 0 ? (
                  <EmptyState
                    title={t('reports.nav.expenses')}
                    description={t('reports.empty')}
                    icon={<Receipt className="h-6 w-6" />}
                  />
                ) : (
                  <Table
                    caption="Expense Categories"
                    rowKey={(r) => r.categoryId}
                    rows={expenses.byCategory}
                    columns={[
                      { key: 'cat', header: 'Category', render: (r) => r.categoryName },
                      {
                        key: 'approved',
                        header: 'Approved',
                        align: 'right',
                        render: (r) => formatCurrency(r.approvedAmount),
                      },
                      {
                        key: 'paid',
                        header: 'Paid',
                        align: 'right',
                        render: (r) => formatCurrency(r.paidAmount),
                      },
                      {
                        key: 'pct',
                        header: '%',
                        align: 'right',
                        render: (r) => `${r.percentage}%`,
                      },
                    ]}
                  />
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {/* MODULE 6: Financial Reports (P&L, Property Profitability, Outstanding Receivables) */}
      {!loading && !error && activeTab === 'financial' && financial && (
        <div className="space-y-6" data-testid="bi-financial-section">
          <Card className="border-indigo-500/20 bg-indigo-500/5">
            <CardContent className="py-3 text-xs font-medium text-ink-secondary">
              {financial.methodologyNote}
            </CardContent>
          </Card>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiMetricCard
              title="Collected Income (Cash)"
              value={formatCurrency(financial.incomeSummary.totalCollectedIncome)}
              subtitle={`Rent: ${formatCurrency(financial.incomeSummary.collectedRentNet)}`}
              icon={IndianRupee}
              accent="emerald"
            />
            <KpiMetricCard
              title={t('reports.kpi.accruedIncome')}
              value={formatCurrency(financial.incomeSummary.totalAccruedIncome)}
              subtitle={`Pending: ${formatCurrency(financial.incomeSummary.pendingOutstandingRent)}`}
              icon={TrendingUp}
              accent="indigo"
            />
            <KpiMetricCard
              title="Net Operating Income (Accrual)"
              value={formatCurrency(financial.netOperatingIncome)}
              subtitle={`Approved Exp: ${formatCurrency(financial.expenseSummary.approvedExpensesTotal)}`}
              icon={Wallet}
              accent="violet"
            />
            <KpiMetricCard
              title="Cash Operating Surplus"
              value={formatCurrency(financial.cashOperatingSurplus)}
              subtitle={`Paid Cash Exp: ${formatCurrency(financial.expenseSummary.paidExpensesCash)}`}
              icon={IndianRupee}
              accent="amber"
            />
          </div>

          <Card>
            <CardHeader>
              <CardTitle>{t('reports.charts.propertyComparison')}</CardTitle>
            </CardHeader>
            <CardContent>
              {financial.propertyProfitability.length === 0 ? (
                <EmptyState
                  title="Property Profitability"
                  description={t('reports.empty')}
                  icon={<Building2 className="h-6 w-6" />}
                />
              ) : (
                <Table
                  caption="Property Profitability"
                  rowKey={(r) => r.propertyId}
                  rows={financial.propertyProfitability}
                  columns={[
                    {
                      key: 'prop',
                      header: 'Property',
                      render: (r) => `${r.propertyName} (${r.propertyCode})`,
                    },
                    {
                      key: 'collected',
                      header: 'Collected',
                      align: 'right',
                      render: (r) => formatCurrency(r.collectedRevenue),
                    },
                    {
                      key: 'accrued',
                      header: 'Accrued',
                      align: 'right',
                      render: (r) => formatCurrency(r.accruedIncome),
                    },
                    {
                      key: 'exp',
                      header: 'Approved Exp',
                      align: 'right',
                      render: (r) => formatCurrency(r.approvedExpenses),
                    },
                    {
                      key: 'noi',
                      header: 'Net Operating Income',
                      align: 'right',
                      render: (r) => formatCurrency(r.netOperatingIncome),
                    },
                    {
                      key: 'pending',
                      header: 'Outstanding',
                      align: 'right',
                      render: (r) => formatCurrency(r.outstandingRent),
                    },
                  ]}
                />
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Outstanding Rent Receivables</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {financial.outstandingRentItems.length === 0 ? (
                <EmptyState
                  title="Outstanding Rent"
                  description={t('reports.empty')}
                  icon={<Receipt className="h-6 w-6" />}
                />
              ) : (
                <Table
                  caption="Outstanding Invoices"
                  rowKey={(r) => r.invoiceId}
                  rows={financial.outstandingRentItems}
                  columns={[
                    { key: 'inv', header: 'Invoice #', render: (r) => r.invoiceNumber },
                    {
                      key: 'tenant',
                      header: 'Tenant',
                      render: (r) => `${r.tenantName} (${r.tenantCode})`,
                    },
                    { key: 'prop', header: 'Property', render: (r) => r.propertyName },
                    { key: 'due', header: 'Due Date', render: (r) => r.dueDate },
                    {
                      key: 'status',
                      header: t('common.status'),
                      render: (r) => (
                        <Badge variant={getStatusBadgeVariant(r.status)}>{r.status}</Badge>
                      ),
                    },
                    {
                      key: 'bal',
                      header: 'Balance Due',
                      align: 'right',
                      render: (r) => formatCurrency(r.balanceDue),
                    },
                  ]}
                />
              )}
              <Pagination
                currentPage={financial.page}
                totalPages={financial.totalPages}
                onPageChange={setPage}
                previousLabel={t('common.previous')}
                nextLabel={t('common.next')}
                summaryText={t('common.pageOf', {
                  current: financial.page,
                  total: financial.totalPages,
                })}
              />
            </CardContent>
          </Card>
        </div>
      )}

      {/* MODULE 7: Tenant Reports */}
      {!loading && !error && activeTab === 'tenants' && tenants && (
        <div className="space-y-6" data-testid="bi-tenants-section">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiMetricCard
              title="Total Tenants"
              value={String(tenants.totalTenants)}
              subtitle={`Active: ${tenants.activeTenants} · Inactive: ${tenants.inactiveTenants}`}
              icon={Users}
              accent="indigo"
            />
            <KpiMetricCard
              title="New Registrations"
              value={String(tenants.newRegistrationsCount)}
              subtitle={`Pending KYC: ${tenants.pendingTenants}`}
              icon={UserCheck}
              accent="sky"
            />
            <KpiMetricCard
              title="Check-Ins / Check-Outs"
              value={`${tenants.checkInsCount} / ${tenants.checkOutsCount}`}
              subtitle={`${tenants.fromDate} → ${tenants.toDate}`}
              icon={Activity}
              accent="emerald"
            />
            <KpiMetricCard
              title="Outstanding Balance"
              value={
                tenants.totalOutstandingBalance !== null
                  ? formatCurrency(tenants.totalOutstandingBalance)
                  : 'RBAC Restricted'
              }
              subtitle={t('reports.nav.tenants')}
              icon={IndianRupee}
              accent="rose"
            />
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Tenant BI Directory</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {tenants.tenants.length === 0 ? (
                <EmptyState
                  title={t('reports.nav.tenants')}
                  description={t('reports.empty')}
                  icon={<Users className="h-6 w-6" />}
                />
              ) : (
                <Table
                  caption="Tenant BI Report"
                  rowKey={(r) => r.tenantId}
                  rows={tenants.tenants}
                  columns={[
                    {
                      key: 'tenant',
                      header: 'Tenant',
                      render: (r) => (
                        <div>
                          <p className="font-semibold text-ink-primary">{r.fullName}</p>
                          <p className="text-xs text-ink-muted">
                            {r.tenantCode} · {r.phoneNumber}
                          </p>
                        </div>
                      ),
                    },
                    { key: 'prop', header: 'Property', render: (r) => r.propertyName ?? '—' },
                    {
                      key: 'status',
                      header: t('common.status'),
                      render: (r) => (
                        <Badge variant={getStatusBadgeVariant(r.status)}>{r.status}</Badge>
                      ),
                    },
                    {
                      key: 'checkin',
                      header: 'Last Check-in',
                      render: (r) => (r.lastCheckInAt ? r.lastCheckInAt.slice(0, 10) : '—'),
                    },
                    {
                      key: 'bal',
                      header: 'Balance',
                      align: 'right',
                      render: (r) =>
                        tenants.totalOutstandingBalance !== null
                          ? formatCurrency(r.outstandingBalance)
                          : 'Restricted',
                    },
                  ]}
                />
              )}
              <Pagination
                currentPage={tenants.page}
                totalPages={tenants.totalPages}
                onPageChange={setPage}
                previousLabel={t('common.previous')}
                nextLabel={t('common.next')}
                summaryText={t('common.pageOf', {
                  current: tenants.page,
                  total: tenants.totalPages,
                })}
              />
            </CardContent>
          </Card>
        </div>
      )}

      {/* MODULE 8: Staff Reports */}
      {!loading && !error && activeTab === 'staff' && staff && (
        <div className="space-y-6" data-testid="bi-staff-section">
          {!staff.payrollPermitted && (
            <Card className="border-amber-500/30 bg-amber-500/10">
              <CardContent className="flex items-center gap-3 py-3 text-sm text-amber-800 dark:text-amber-200">
                <Lock className="h-4 w-4 shrink-0" />
                <span>
                  Payroll & salary payout figures require `staff.payroll.view` RBAC access.
                </span>
              </CardContent>
            </Card>
          )}

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiMetricCard
              title="Total Employees"
              value={String(staff.totalEmployees)}
              subtitle={`Active: ${staff.activeEmployees} · On Leave: ${staff.onLeaveEmployees}`}
              icon={Users}
              accent="indigo"
            />
            <KpiMetricCard
              title="Attendance Present"
              value={String(staff.attendanceSummary.present)}
              subtitle={`Absent: ${staff.attendanceSummary.absent} · Half-Day: ${staff.attendanceSummary.halfDay}`}
              icon={UserCheck}
              accent="emerald"
            />
            <KpiMetricCard
              title="Leave Requests"
              value={`${staff.leaveSummary.approved} Approved`}
              subtitle={`Pending: ${staff.leaveSummary.pending} · Days: ${staff.leaveSummary.totalApprovedDays}`}
              icon={Activity}
              accent="amber"
            />
            <KpiMetricCard
              title="Payroll Disbursed"
              value={
                staff.payrollPermitted && staff.salaryPaymentSummary.totalDisbursed !== null
                  ? formatCurrency(staff.salaryPaymentSummary.totalDisbursed)
                  : 'RBAC Restricted'
              }
              subtitle={
                staff.payrollPermitted && staff.payrollSummary.pendingTotal !== null
                  ? `Pending Payroll: ${formatCurrency(staff.payrollSummary.pendingTotal)}`
                  : 'Attendance & leave reports active'
              }
              icon={Wallet}
              accent="violet"
            />
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Staff Attendance, Leave & Payroll Summary</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {staff.employees.length === 0 ? (
                <EmptyState
                  title={t('reports.nav.staff')}
                  description={t('reports.empty')}
                  icon={<UserCheck className="h-6 w-6" />}
                />
              ) : (
                <Table
                  caption="Staff BI Report"
                  rowKey={(r) => r.staffId}
                  rows={staff.employees}
                  columns={[
                    {
                      key: 'emp',
                      header: 'Employee',
                      render: (r) => (
                        <div>
                          <p className="font-semibold text-ink-primary">{r.fullName}</p>
                          <p className="text-xs text-ink-muted">
                            {r.staffCode} · {r.designation}
                          </p>
                        </div>
                      ),
                    },
                    { key: 'prop', header: 'Property', render: (r) => r.propertyName ?? '—' },
                    {
                      key: 'att',
                      header: 'P / A / HD',
                      render: (r) => `${r.presentDays} / ${r.absentDays} / ${r.halfDays}`,
                    },
                    {
                      key: 'leave',
                      header: 'Leave Days',
                      align: 'right',
                      render: (r) => String(r.leaveDaysTaken),
                    },
                    {
                      key: 'pay',
                      header: 'Net Payable',
                      align: 'right',
                      render: (r) =>
                        staff.payrollPermitted && r.payrollNetPayable !== null
                          ? formatCurrency(r.payrollNetPayable)
                          : 'Restricted',
                    },
                  ]}
                />
              )}
              <Pagination
                currentPage={staff.page}
                totalPages={staff.totalPages}
                onPageChange={setPage}
                previousLabel={t('common.previous')}
                nextLabel={t('common.next')}
                summaryText={t('common.pageOf', {
                  current: staff.page,
                  total: staff.totalPages,
                })}
              />
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}

function KpiMetricCard({
  title,
  value,
  subtitle,
  icon: Icon,
  accent,
}: {
  title: string;
  value: string;
  subtitle: string;
  icon: typeof Building2;
  accent: 'indigo' | 'emerald' | 'sky' | 'violet' | 'rose' | 'amber';
}) {
  const accentMap = {
    indigo: 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-300',
    emerald: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-300',
    sky: 'bg-sky-500/10 text-sky-600 dark:text-sky-300',
    violet: 'bg-violet-500/10 text-violet-600 dark:text-violet-300',
    rose: 'bg-rose-500/10 text-rose-600 dark:text-rose-300',
    amber: 'bg-amber-500/10 text-amber-600 dark:text-amber-300',
  } as const;

  return (
    <Card>
      <CardContent className="flex items-start justify-between gap-3 pt-5">
        <div className="min-w-0 space-y-1">
          <p className="truncate text-xs font-semibold uppercase tracking-wider text-ink-muted">
            {title}
          </p>
          <p className="truncate text-xl font-bold text-ink-primary">{value}</p>
          <p className="truncate text-xs text-ink-secondary">{subtitle}</p>
        </div>
        <div className={`rounded-xl p-2.5 ${accentMap[accent]}`}>
          <Icon className="h-5 w-5" aria-hidden="true" />
        </div>
      </CardContent>
    </Card>
  );
}
