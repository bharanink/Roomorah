import type { RoomorahApiClient } from '@roomorah/api-client';
import type {
  BiBusinessOverviewData,
  BiDatePreset,
  BiExpenseAnalyticsData,
  BiFinancialReportsData,
  BiOccupancyAnalyticsData,
  BiRevenueAnalyticsData,
  BiStaffReportsData,
  BiTenantReportsData,
} from '@roomorah/shared-types';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { MobileButton } from '../../src/components/MobileButton';
import { MobileCard } from '../../src/components/MobileCard';
import { ResponsiveScreen } from '../../src/components/ResponsiveLayout';
import { MobileErrorState, MobileLoadingState } from '../../src/components/StateView';
import { useMobileAuth } from '../../src/contexts/MobileAuthContext';
import { useMobileLocale } from '../../src/contexts/MobileLocaleContext';
import { useMobileTheme } from '../../src/contexts/MobileThemeContext';
import { mobileApiClient } from '../../src/lib/api';
import { spacing } from '../../src/theme/tokens';

const PRESETS: readonly BiDatePreset[] = [
  'today',
  'this_week',
  'this_month',
  'last_month',
  'this_year',
];

export function ReportsMobileScreen({ client = mobileApiClient }: { client?: RoomorahApiClient }) {
  const { palette } = useMobileTheme();
  const { t, formatCurrency } = useMobileLocale();
  const { hasPermission } = useMobileAuth();

  const [preset, setPreset] = useState<BiDatePreset>('this_month');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [overview, setOverview] = useState<BiBusinessOverviewData | null>(null);
  const [revenue, setRevenue] = useState<BiRevenueAnalyticsData | null>(null);
  const [occupancy, setOccupancy] = useState<BiOccupancyAnalyticsData | null>(null);
  const [expenses, setExpenses] = useState<BiExpenseAnalyticsData | null>(null);
  const [financial, setFinancial] = useState<BiFinancialReportsData | null>(null);
  const [tenants, setTenants] = useState<BiTenantReportsData | null>(null);
  const [staff, setStaff] = useState<BiStaffReportsData | null>(null);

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

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [ovRes, revRes, occRes, expRes, finRes, tenRes, stfRes] = await Promise.all([
        client.getBiBusinessOverview({ preset }),
        canFinancial
          ? client.getBiRevenueAnalytics({ preset, granularity: 'monthly' }).catch(() => null)
          : Promise.resolve(null),
        canOccupancy
          ? client.getBiOccupancyAnalytics({ preset, limit: 10 }).catch(() => null)
          : Promise.resolve(null),
        canFinancial
          ? client.getBiExpenseAnalytics({ preset }).catch(() => null)
          : Promise.resolve(null),
        canFinancial
          ? client.getBiFinancialReports({ preset, limit: 10 }).catch(() => null)
          : Promise.resolve(null),
        canTenants
          ? client.getBiTenantReports({ preset, limit: 10 }).catch(() => null)
          : Promise.resolve(null),
        canStaff
          ? client.getBiStaffReports({ preset, limit: 10 }).catch(() => null)
          : Promise.resolve(null),
      ]);
      setOverview(ovRes.data.overview);
      setRevenue(revRes ? revRes.data.revenue : null);
      setOccupancy(occRes ? occRes.data.occupancy : null);
      setExpenses(expRes ? expRes.data.expenses : null);
      setFinancial(finRes ? finRes.data.financial : null);
      setTenants(tenRes ? tenRes.data.tenants : null);
      setStaff(stfRes ? stfRes.data.staff : null);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'));
    } finally {
      setLoading(false);
    }
  }, [canFinancial, canOccupancy, canStaff, canTenants, client, preset, t]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  return (
    <ResponsiveScreen>
      <View style={styles.headerBlock}>
        <Text style={[styles.title, { color: palette.textPrimary }]}>{t('reports.title')}</Text>
        <Text style={[styles.subtitle, { color: palette.textSecondary }]}>
          {t('reports.mobile.summaryNote')}
        </Text>
      </View>

      <MobileCard style={styles.card}>
        <View style={styles.presetRow}>
          {PRESETS.map((item) => (
            <MobileButton
              key={item}
              testID={`mobile-bi-preset-${item}`}
              label={t(`reports.preset.${item}`)}
              variant={preset === item ? 'primary' : 'outline'}
              onPress={() => setPreset(item)}
            />
          ))}
        </View>
        <MobileButton
          testID="mobile-bi-refresh-btn"
          label={t('dashboard.refresh')}
          variant="outline"
          onPress={() => void loadData()}
        />
      </MobileCard>

      {loading ? <MobileLoadingState label={t('common.loading')} /> : null}
      {error ? (
        <MobileErrorState
          title={t('common.error')}
          description={error}
          retryLabel={t('common.retry')}
          onRetry={() => void loadData()}
        />
      ) : null}

      {!loading && overview ? (
        <MobileCard style={styles.card}>
          <Text style={[styles.cardTitle, { color: palette.textPrimary }]}>
            {t('reports.nav.overview')}
          </Text>
          <View style={styles.metricsRow}>
            <View style={[styles.metricTile, { backgroundColor: palette.subtle }]}>
              <Text style={[styles.metricLabel, { color: palette.textMuted }]}>
                {t('reports.kpi.occupancyPct')}
              </Text>
              <Text style={[styles.metricValue, { color: palette.textPrimary }]}>
                {overview.occupancyPercentage}%
              </Text>
              <Text style={[styles.metricSub, { color: palette.textSecondary }]}>
                {overview.occupiedBeds}/{overview.totalBeds} beds
              </Text>
            </View>
            <View style={[styles.metricTile, { backgroundColor: palette.subtle }]}>
              <Text style={[styles.metricLabel, { color: palette.textMuted }]}>
                {t('reports.kpi.activeTenants')}
              </Text>
              <Text style={[styles.metricValue, { color: palette.textPrimary }]}>
                {overview.totalActiveTenants}
              </Text>
              <Text style={[styles.metricSub, { color: palette.textSecondary }]}>
                {overview.totalProperties} {t('reports.kpi.totalProperties')}
              </Text>
            </View>
          </View>

          {overview.financialPermitted ? (
            <View style={styles.metricsRow}>
              <View style={[styles.metricTile, { backgroundColor: palette.subtle }]}>
                <Text style={[styles.metricLabel, { color: palette.textMuted }]}>
                  {t('reports.kpi.monthlyRevenue')}
                </Text>
                <Text style={[styles.metricValue, { color: palette.textPrimary }]}>
                  {formatCurrency(Number(overview.collectedRevenue ?? '0'))}
                </Text>
                <Text style={[styles.metricSub, { color: palette.textSecondary }]}>
                  {t('reports.kpi.pendingRent')}:{' '}
                  {formatCurrency(Number(overview.pendingRent ?? '0'))}
                </Text>
              </View>
              <View style={[styles.metricTile, { backgroundColor: palette.subtle }]}>
                <Text style={[styles.metricLabel, { color: palette.textMuted }]}>
                  {t('reports.kpi.netProfit')}
                </Text>
                <Text style={[styles.metricValue, { color: palette.textPrimary }]}>
                  {formatCurrency(Number(overview.netProfit ?? '0'))}
                </Text>
                <Text style={[styles.metricSub, { color: palette.textSecondary }]}>
                  {t('reports.kpi.totalExpenses')}:{' '}
                  {formatCurrency(Number(overview.totalExpenses ?? '0'))}
                </Text>
              </View>
            </View>
          ) : (
            <Text style={[styles.subtitle, { color: palette.textSecondary }]}>
              {t('reports.restrictedFinancial')}
            </Text>
          )}
        </MobileCard>
      ) : null}

      {!loading && revenue ? (
        <MobileCard style={styles.card}>
          <Text style={[styles.cardTitle, { color: palette.textPrimary }]}>
            {t('reports.nav.revenue')}
          </Text>
          {revenue.byProperty.map((prop) => (
            <View key={prop.propertyId} style={styles.rowItem}>
              <Text style={[styles.rowTitle, { color: palette.textPrimary }]}>
                {prop.propertyName} ({prop.propertyCode})
              </Text>
              <Text style={[styles.rowMeta, { color: palette.textSecondary }]}>
                {formatCurrency(Number(prop.collectedNet))} · {prop.sharePercentage}%
              </Text>
            </View>
          ))}
        </MobileCard>
      ) : null}

      {!loading && occupancy ? (
        <MobileCard style={styles.card}>
          <Text style={[styles.cardTitle, { color: palette.textPrimary }]}>
            {t('reports.nav.occupancy')}
          </Text>
          <Text style={[styles.rowMeta, { color: palette.textSecondary }]}>
            {occupancy.occupiedBeds} occupied · {occupancy.vacantBeds} vacant ·{' '}
            {occupancy.reservedBeds} reserved · {occupancy.maintenanceBeds} maintenance
          </Text>
        </MobileCard>
      ) : null}

      {!loading && expenses && financial ? (
        <MobileCard style={styles.card}>
          <Text style={[styles.cardTitle, { color: palette.textPrimary }]}>
            {t('reports.nav.financial')}
          </Text>
          <Text style={[styles.rowMeta, { color: palette.textSecondary }]}>
            {t('reports.kpi.totalExpenses')}:{' '}
            {formatCurrency(Number(expenses.totalExpensesApproved))} · Cash Surplus:{' '}
            {formatCurrency(Number(financial.cashOperatingSurplus))}
          </Text>
        </MobileCard>
      ) : null}

      {!loading && tenants ? (
        <MobileCard style={styles.card}>
          <Text style={[styles.cardTitle, { color: palette.textPrimary }]}>
            {t('reports.nav.tenants')}
          </Text>
          <Text style={[styles.rowMeta, { color: palette.textSecondary }]}>
            {tenants.activeTenants} active · {tenants.inactiveTenants} inactive · Check-ins:{' '}
            {tenants.checkInsCount} · Check-outs: {tenants.checkOutsCount}
          </Text>
        </MobileCard>
      ) : null}

      {!loading && staff ? (
        <MobileCard style={styles.card}>
          <Text style={[styles.cardTitle, { color: palette.textPrimary }]}>
            {t('reports.nav.staff')}
          </Text>
          <Text style={[styles.rowMeta, { color: palette.textSecondary }]}>
            {staff.activeEmployees}/{staff.totalEmployees} active · Present:{' '}
            {staff.attendanceSummary.present} · Leave Approved: {staff.leaveSummary.approved}
          </Text>
        </MobileCard>
      ) : null}
    </ResponsiveScreen>
  );
}

export default ReportsMobileScreen;

const styles = StyleSheet.create({
  headerBlock: { gap: spacing.xs },
  title: { fontSize: 22, fontWeight: '700' },
  subtitle: { fontSize: 13 },
  card: { gap: spacing.md },
  cardTitle: { fontSize: 16, fontWeight: '700' },
  presetRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  metricsRow: { flexDirection: 'row', gap: spacing.sm },
  metricTile: { flex: 1, borderRadius: 12, padding: spacing.md, gap: 4 },
  metricLabel: { fontSize: 11, fontWeight: '600', textTransform: 'uppercase' },
  metricValue: { fontSize: 18, fontWeight: '700' },
  metricSub: { fontSize: 11 },
  rowItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 4,
  },
  rowTitle: { fontSize: 14, fontWeight: '600' },
  rowMeta: { fontSize: 13 },
});
