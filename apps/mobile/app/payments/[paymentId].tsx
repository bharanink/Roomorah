import { formatDate } from '@roomorah/i18n';
import type { RoomorahApiClient } from '@roomorah/api-client';
import type { PaymentDetailData } from '@roomorah/shared-types';
import { useLocalSearchParams } from 'expo-router';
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

export function PaymentDetailMobileScreen({
  client = mobileApiClient,
  overridePaymentId,
}: {
  client?: RoomorahApiClient;
  overridePaymentId?: string;
}) {
  const params = useLocalSearchParams<{ paymentId?: string }>();
  const paymentId = overridePaymentId ?? params.paymentId ?? '';

  const { palette } = useMobileTheme();
  const { locale, t, formatCurrency } = useMobileLocale();
  const { hasPermission } = useMobileAuth();

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [payment, setPayment] = useState<PaymentDetailData | null>(null);

  const canReverse = hasPermission('payments.reverse');

  const loadPayment = useCallback(async () => {
    if (!paymentId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await client.getPayment(paymentId);
      setPayment(res.data.payment);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'));
    } finally {
      setLoading(false);
    }
  }, [client, paymentId, t]);

  useEffect(() => {
    void loadPayment();
  }, [loadPayment]);

  const handleReverse = async () => {
    if (!payment) return;
    setBusy(true);
    setError(null);
    try {
      await client.reversePayment(payment.id, 'Reversed from mobile workspace');
      await loadPayment();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ResponsiveScreen>
      {loading ? (
        <MobileLoadingState label={t('common.loading')} />
      ) : error || !payment ? (
        <MobileErrorState
          title={t('payments.detail.title')}
          description={error ?? t('common.error')}
          retryLabel={t('common.retry')}
          onRetry={() => void loadPayment()}
        />
      ) : (
        <>
          <MobileCard style={styles.card}>
            <Text style={[styles.code, { color: palette.primary }]}>
              {payment.paymentCode} ·{' '}
              {t(`payments.status.${payment.status}` as Parameters<typeof t>[0])}
            </Text>
            <Text style={[styles.title, { color: palette.textPrimary }]}>
              {payment.tenantName} ({payment.tenantCode})
            </Text>
            <Text style={[styles.meta, { color: palette.textSecondary }]}>
              {payment.invoiceNumber} · {payment.propertyName} ·{' '}
              {formatDate(payment.paymentDate, locale)}
            </Text>
            <Text style={[styles.amount, { color: palette.primary }]}>
              {formatCurrency(Number(payment.amount))}
            </Text>
            {Number(payment.refundedAmount) > 0 ? (
              <Text style={[styles.meta, { color: palette.errorText }]}>
                {t('ledger.totalRefunded')}: {formatCurrency(Number(payment.refundedAmount))}
              </Text>
            ) : null}

            {canReverse &&
            payment.status === 'successful' &&
            Number(payment.refundedAmount) === 0 ? (
              <View style={styles.actions}>
                <MobileButton
                  testID="mobile-pay-reverse-btn"
                  label={t('payments.detail.reverseBtn')}
                  variant="outline"
                  disabled={busy}
                  onPress={() => void handleReverse()}
                />
              </View>
            ) : null}
          </MobileCard>

          {payment.receipt ? (
            <MobileCard style={styles.card}>
              <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>
                {t('receipts.title')} — {payment.receipt.receiptNumber}
              </Text>
              <Text style={[styles.meta, { color: palette.textSecondary }]}>
                Previous: {formatCurrency(Number(payment.receipt.previousOutstanding))}
              </Text>
              <Text style={[styles.meta, { color: palette.textPrimary }]}>
                Received: {formatCurrency(Number(payment.receipt.amountReceived))}
              </Text>
              <Text style={[styles.meta, { color: palette.textSecondary }]}>
                Remaining: {formatCurrency(Number(payment.receipt.remainingBalance))}
              </Text>
            </MobileCard>
          ) : null}
        </>
      )}
    </ResponsiveScreen>
  );
}

export default PaymentDetailMobileScreen;

const styles = StyleSheet.create({
  card: { gap: spacing.xs, marginBottom: spacing.md },
  code: { fontSize: 12, fontWeight: '700' },
  title: { fontSize: 18, fontWeight: '800' },
  sectionTitle: { fontSize: 15, fontWeight: '700' },
  meta: { fontSize: 13 },
  amount: { fontSize: 22, fontWeight: '800', marginTop: spacing.xs },
  actions: { marginTop: spacing.sm },
});
