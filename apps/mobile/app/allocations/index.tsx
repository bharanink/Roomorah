import { ApiClientError, type RoomorahApiClient } from '@roomorah/api-client';
import type {
  AllocationDashboardSummaryData,
  AllocationStatus,
  BedAllocationData,
} from '@roomorah/shared-types';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { MobileButton } from '../../src/components/MobileButton';
import { MobileCard } from '../../src/components/MobileCard';
import { MobileInput } from '../../src/components/MobileInput';
import { PreferenceBar } from '../../src/components/PreferenceBar';
import { ResponsiveScreen } from '../../src/components/ResponsiveLayout';
import { MobileErrorState, MobileLoadingState } from '../../src/components/StateView';
import { useMobileAuth } from '../../src/contexts/MobileAuthContext';
import { useMobileLocale } from '../../src/contexts/MobileLocaleContext';
import { useMobileTheme } from '../../src/contexts/MobileThemeContext';
import { mobileApiClient } from '../../src/lib/api';
import { spacing } from '../../src/theme/tokens';

export function AllocationsListMobileScreen({
  client = mobileApiClient,
}: {
  client?: RoomorahApiClient;
}) {
  const router = useRouter();
  const { palette } = useMobileTheme();
  const { t, formatCurrency } = useMobileLocale();
  const { hasPermission } = useMobileAuth();

  const [summary, setSummary] = useState<AllocationDashboardSummaryData | null>(null);
  const [allocations, setAllocations] = useState<readonly BedAllocationData[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<AllocationStatus | ''>('');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const canCreate = hasPermission('allocations.create');

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await client.listAllocations({
        search: search.trim() || undefined,
        status: statusFilter || undefined,
        limit: 25,
      });
      setAllocations(res.data.items);
      setSummary(res.data.summary);
    } catch (error) {
      setErrorMsg(error instanceof ApiClientError ? error.message : t('mobile.home.disconnected'));
    } finally {
      setLoading(false);
    }
  }, [client, search, statusFilter, t]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  return (
    <ResponsiveScreen>
      <PreferenceBar />

      <MobileCard style={styles.card}>
        <Text style={[styles.title, { color: palette.textPrimary }]}>{t('allocations.title')}</Text>
        <Text style={[styles.subtitle, { color: palette.textSecondary }]}>
          {t('allocations.subtitle')}
        </Text>

        {summary ? (
          <Text style={[styles.summaryText, { color: palette.primary }]}>
            {summary.activeAllocationsCount} {t('allocations.kpi.activeAllocations')} ·{' '}
            {summary.activeReservationsCount} {t('allocations.kpi.activeReservations')} ·{' '}
            {summary.availableBeds} {t('beds.status.available')}
          </Text>
        ) : null}

        <MobileInput
          label={t('common.search')}
          value={search}
          onChangeText={setSearch}
          placeholder={t('tenants.filters.searchPlaceholder')}
          testID="mobile-allocations-search"
        />

        <View style={styles.chipRow}>
          {(['', 'confirmed', 'checked_in', 'checked_out', 'transferred'] as const).map((item) => (
            <MobileButton
              key={item || 'all'}
              label={item ? t(`allocations.status.${item}` as const) : t('common.all')}
              variant={statusFilter === item ? 'primary' : 'outline'}
              onPress={() => setStatusFilter(item)}
            />
          ))}
        </View>

        {canCreate ? (
          <MobileButton
            testID="mobile-new-allocation-btn"
            label={t('allocations.actions.newAllocation')}
            onPress={() => router.push('/allocations/new')}
          />
        ) : null}
      </MobileCard>

      {loading ? <MobileLoadingState label={t('common.loading')} /> : null}
      {errorMsg ? (
        <MobileErrorState
          title={t('allocations.title')}
          description={errorMsg}
          retryLabel={t('common.retry')}
          onRetry={() => void loadData()}
        />
      ) : null}

      {!loading && !errorMsg && allocations.length === 0 ? (
        <MobileCard style={styles.card}>
          <Text style={{ color: palette.textSecondary }}>{t('allocations.empty')}</Text>
        </MobileCard>
      ) : null}

      {!loading &&
        !errorMsg &&
        allocations.map((alloc) => (
          <MobileCard key={alloc.id} style={styles.card}>
            <Text style={{ fontSize: 12, fontWeight: '700', color: palette.primary }}>
              {alloc.allocationCode} · {t(`allocations.status.${alloc.status}` as const)}
            </Text>
            <Text style={{ fontSize: 16, fontWeight: '700', color: palette.textPrimary }}>
              {alloc.tenantFullName} ({alloc.tenantCode})
            </Text>
            <Text style={{ fontSize: 13, color: palette.textSecondary }}>
              {alloc.propertyName} · {alloc.roomNumber} · {alloc.bedLabel}
            </Text>
            <Text style={{ fontSize: 13, color: palette.textPrimary }}>
              {formatCurrency(Number(alloc.agreedMonthlyRent))} · {alloc.startDate}
            </Text>
            <MobileButton
              testID={`mobile-alloc-open-${alloc.id}`}
              label={t('allocations.actions.viewDetails')}
              variant="outline"
              onPress={() => router.push(`/allocations/${alloc.id}`)}
            />
          </MobileCard>
        ))}
    </ResponsiveScreen>
  );
}

export default AllocationsListMobileScreen;

const styles = StyleSheet.create({
  card: {
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
  },
  subtitle: {
    fontSize: 13,
    lineHeight: 19,
  },
  summaryText: {
    fontSize: 13,
    fontWeight: '700',
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
});
