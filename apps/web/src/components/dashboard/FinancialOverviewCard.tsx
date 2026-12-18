import type { DashboardFinancialSummary } from '@roomorah/shared-types';
import { IndianRupee, Lock, Settings2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useLocale } from '../../contexts/LocaleContext';
import {
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  buttonClassName,
} from '../ui';

export function FinancialOverviewCard({ summary }: { summary: DashboardFinancialSummary }) {
  const { hasPermission } = useAuth();
  const { t, localizedPath, formatCurrency } = useLocale();

  if (!summary.permitted) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Lock className="h-5 w-5 text-ink-muted" aria-hidden="true" />
            <span>{t('dashboard.financial.restrictedTitle')}</span>
          </CardTitle>
          <CardDescription>{t('dashboard.financial.restrictedDesc')}</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  const liveExpenseMetrics = summary.expenseModuleAvailable
    ? [
        {
          key: 'dashboard.financial.expenseTotal',
          value: formatCurrency(Number(summary.monthlyExpenseTotal ?? 0)),
        },
        {
          key: 'dashboard.financial.netBalance',
          value: formatCurrency(Number(summary.netOperatingBalance ?? 0)),
        },
      ]
    : [];

  const futureMetrics = summary.expenseModuleAvailable
    ? []
    : ([
        { key: 'dashboard.financial.expenseTotal', phase: 10 },
        { key: 'dashboard.financial.netBalance', phase: 10 },
      ] as const);

  const liveRentMetrics = summary.rentModuleAvailable
    ? [
        {
          key: 'dashboard.financial.expectedRent',
          value: formatCurrency(Number(summary.expectedMonthlyRent ?? 0)),
        },
        {
          key: 'dashboard.financial.collectedRent',
          value: formatCurrency(Number(summary.totalCollectedRent ?? 0)),
        },
        {
          key: 'dashboard.financial.outstandingRent',
          value: formatCurrency(Number(summary.outstandingRent ?? 0)),
        },
        {
          key: 'dashboard.financial.overdueRent',
          value: formatCurrency(Number(summary.overdueRent ?? 0)),
        },
        {
          key: 'dashboard.financial.partialPayments',
          value: formatCurrency(Number(summary.partialPayments ?? 0)),
        },
        {
          key: 'dashboard.financial.collectionPct',
          value: `${summary.collectionPercentage ?? '0.0'}%`,
        },
      ]
    : [
        { key: 'dashboard.financial.expectedRent', value: null },
        { key: 'dashboard.financial.collectedRent', value: null },
        { key: 'dashboard.financial.outstandingRent', value: null },
        { key: 'dashboard.financial.overdueRent', value: null },
        { key: 'dashboard.financial.partialPayments', value: null },
        { key: 'dashboard.financial.collectionPct', value: null },
      ];

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle className="flex items-center gap-2">
            <IndianRupee className="h-5 w-5 text-emerald-600" aria-hidden="true" />
            <span>{t('dashboard.financial.title')}</span>
          </CardTitle>
          <CardDescription>{t('dashboard.financial.subtitle')}</CardDescription>
        </div>
        {hasPermission('organization_preferences.manage') && (
          <Link
            to={localizedPath('/app/preferences')}
            className={buttonClassName({ variant: 'outline', size: 'sm' })}
          >
            <Settings2 className="h-4 w-4" aria-hidden="true" />
            <span>{t('dashboard.quickActions.editPrefs')}</span>
          </Link>
        )}
      </CardHeader>

      <CardContent className="space-y-5">
        <div className="rounded-xl border border-line-subtle bg-surface-subtle/40 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
            {t('dashboard.financial.configuredDefaults')}
          </p>
          {summary.billingFrequency ? (
            <div className="mt-3 grid gap-3 sm:grid-cols-4">
              <div>
                <p className="text-xs text-ink-muted">{t('prefs.rentDueDay')}</p>
                <p className="mt-0.5 text-sm font-semibold text-ink-primary">
                  {summary.rentDueDay} ({t('prefs.billingMonthly')})
                </p>
              </div>
              <div>
                <p className="text-xs text-ink-muted">{t('prefs.gracePeriod')}</p>
                <p className="mt-0.5 text-sm font-semibold text-ink-primary">
                  {summary.gracePeriodDays}
                </p>
              </div>
              <div>
                <p className="text-xs text-ink-muted">{t('prefs.lateFeeValue')}</p>
                <p className="mt-0.5 text-sm font-semibold text-ink-primary">
                  {summary.lateFeeType === 'percentage'
                    ? `${summary.lateFeeValue}%`
                    : summary.lateFeeType === 'fixed'
                      ? formatCurrency(Number(summary.lateFeeValue ?? 0))
                      : t('prefs.lateFee.none')}
                </p>
              </div>
              <div>
                <p className="text-xs text-ink-muted">{t('prefs.securityDeposit')}</p>
                <p className="mt-0.5 text-sm font-semibold text-ink-primary">
                  {formatCurrency(Number(summary.defaultSecurityDeposit ?? 0))}
                </p>
              </div>
            </div>
          ) : (
            <p className="mt-2 text-sm text-ink-secondary">{t('prefs.subtitle')}</p>
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {liveRentMetrics.map((metric) => (
            <div
              key={metric.key}
              className="rounded-xl border border-line-subtle bg-surface-card p-3.5"
            >
              <p className="text-xs font-medium text-ink-muted">
                {t(metric.key as Parameters<typeof t>[0])}
              </p>
              <div className="mt-2">
                {metric.value !== null ? (
                  <p className="text-lg font-bold text-ink-primary">{metric.value}</p>
                ) : (
                  <Badge variant="neutral">{t('dashboard.kpi.pendingPhase', { phase: 8 })}</Badge>
                )}
              </div>
            </div>
          ))}
          {liveExpenseMetrics.map((metric) => (
            <div
              key={metric.key}
              className="rounded-xl border border-line-subtle bg-surface-card p-3.5"
            >
              <p className="text-xs font-medium text-ink-muted">
                {t(metric.key as Parameters<typeof t>[0])}
              </p>
              <div className="mt-2">
                <p className="text-lg font-bold text-ink-primary">{metric.value}</p>
              </div>
            </div>
          ))}
          {futureMetrics.map((metric) => (
            <div
              key={metric.key}
              className="rounded-xl border border-dashed border-line-strong bg-surface-card p-3.5"
            >
              <p className="text-xs font-medium text-ink-muted">
                {t(metric.key as Parameters<typeof t>[0])}
              </p>
              <div className="mt-2">
                <Badge variant="neutral">
                  {t('dashboard.kpi.pendingPhase', { phase: metric.phase })}
                </Badge>
              </div>
            </div>
          ))}
        </div>

        <div className="grid gap-3 text-xs text-ink-secondary sm:grid-cols-2">
          <div className="flex items-center justify-between rounded-xl border border-line-subtle bg-surface-subtle/30 p-3">
            <span>{t('payments.title')}</span>
            {hasPermission('payments.view') && (
              <Link
                to={localizedPath('/app/payments')}
                className="font-semibold text-brand-600 hover:underline"
              >
                {t('payments.nav.dashboard')} →
              </Link>
            )}
          </div>
          <div className="flex items-center justify-between rounded-xl border border-line-subtle bg-surface-subtle/30 p-3">
            <span>{t('expenses.title')}</span>
            {hasPermission('expenses.view') && (
              <Link
                to={localizedPath('/app/expenses')}
                className="font-semibold text-brand-600 hover:underline"
              >
                {t('expenses.nav.dashboard')} →
              </Link>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
