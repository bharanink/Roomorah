import { formatDate } from '@roomorah/i18n';
import type { RoomorahApiClient } from '@roomorah/api-client';
import type { InvoiceDetailData } from '@roomorah/shared-types';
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

export function InvoiceDetailMobileScreen({
  client = mobileApiClient,
  overrideInvoiceId,
}: {
  client?: RoomorahApiClient;
  overrideInvoiceId?: string;
}) {
  const params = useLocalSearchParams<{ invoiceId?: string }>();
  const targetId = overrideInvoiceId ?? params.invoiceId ?? '';

  const { palette } = useMobileTheme();
  const { locale, t, formatCurrency } = useMobileLocale();
  const { hasPermission } = useMobileAuth();

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [invoice, setInvoice] = useState<InvoiceDetailData | null>(null);

  const canIssue = hasPermission('billing.invoice.issue');

  const loadDetail = useCallback(async () => {
    if (!targetId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await client.getInvoice(targetId);
      setInvoice(res.data.invoice);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'));
    } finally {
      setLoading(false);
    }
  }, [client, targetId, t]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  const handleIssue = async () => {
    if (!invoice) return;
    setBusy(true);
    try {
      const res = await client.issueInvoice(invoice.id);
      setInvoice(res.data.invoice);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ResponsiveScreen>
      {loading ? <MobileLoadingState label={t('common.loading')} /> : null}
      {!loading && error ? (
        <MobileErrorState
          title={t('billing.invoices.title')}
          description={error}
          retryLabel={t('common.retry')}
          onRetry={() => void loadDetail()}
        />
      ) : null}

      {!loading && !error && invoice ? (
        <>
          <MobileCard style={styles.card}>
            <Text style={[styles.code, { color: palette.primary }]}>{invoice.invoiceNumber}</Text>
            <Text style={[styles.title, { color: palette.textPrimary }]}>
              {invoice.tenantNameSnapshot}
            </Text>
            <Text style={{ color: palette.textSecondary, fontSize: 13 }}>
              {invoice.propertyNameSnapshot} • Room {invoice.roomNumberSnapshot} (
              {invoice.bedLabelSnapshot})
            </Text>
            <Text style={{ color: palette.textMuted, fontSize: 12 }}>
              {formatDate(invoice.periodStart, locale)} – {formatDate(invoice.periodEnd, locale)} •{' '}
              {t('billing.invoices.dueDate')}: {formatDate(invoice.dueDate, locale)}
            </Text>

            <View style={styles.row}>
              <Text style={{ color: palette.textMuted }}>{t('billing.invoices.total')}</Text>
              <Text style={[styles.amount, { color: palette.textPrimary }]}>
                {formatCurrency(Number(invoice.totalAmount))}
              </Text>
            </View>
            <View style={styles.row}>
              <Text style={{ color: palette.textMuted }}>{t('billing.invoices.balanceDue')}</Text>
              <Text style={[styles.amount, { color: palette.primary }]}>
                {formatCurrency(Number(invoice.balanceDue))}
              </Text>
            </View>

            {canIssue && invoice.status === 'draft' ? (
              <MobileButton
                testID="mobile-issue-invoice-btn"
                label={t('billing.invoices.issueBtn')}
                disabled={busy}
                onPress={() => void handleIssue()}
              />
            ) : null}
          </MobileCard>

          <MobileCard style={styles.card}>
            <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>
              {t('billing.invoices.title')}
            </Text>
            {invoice.items.map((item) => (
              <View key={item.id} style={styles.row}>
                <Text style={{ color: palette.textSecondary, flex: 1, fontSize: 12 }}>
                  {item.description}
                </Text>
                <Text style={{ color: palette.textPrimary, fontWeight: '700', fontSize: 12 }}>
                  {formatCurrency(Number(item.amount))}
                </Text>
              </View>
            ))}
          </MobileCard>
        </>
      ) : null}
    </ResponsiveScreen>
  );
}

export default InvoiceDetailMobileScreen;

const styles = StyleSheet.create({
  card: { gap: spacing.sm },
  code: { fontSize: 12, fontWeight: '700' },
  title: { fontSize: 19, fontWeight: '800' },
  sectionTitle: { fontSize: 15, fontWeight: '700' },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  amount: { fontSize: 16, fontWeight: '800' },
});
