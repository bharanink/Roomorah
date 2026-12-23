import type {
  AccountingSummaryReportData,
  DashboardPeriod,
  DashboardPropertyDistributionData,
  DashboardPropertyOverviewItem,
  KpiCardItem,
} from '@roomorah/shared-types';
import { BarChart3, Lock, PieChart, TrendingUp } from 'lucide-react';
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
  Table,
  type TableColumn,
} from '../ui';

const PERIODS: readonly DashboardPeriod[] = ['7d', '30d', '3m', '6m', '12m', 'custom'];

function DistributionBars({
  title,
  items,
  labelResolver,
  accentClass,
}: {
  title: string;
  items: readonly { label: string; count: number; percentage: number }[];
  labelResolver?: (key: string) => string;
  accentClass: string;
}) {
  const safeItems = Array.isArray(items) ? items : [];
  return (
    <div className="space-y-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">{title}</p>
      <div className="space-y-2.5">
        {safeItems.map((item) => (
          <div key={item.label} className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-ink-primary">
                {labelResolver ? labelResolver(item.label) : item.label}
              </span>
              <span className="text-ink-secondary">
                {item.count} ({item.percentage}%)
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-surface-subtle">
              <div
                className={`h-full rounded-full ${accentClass} transition-all duration-300`}
                style={{ width: `${Math.max(4, Math.min(100, item.percentage))}%` }}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function AnalyticsCharts({
  distribution,
  properties,
  kpis = [],
  period,
  onPeriodChange,
  fromDate,
  toDate,
  onDateChange,
  dateError,
  financialPermitted,
  accountingSummary,
}: {
  distribution: DashboardPropertyDistributionData;
  properties: readonly DashboardPropertyOverviewItem[];
  kpis?: readonly KpiCardItem[];
  period: DashboardPeriod;
  onPeriodChange: (period: DashboardPeriod) => void;
  fromDate: string;
  toDate: string;
  onDateChange: (nextFrom: string, nextTo: string) => void;
  dateError?: string | null;
  financialPermitted: boolean;
  accountingSummary?: AccountingSummaryReportData | null;
}) {
  const { t, formatCurrency } = useLocale();
  const occupiedKpi = kpis.find((k) => k.key === 'occupied_beds' && k.availability === 'available');
  const vacantKpi = kpis.find((k) => k.key === 'vacant_beds' && k.availability === 'available');
  const rateKpi = kpis.find(
    (k) => k.key === 'occupancy_percentage' && k.availability === 'available',
  );
  const expectedRentKpi = kpis.find(
    (k) => k.key === 'monthly_expected_rent' && k.availability === 'available',
  );
  const collectedRentKpi = kpis.find(
    (k) => k.key === 'rent_collected' && k.availability === 'available',
  );
  const collectionPctKpi = kpis.find(
    (k) => k.key === 'collection_percentage' && k.availability === 'available',
  );
  const hasLiveRentComparison = financialPermitted && Boolean(expectedRentKpi && collectedRentKpi);
  const totalBedsKpi = kpis.find((k) => k.key === 'total_beds' && k.availability === 'available');
  const hasLiveOccupancy = Boolean(rateKpi && totalBedsKpi);

  const periodOptions = PERIODS.map((p) => ({
    value: p,
    label: t(`dashboard.period.${p}` as Parameters<typeof t>[0]),
  }));

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <BarChart3
                className="h-5 w-5 text-brand-600 dark:text-brand-400"
                aria-hidden="true"
              />
              <span>{t('dashboard.analytics.title')}</span>
            </CardTitle>
            <CardDescription>{t('dashboard.analytics.propertyDistTitle')}</CardDescription>
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <div className="w-44">
              <Select
                aria-label={t('dashboard.period.30d')}
                options={periodOptions}
                value={period}
                onChange={(e) => onPeriodChange(e.target.value as DashboardPeriod)}
              />
            </div>
            {period === 'custom' && (
              <>
                <Input
                  type="date"
                  label={t('dashboard.period.from')}
                  value={fromDate}
                  onChange={(e) => onDateChange(e.target.value, toDate)}
                />
                <Input
                  type="date"
                  label={t('dashboard.period.to')}
                  value={toDate}
                  error={dateError ?? undefined}
                  onChange={(e) => onDateChange(fromDate, e.target.value)}
                />
              </>
            )}
          </div>
        </CardHeader>

        <CardContent className="space-y-6">
          {distribution.totalProperties === 0 ? (
            <EmptyState
              title={t('properties.emptyTitle')}
              description={t('properties.emptyDesc')}
            />
          ) : (
            <div
              role="img"
              aria-label={t('dashboard.analytics.propertyDistTitle')}
              className="grid gap-6 md:grid-cols-3"
            >
              <DistributionBars
                title={t('dashboard.analytics.byStatus')}
                items={distribution.byStatus.map((s) => ({
                  label: s.key,
                  count: s.count,
                  percentage: s.percentage,
                }))}
                labelResolver={(key) => t(`properties.status.${key}` as Parameters<typeof t>[0])}
                accentClass="bg-brand-600 dark:bg-brand-500"
              />
              <DistributionBars
                title={t('dashboard.analytics.byCategory')}
                items={distribution.byAccommodationType.map((c) => ({
                  label: c.key,
                  count: c.count,
                  percentage: c.percentage,
                }))}
                labelResolver={(key) =>
                  t(`properties.accommodation.${key}` as Parameters<typeof t>[0])
                }
                accentClass="bg-tealAccent-600 dark:bg-tealAccent-500"
              />
              <DistributionBars
                title={t('dashboard.analytics.byCity')}
                items={distribution.byCity.map((c) => ({
                  label: c.city,
                  count: c.count,
                  percentage: c.percentage,
                }))}
                accentClass="bg-indigo-500"
              />
            </div>
          )}

          <div className="grid gap-4 md:grid-cols-3">
            <div
              className={
                hasLiveRentComparison
                  ? 'rounded-xl border border-line-subtle bg-surface-subtle/40 p-4'
                  : 'rounded-xl border border-dashed border-line-strong bg-surface-subtle/30 p-4'
              }
            >
              <div className="flex items-center justify-between gap-2 text-sm font-semibold text-ink-primary">
                <span className="flex items-center gap-2">
                  {financialPermitted ? (
                    <TrendingUp className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                  ) : (
                    <Lock className="h-4 w-4 text-ink-muted" aria-hidden="true" />
                  )}
                  <span>{t('dashboard.analytics.rentComparisonTitle')}</span>
                </span>
                {hasLiveRentComparison && (
                  <Badge variant="success">{collectionPctKpi?.value ?? 0}%</Badge>
                )}
              </div>
              {hasLiveRentComparison ? (
                <div className="mt-3 space-y-2.5 text-xs text-ink-secondary">
                  <div className="h-2 w-full overflow-hidden rounded-full bg-surface-card">
                    <div
                      className="h-full rounded-full bg-emerald-600 transition-all duration-300"
                      style={{
                        width: `${Math.max(4, Math.min(100, Number(collectionPctKpi?.value ?? 0)))}%`,
                      }}
                    />
                  </div>
                  <div className="flex flex-wrap justify-between gap-2 font-medium text-ink-primary">
                    <span>
                      {t('dashboard.financial.expectedRent')}:{' '}
                      {formatCurrency(Number(expectedRentKpi?.value ?? 0))}
                    </span>
                    <span>
                      {t('dashboard.financial.collectedRent')}:{' '}
                      {formatCurrency(Number(collectedRentKpi?.value ?? 0))}
                    </span>
                  </div>
                </div>
              ) : (
                <>
                  <p className="mt-2 text-xs text-ink-secondary">
                    {financialPermitted
                      ? t('dashboard.financial.rentLedgerPending')
                      : t('dashboard.financial.restrictedDesc')}
                  </p>
                  <div className="mt-3">
                    <Badge variant="neutral">
                      {financialPermitted
                        ? t('dashboard.kpi.pendingPhase', { phase: 9 })
                        : t('dashboard.kpi.restricted')}
                    </Badge>
                  </div>
                </>
              )}
            </div>

            <div
              className={
                hasLiveOccupancy
                  ? 'rounded-xl border border-line-subtle bg-surface-subtle/40 p-4'
                  : 'rounded-xl border border-dashed border-line-strong bg-surface-subtle/30 p-4'
              }
            >
              <div className="flex items-center justify-between gap-2 text-sm font-semibold text-ink-primary">
                <span className="flex items-center gap-2">
                  <PieChart
                    className="h-4 w-4 text-brand-600 dark:text-brand-400"
                    aria-hidden="true"
                  />
                  <span>{t('dashboard.analytics.occupancyTrendTitle')}</span>
                </span>
                {hasLiveOccupancy && <Badge variant="brand">{rateKpi?.value ?? 0}%</Badge>}
              </div>
              {hasLiveOccupancy ? (
                <div className="mt-3 space-y-2.5 text-xs text-ink-secondary">
                  <p>{t('occupancy.analyticsAvailable')}</p>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-surface-card">
                    <div
                      className="h-full rounded-full bg-brand-600 transition-all duration-300 dark:bg-brand-500"
                      style={{
                        width: `${Math.max(4, Math.min(100, Number(rateKpi?.value ?? 0)))}%`,
                      }}
                    />
                  </div>
                  <div className="flex flex-wrap justify-between gap-2 font-medium text-ink-primary">
                    <span>
                      {t('occupancy.occupiedBeds')}: {occupiedKpi?.value ?? 0}
                    </span>
                    <span>
                      {t('occupancy.availableBeds')}: {vacantKpi?.value ?? 0}
                    </span>
                    <span>
                      {t('occupancy.totalBeds')}: {totalBedsKpi?.value ?? 0}
                    </span>
                  </div>
                </div>
              ) : (
                <>
                  <p className="mt-2 text-xs text-ink-secondary">
                    {t('dashboard.kpi.pendingPhase', { phase: 5 })}
                  </p>
                  <div className="mt-3">
                    <Badge variant="neutral">{t('dashboard.kpi.pendingPhase', { phase: 5 })}</Badge>
                  </div>
                </>
              )}
            </div>

            <div
              className={
                financialPermitted && accountingSummary
                  ? 'rounded-xl border border-line-subtle bg-surface-subtle/40 p-4'
                  : 'rounded-xl border border-dashed border-line-strong bg-surface-subtle/30 p-4'
              }
            >
              <div className="flex items-center justify-between gap-2 text-sm font-semibold text-ink-primary">
                <span className="flex items-center gap-2">
                  {financialPermitted ? (
                    <BarChart3 className="h-4 w-4 text-amber-600" aria-hidden="true" />
                  ) : (
                    <Lock className="h-4 w-4 text-ink-muted" aria-hidden="true" />
                  )}
                  <span>{t('dashboard.analytics.expenseTrendTitle')}</span>
                </span>
                {financialPermitted && accountingSummary && (
                  <Badge variant="brand">
                    {formatCurrency(Number(accountingSummary.thisMonthExpenses))}
                  </Badge>
                )}
              </div>
              {financialPermitted && accountingSummary ? (
                <div className="mt-3 space-y-2 text-xs text-ink-secondary">
                  <div className="flex justify-between">
                    <span>{t('expenses.kpis.paid')}</span>
                    <span className="font-semibold text-rose-600">
                      {formatCurrency(Number(accountingSummary.totalExpensesPaid))}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>{t('expenses.kpis.payable')}</span>
                    <span className="font-semibold text-amber-600">
                      {formatCurrency(Number(accountingSummary.totalExpensesPayable))}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-line-subtle pt-1.5 font-semibold text-ink-primary">
                    <span>{t('expenses.kpis.netCashBalance')}</span>
                    <span>{formatCurrency(Number(accountingSummary.netCashOperatingBalance))}</span>
                  </div>
                </div>
              ) : (
                <>
                  <p className="mt-2 text-xs text-ink-secondary">
                    {financialPermitted
                      ? t('dashboard.financial.expenseLedgerPending')
                      : t('dashboard.financial.restrictedDesc')}
                  </p>
                  <div className="mt-3">
                    <Badge variant="neutral">
                      {financialPermitted
                        ? t('dashboard.kpi.pendingPhase', { phase: 10 })
                        : t('dashboard.kpi.restricted')}
                    </Badge>
                  </div>
                </>
              )}
            </div>
          </div>

          {properties.length > 0 && (
            <div className="space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                {t('dashboard.analytics.comparisonTitle')}
              </p>
              <Table<DashboardPropertyOverviewItem>
                caption={t('dashboard.analytics.comparisonTitle')}
                rows={properties}
                rowKey={(row) => row.id}
                columns={
                  [
                    {
                      key: 'name',
                      header: t('properties.name'),
                      render: (p) => `${p.propertyName} (${p.propertyCode})`,
                    },
                    {
                      key: 'city',
                      header: t('business.city'),
                      render: (p) => p.city,
                    },
                    {
                      key: 'food',
                      header: t('propSettings.foodAvailability'),
                      render: (p) =>
                        p.settings
                          ? t(
                              `propSettings.food.${p.settings.foodAvailable}` as Parameters<
                                typeof t
                              >[0],
                            )
                          : '—',
                    },
                    {
                      key: 'wifi',
                      header: t('propSettings.wifi'),
                      render: (p) => (p.settings?.wifiAvailable ? '✓' : '—'),
                    },
                    {
                      key: 'laundry',
                      header: t('propSettings.laundry'),
                      render: (p) => (p.settings?.laundryAvailable ? '✓' : '—'),
                    },
                    {
                      key: 'parking',
                      header: t('propSettings.parking'),
                      render: (p) => (p.settings?.parkingAvailable ? '✓' : '—'),
                    },
                  ] as readonly TableColumn<DashboardPropertyOverviewItem>[]
                }
              />
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
