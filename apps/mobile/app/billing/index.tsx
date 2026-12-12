import { formatDate } from '@roomorah/i18n';
import type { RoomorahApiClient } from '@roomorah/api-client';
import type { BillingReportsSummaryData, InvoiceData } from '@roomorah/shared-types';
import { useRouter } from 'expo-router';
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

export function BillingOverviewMobileScreen({
  client = mobileApiClient,
}: {
  client?: RoomorahApiClient;
}) {
  const router = useRouter();
  const { palette } = useMobileTheme();
  const { locale, t, formatCurrency } = useMobileLocale();
  const { hasPermission } = useMobileAuth();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<BillingReportsSummaryData | null>(null);
  const [invoices, setInvoices] = useState<readonly InvoiceData[]>([]);

  const canGenerate = hasPermission('billing.generate');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [sumRes, invRes] = await Promise.all([
        client.getBillingReportsSummary(),
        client.listInvoices({ limit: 25 }),
      ]);
      setSummary(sumRes.data);
      setInvoices(invRes.data.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'));
    } finally {
      setLoading(false);
    }
  }, [client, t]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleBulkRunCurrentMonth = async () => {
    const now = new Date();
    const ym = now.toISOString().slice(0, 7);
    const y = now.getUTCFullYear();
    const m = now.getUTCMonth() + 1;
    const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
    try {
      setLoading(true);
      await client.bulkGenerateInvoices({
        billingPeriodKey: ym,
        periodStart: `${ym}-01`,
        periodEnd: `${ym}-${String(lastDay).padStart(2, '0')}`,
        issueImmediately: true,
      });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'));
      setLoading(false);
    }
  };

  return (
    <ResponsiveScreen>
      <MobileCard style={styles.card}>
        <Text style={[styles.title, { color: palette.textPrimary }]}>{t('billing.title')}</Text>
        <Text style={[styles.subtitle, { color: palette.textSecondary }]}>
          {t('billing.mobile.summaryNote')}
        </Text>
        {canGenerate ? (
          <MobileButton
            testID="mobile-billing-bulk-btn"
            label={t('billing.generate.submitBulk')}
            disabled={loading}
            onPress={() => void handleBulkRunCurrentMonth()}
          />
        ) : null}
      </MobileCard>

      {loading ? <MobileLoadingState label={t('common.loading')} /> : null}
      {!loading && error ? (
        <MobileErrorState
          title={t('billing.title')}
          description={error}
          retryLabel={t('common.retry')}
          onRetry={() => void loadData()}
        />
      ) : null}

      {!loading && !error && summary ? (
        <MobileCard style={styles.card}>
          <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>
            {t('billing.nav.dashboard')} ({summary.currentPeriodKey})
          </Text>
          <View style={styles.metricRow}>
            <Text style={{ color: palette.textMuted }}>{t('billing.kpis.totalBilled')}</Text>
            <Text style={[styles.metricValue, { color: palette.textPrimary }]}>
              {formatCurrency(Number(summary.totalRentBilled))}
            </Text>
          </View>
          <View style={styles.metricRow}>
            <Text style={{ color: palette.textMuted }}>{t('billing.kpis.totalOutstanding')}</Text>
            <Text style={[styles.metricValue, { color: palette.textPrimary }]}>
              {formatCurrency(Number(summary.totalOutstanding))}
            </Text>
          </View>
          <View style={styles.metricRow}>
            <Text style={{ color: palette.textMuted }}>{t('billing.kpis.overdueAmount')}</Text>
            <Text style={[styles.metricValue, { color: palette.errorText }]}>
              {formatCurrency(Number(summary.overdueAmount))}
            </Text>
          </View>
        </MobileCard>
      ) : null}

      {!loading && !error && invoices.length === 0 ? (
        <MobileCard style={styles.card}>
          <Text style={{ color: palette.textSecondary }}>{t('billing.invoices.empty')}</Text>
        </MobileCard>
      ) : null}

      {!loading &&
        !error &&
        invoices.map((inv) => (
          <MobileCard key={inv.id} style={styles.card}>
            <View style={styles.metricRow}>
              <Text style={[styles.invoiceCode, { color: palette.primary }]}>
                {inv.invoiceNumber}
              </Text>
              <Text style={{ color: palette.textMuted, fontSize: 12 }}>
                {t(`billing.invoices.status.${inv.status}` as Parameters<typeof t>[0])}
              </Text>
            </View>
            <Text style={[styles.tenantName, { color: palette.textPrimary }]}>
              {inv.tenantNameSnapshot}
            </Text>
            <Text style={{ color: palette.textSecondary, fontSize: 12 }}>
              {inv.propertyNameSnapshot} • Room {inv.roomNumberSnapshot} •{' '}
              {formatDate(inv.dueDate, locale)}
            </Text>
            <View style={styles.metricRow}>
              <Text style={{ color: palette.textMuted }}>{t('billing.invoices.balanceDue')}</Text>
              <Text style={[styles.metricValue, { color: palette.textPrimary }]}>
                {formatCurrency(Number(inv.balanceDue))}
              </Text>
            </View>
            <MobileButton
              testID={`mobile-view-invoice-${inv.id}`}
              label={t('common.view')}
              variant="outline"
              onPress={() => router.push(`/billing/${inv.id}`)}
            />
          </MobileCard>
        ))}
    </ResponsiveScreen>
  );
}

export default BillingOverviewMobileScreen;

const styles = StyleSheet.create({
  card: { gap: spacing.sm },
  title: { fontSize: 20, fontWeight: '800' },
  subtitle: { fontSize: 13 },
  sectionTitle: { fontSize: 15, fontWeight: '700' },
  metricRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  metricValue: { fontSize: 15, fontWeight: '700' },
  invoiceCode: { fontSize: 12, fontWeight: '700' },
  tenantName: { fontSize: 15, fontWeight: '700' },
});
