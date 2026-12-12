import { formatDate } from '@roomorah/i18n';
import type { RoomorahApiClient } from '@roomorah/api-client';
import type {
  InvoiceData,
  PaymentData,
  PaymentMethod,
  PaymentReportsSummaryData,
} from '@roomorah/shared-types';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { MobileButton } from '../../src/components/MobileButton';
import { MobileCard } from '../../src/components/MobileCard';
import { ResponsiveScreen } from '../../src/components/ResponsiveLayout';
import { MobileErrorState, MobileLoadingState } from '../../src/components/StateView';
import { useMobileAuth } from '../../src/contexts/MobileAuthContext';
import { useMobileLocale } from '../../src/contexts/MobileLocaleContext';
import { useMobileTheme } from '../../src/contexts/MobileThemeContext';
import { mobileApiClient } from '../../src/lib/api';
import { spacing } from '../../src/theme/tokens';

const QUICK_METHODS: readonly PaymentMethod[] = ['cash', 'upi', 'bank_transfer'];

export function PaymentsMobileScreen({ client = mobileApiClient }: { client?: RoomorahApiClient }) {
  const router = useRouter();
  const { palette } = useMobileTheme();
  const { locale, t, formatCurrency } = useMobileLocale();
  const { hasPermission } = useMobileAuth();

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<PaymentReportsSummaryData | null>(null);
  const [payments, setPayments] = useState<readonly PaymentData[]>([]);
  const [openInvoices, setOpenInvoices] = useState<readonly InvoiceData[]>([]);

  const [selectedInvoiceId, setSelectedInvoiceId] = useState('');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('cash');
  const [txRef, setTxRef] = useState('');

  const canCollect = hasPermission('payments.collect') || hasPermission('payments.record_offline');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [sumRes, payRes, invRes] = await Promise.all([
        client.getPaymentReportsSummary(),
        client.listPayments({ limit: 25 }),
        client.listInvoices({ limit: 25 }),
      ]);
      setSummary(sumRes.data);
      setPayments(payRes.data.items);
      const open = invRes.data.items.filter(
        (inv) =>
          inv.status === 'issued' || inv.status === 'partially_paid' || inv.status === 'overdue',
      );
      setOpenInvoices(open);
      if (open[0] && !selectedInvoiceId) {
        setSelectedInvoiceId(open[0].id);
        setAmount(open[0].balanceDue);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'));
    } finally {
      setLoading(false);
    }
  }, [client, selectedInvoiceId, t]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleQuickCollect = async () => {
    if (!selectedInvoiceId || !amount) return;
    setSubmitting(true);
    setError(null);
    try {
      await client.collectPayment({
        invoiceId: selectedInvoiceId,
        amount,
        paymentMethod: method,
        transactionReference: txRef.trim() || null,
        isOffline: true,
      });
      setTxRef('');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ResponsiveScreen>
      <MobileCard style={styles.card}>
        <Text style={[styles.title, { color: palette.textPrimary }]}>{t('payments.title')}</Text>
        <Text style={[styles.subtitle, { color: palette.textSecondary }]}>
          {t('payments.mobile.summaryNote')}
        </Text>
      </MobileCard>

      {loading ? (
        <MobileLoadingState label={t('common.loading')} />
      ) : error ? (
        <MobileErrorState
          title={t('payments.title')}
          description={error}
          retryLabel={t('common.retry')}
          onRetry={() => void loadData()}
        />
      ) : (
        <>
          {summary ? (
            <MobileCard style={styles.card}>
              <View style={styles.kpiGrid}>
                <View style={styles.kpiItem}>
                  <Text style={[styles.kpiLabel, { color: palette.textMuted }]}>
                    {t('payments.kpis.todaysCollections')}
                  </Text>
                  <Text
                    testID="mobile-pay-today"
                    style={[styles.kpiValue, { color: palette.primary }]}
                  >
                    {formatCurrency(Number(summary.todaysCollections))}
                  </Text>
                </View>
                <View style={styles.kpiItem}>
                  <Text style={[styles.kpiLabel, { color: palette.textMuted }]}>
                    {t('payments.kpis.netCollections')}
                  </Text>
                  <Text style={[styles.kpiValue, { color: palette.textPrimary }]}>
                    {formatCurrency(Number(summary.totalNetCollected))}
                  </Text>
                </View>
                <View style={styles.kpiItem}>
                  <Text style={[styles.kpiLabel, { color: palette.textMuted }]}>
                    {t('payments.kpis.totalRefunds')}
                  </Text>
                  <Text style={[styles.kpiValue, { color: palette.errorText }]}>
                    {formatCurrency(Number(summary.totalRefunds))}
                  </Text>
                </View>
                <View style={styles.kpiItem}>
                  <Text style={[styles.kpiLabel, { color: palette.textMuted }]}>
                    {t('payments.kpis.onlinePayments')}
                  </Text>
                  <Text style={[styles.kpiValue, { color: palette.textPrimary }]}>
                    {formatCurrency(Number(summary.successfulOnlineTotal))}
                  </Text>
                </View>
              </View>
            </MobileCard>
          ) : null}

          {canCollect && openInvoices.length > 0 ? (
            <MobileCard style={styles.card}>
              <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>
                {t('payments.collect.title')}
              </Text>
              <Text style={[styles.meta, { color: palette.textSecondary }]}>
                {openInvoices.find((i) => i.id === selectedInvoiceId)?.invoiceNumber ?? ''} —{' '}
                {openInvoices.find((i) => i.id === selectedInvoiceId)?.tenantNameSnapshot ?? ''}
              </Text>
              <View style={styles.methodRow}>
                {QUICK_METHODS.map((m) => (
                  <MobileButton
                    key={m}
                    label={t(`payments.method.${m}` as Parameters<typeof t>[0])}
                    variant={method === m ? 'primary' : 'outline'}
                    onPress={() => setMethod(m)}
                  />
                ))}
              </View>
              <TextInput
                value={amount}
                onChangeText={setAmount}
                keyboardType="decimal-pad"
                placeholder={t('payments.collect.amount')}
                style={[styles.input, { borderColor: palette.border, color: palette.textPrimary }]}
              />
              <TextInput
                value={txRef}
                onChangeText={setTxRef}
                placeholder={t('payments.collect.reference')}
                style={[styles.input, { borderColor: palette.border, color: palette.textPrimary }]}
              />
              <MobileButton
                testID="mobile-pay-collect-btn"
                label={t('payments.collect.offlineBtn')}
                disabled={submitting || !selectedInvoiceId || !amount}
                onPress={() => void handleQuickCollect()}
              />
            </MobileCard>
          ) : null}

          <MobileCard style={styles.card}>
            <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>
              {t('payments.nav.history')} ({payments.length})
            </Text>
            {payments.length === 0 ? (
              <Text style={[styles.meta, { color: palette.textMuted }]}>{t('payments.empty')}</Text>
            ) : (
              payments.map((pm) => (
                <View key={pm.id} style={[styles.row, { borderBottomColor: palette.border }]}>
                  <View style={styles.rowText}>
                    <Text style={[styles.code, { color: palette.primary }]}>
                      {pm.paymentCode} ·{' '}
                      {t(`payments.status.${pm.status}` as Parameters<typeof t>[0])}
                    </Text>
                    <Text style={[styles.name, { color: palette.textPrimary }]}>
                      {pm.tenantName}
                    </Text>
                    <Text style={[styles.meta, { color: palette.textMuted }]}>
                      {pm.invoiceNumber} · {formatDate(pm.paymentDate, locale)}
                    </Text>
                    <Text style={[styles.amount, { color: palette.textPrimary }]}>
                      {formatCurrency(Number(pm.amount))}
                    </Text>
                  </View>
                  <MobileButton
                    label={t('common.view')}
                    variant="outline"
                    onPress={() => router.push(`/payments/${pm.id}`)}
                  />
                </View>
              ))
            )}
          </MobileCard>
        </>
      )}
    </ResponsiveScreen>
  );
}

export default PaymentsMobileScreen;

const styles = StyleSheet.create({
  card: { gap: spacing.sm, marginBottom: spacing.md },
  title: { fontSize: 20, fontWeight: '800' },
  subtitle: { fontSize: 13 },
  sectionTitle: { fontSize: 16, fontWeight: '700', marginBottom: spacing.xs },
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  kpiItem: { minWidth: '45%', gap: 2 },
  kpiLabel: { fontSize: 11, fontWeight: '600', textTransform: 'uppercase' },
  kpiValue: { fontSize: 16, fontWeight: '800' },
  methodRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    fontSize: 14,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    gap: spacing.sm,
  },
  rowText: { flex: 1, gap: 2 },
  code: { fontSize: 12, fontWeight: '700' },
  name: { fontSize: 14, fontWeight: '700' },
  meta: { fontSize: 12 },
  amount: { fontSize: 14, fontWeight: '800', marginTop: 2 },
});
