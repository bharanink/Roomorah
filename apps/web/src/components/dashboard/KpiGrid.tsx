import type { DashboardKpiKey, KpiCardItem } from '@roomorah/shared-types';
import {
  BedDouble,
  Building2,
  CheckCircle2,
  Clock,
  DoorClosed,
  IndianRupee,
  Lock,
  PauseCircle,
  Percent,
  TrendingUp,
  type LucideIcon,
} from 'lucide-react';
import { useLocale } from '../../contexts/LocaleContext';
import { Badge, Card, CardContent, Skeleton } from '../ui';

const KPI_ICONS: Record<DashboardKpiKey, LucideIcon> = {
  total_properties: Building2,
  active_properties: CheckCircle2,
  inactive_properties: PauseCircle,
  total_rooms: DoorClosed,
  total_beds: BedDouble,
  occupied_beds: BedDouble,
  vacant_beds: BedDouble,
  occupancy_percentage: Percent,
  monthly_expected_rent: IndianRupee,
  rent_collected: IndianRupee,
  pending_rent: Clock,
  collection_percentage: TrendingUp,
};

export function KpiGrid({
  kpis,
  loading = false,
}: {
  kpis: readonly KpiCardItem[];
  loading?: boolean;
}) {
  const { t, formatCurrency, formatNumber } = useLocale();

  if (loading) {
    return (
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 8 }).map((_, index) => (
          <Skeleton key={index} className="h-28 w-full" />
        ))}
      </div>
    );
  }

  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {kpis.map((item) => {
        const Icon = KPI_ICONS[item.key];
        const isAvailable = item.availability === 'available';
        const isRestricted = item.availability === 'restricted';

        let formattedValue = '—';
        if (isAvailable && item.value !== null) {
          if (item.unit === 'INR') {
            formattedValue = formatCurrency(Number(item.value));
          } else if (item.unit === 'percent') {
            formattedValue = `${item.value}%`;
          } else {
            formattedValue = formatNumber(Number(item.value));
          }
        }

        return (
          <Card
            key={item.key}
            className={
              isAvailable
                ? 'border-line-subtle bg-surface-card transition-shadow hover:shadow-card'
                : 'border-dashed border-line-strong bg-surface-subtle/40'
            }
          >
            <CardContent className="p-5">
              <div className="flex items-start justify-between gap-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  {t(`dashboard.kpi.${item.key}` as Parameters<typeof t>[0])}
                </p>
                <div
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
                    isAvailable
                      ? 'bg-brand-50 text-brand-600 dark:bg-brand-900/40 dark:text-brand-300'
                      : 'bg-surface-subtle text-ink-muted'
                  }`}
                >
                  {isRestricted ? (
                    <Lock className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  )}
                </div>
              </div>

              {isAvailable ? (
                <p
                  data-testid={`kpi-value-${item.key}`}
                  className="mt-3 text-3xl font-extrabold tracking-tight text-ink-primary"
                >
                  {formattedValue}
                </p>
              ) : isRestricted ? (
                <div className="mt-3">
                  <Badge variant="neutral">{t('dashboard.kpi.restricted')}</Badge>
                </div>
              ) : (
                <div className="mt-3">
                  <Badge variant="neutral">
                    {t('dashboard.kpi.pendingPhase', { phase: item.availableAfterPhase ?? 5 })}
                  </Badge>
                </div>
              )}
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
