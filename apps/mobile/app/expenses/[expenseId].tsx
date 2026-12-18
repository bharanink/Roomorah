import type { RoomorahApiClient } from '@roomorah/api-client';
import type { ExpenseDetailData } from '@roomorah/shared-types';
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

export function ExpenseDetailMobileScreen({
  client = mobileApiClient,
  overrideExpenseId,
}: {
  client?: RoomorahApiClient;
  overrideExpenseId?: string;
}) {
  const params = useLocalSearchParams<{ expenseId?: string }>();
  const expenseId = overrideExpenseId ?? params.expenseId ?? '';

  const { palette } = useMobileTheme();
  const { t, formatCurrency } = useMobileLocale();
  const { hasPermission } = useMobileAuth();

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expense, setExpense] = useState<ExpenseDetailData | null>(null);

  const loadExpense = useCallback(async () => {
    if (!expenseId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await client.getExpense(expenseId);
      setExpense(res.data.expense);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'));
    } finally {
      setLoading(false);
    }
  }, [client, expenseId, t]);

  useEffect(() => {
    void loadExpense();
  }, [loadExpense]);

  const handleApprove = async () => {
    if (!expense) return;
    setBusy(true);
    try {
      const res = await client.approveExpense(expense.id, {});
      setExpense(res.data.expense);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'));
    } finally {
      setBusy(false);
    }
  };

  const handleMarkFullPaid = async () => {
    if (!expense || Number(expense.balanceDue) <= 0) return;
    setBusy(true);
    try {
      const res = await client.markExpensePaid(expense.id, {
        amount: expense.balanceDue,
        paymentMethod: 'upi',
        paymentDate: new Date().toISOString().slice(0, 10),
      });
      setExpense(res.data.expense);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ResponsiveScreen>
      <View style={styles.container}>
        {loading && !expense ? <MobileLoadingState label={t('common.loading')} /> : null}
        {error ? (
          <MobileErrorState
            title={t('expenses.title')}
            description={error}
            onRetry={() => void loadExpense()}
          />
        ) : null}

        {expense ? (
          <>
            <MobileCard style={styles.card}>
              <Text style={{ fontSize: 12, color: palette.textMuted }}>{expense.expenseCode}</Text>
              <Text style={[styles.title, { color: palette.textPrimary }]}>{expense.title}</Text>
              <Text style={{ fontSize: 13, color: palette.textSecondary }}>
                {expense.categoryName} ·{' '}
                {t(`expenses.status.${expense.status}` as Parameters<typeof t>[0])}
              </Text>
              <Text
                testID="mobile-expense-detail-amount"
                style={[styles.amount, { color: palette.textPrimary }]}
              >
                {formatCurrency(Number(expense.amount))}
              </Text>
              <Text style={{ fontSize: 12, color: palette.textSecondary }}>
                Paid: {formatCurrency(Number(expense.paidAmount))} · Due:{' '}
                {formatCurrency(Number(expense.balanceDue))}
              </Text>
            </MobileCard>

            <MobileCard style={styles.card}>
              {(expense.status === 'pending_approval' || expense.status === 'draft') &&
              (hasPermission('expenses.approve') || hasPermission('expenses.manage')) ? (
                <MobileButton
                  testID="mobile-approve-expense-btn"
                  label={t('expenses.actions.approve')}
                  onPress={() => void handleApprove()}
                  disabled={busy}
                />
              ) : null}

              {Number(expense.balanceDue) > 0 &&
              ['approved', 'partially_paid', 'overdue'].includes(expense.status) &&
              (hasPermission('expenses.mark_paid') || hasPermission('expenses.manage')) ? (
                <MobileButton
                  testID="mobile-pay-expense-btn"
                  label={t('expenses.actions.markPaid')}
                  onPress={() => void handleMarkFullPaid()}
                  disabled={busy}
                />
              ) : null}
            </MobileCard>

            <MobileCard style={styles.card}>
              <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>
                Settlements ({expense.payments.length}) & Audit ({expense.auditHistory.length})
              </Text>
              {expense.payments.map((p) => (
                <Text key={p.id} style={{ fontSize: 12, color: palette.textSecondary }}>
                  • {p.paymentCode} ({p.paymentMethod}): {formatCurrency(Number(p.amount))}
                </Text>
              ))}
              {expense.auditHistory.map((item) => (
                <Text key={item.id} style={{ fontSize: 12, color: palette.textMuted }}>
                  • {item.action} ({item.createdAt.slice(0, 10)})
                </Text>
              ))}
            </MobileCard>
          </>
        ) : null}
      </View>
    </ResponsiveScreen>
  );
}

export default function ExpenseDetailPage() {
  return <ExpenseDetailMobileScreen />;
}

const styles = StyleSheet.create({
  container: { gap: spacing.md, paddingBottom: spacing.xl },
  card: { gap: spacing.xs },
  title: { fontSize: 20, fontWeight: '800' },
  amount: { fontSize: 22, fontWeight: '800', marginTop: 4 },
  sectionTitle: { fontSize: 15, fontWeight: '700' },
});
