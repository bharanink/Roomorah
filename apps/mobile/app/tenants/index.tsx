import { ApiClientError, type RoomorahApiClient } from '@roomorah/api-client';
import type { TenantData, TenantStatus, TenantSummaryData } from '@roomorah/shared-types';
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

export function TenantsListMobileScreen({
  client = mobileApiClient,
}: {
  client?: RoomorahApiClient;
}) {
  const router = useRouter();
  const { palette } = useMobileTheme();
  const { t } = useMobileLocale();
  const { hasPermission } = useMobileAuth();

  const [summary, setSummary] = useState<TenantSummaryData | null>(null);
  const [tenants, setTenants] = useState<readonly TenantData[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<TenantStatus | ''>('');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const canCreate = hasPermission('tenants.create');

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await client.listTenants({
        search: search.trim() || undefined,
        status: statusFilter || undefined,
        limit: 30,
      });
      setTenants(res.data.items);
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
        <Text style={[styles.title, { color: palette.textPrimary }]}>{t('tenants.title')}</Text>
        <Text style={[styles.subtitle, { color: palette.textSecondary }]}>
          {t('tenants.subtitle')}
        </Text>
        {canCreate ? (
          <MobileButton
            testID="mobile-register-tenant-btn"
            label={t('tenants.actions.register')}
            onPress={() => router.push('/tenants/new')}
          />
        ) : null}
      </MobileCard>

      {summary ? (
        <MobileCard style={styles.card}>
          <View style={styles.summaryRow}>
            <Text style={{ color: palette.textPrimary, fontWeight: '700', fontSize: 13 }}>
              {t('tenants.summary.total')}: {summary.totalTenants}
            </Text>
            <Text style={{ color: palette.successText, fontWeight: '700', fontSize: 13 }}>
              {t('tenants.summary.active')}: {summary.activeTenants}
            </Text>
            <Text style={{ color: palette.warningText, fontWeight: '700', fontSize: 13 }}>
              {t('tenants.summary.pending')}: {summary.pendingTenants}
            </Text>
          </View>
        </MobileCard>
      ) : null}

      <MobileCard style={styles.card}>
        <MobileInput
          testID="mobile-tenants-search"
          label={t('common.search')}
          placeholder={t('tenants.filters.searchPlaceholder')}
          value={search}
          onChangeText={setSearch}
        />
        <View style={styles.chipRow}>
          {(['', 'pending', 'active', 'inactive', 'blacklisted'] as const).map((statusVal) => (
            <MobileButton
              key={statusVal || 'all'}
              label={
                statusVal === ''
                  ? t('tenants.filters.allStatuses')
                  : t(`tenants.status.${statusVal}` as Parameters<typeof t>[0])
              }
              variant={statusFilter === statusVal ? 'primary' : 'outline'}
              onPress={() => setStatusFilter(statusVal)}
            />
          ))}
        </View>
      </MobileCard>

      {loading ? <MobileLoadingState label={t('common.loading')} /> : null}
      {!loading && errorMsg ? (
        <MobileErrorState
          title={t('tenants.title')}
          description={errorMsg}
          retryLabel={t('common.retry')}
          onRetry={() => void loadData()}
        />
      ) : null}

      {!loading && !errorMsg && tenants.length === 0 ? (
        <MobileCard style={styles.card}>
          <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>
            {t('tenants.emptyTitle')}
          </Text>
          <Text style={{ color: palette.textSecondary, fontSize: 13 }}>
            {t('tenants.emptyDesc')}
          </Text>
        </MobileCard>
      ) : null}

      {!loading &&
        !errorMsg &&
        tenants.map((item) => (
          <MobileCard key={item.id} style={styles.card}>
            <Text style={{ fontSize: 12, color: palette.primary, fontWeight: '700' }}>
              {item.tenantCode} • {t(`tenants.status.${item.status}` as Parameters<typeof t>[0])}
            </Text>
            <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>
              {item.fullName}
            </Text>
            <Text style={{ fontSize: 13, color: palette.textSecondary }}>
              {item.phoneNumber} {item.email ? `• ${item.email}` : ''}
            </Text>
            <MobileButton
              testID={`mobile-tenant-open-${item.id}`}
              label={t('tenants.actions.viewProfile')}
              variant="outline"
              onPress={() => router.push(`/tenants/${item.id}`)}
            />
          </MobileCard>
        ))}
    </ResponsiveScreen>
  );
}

export default function TenantsListRoute() {
  return <TenantsListMobileScreen />;
}

const styles = StyleSheet.create({
  card: { gap: spacing.sm },
  title: { fontSize: 22, fontWeight: '800' },
  subtitle: { fontSize: 14, lineHeight: 20 },
  sectionTitle: { fontSize: 16, fontWeight: '700' },
  summaryRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
});
