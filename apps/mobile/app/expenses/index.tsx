import type { RoomorahApiClient } from '@roomorah/api-client';
import type {
  AccountingSummaryReportData,
  ExpenseCategoryData,
  ExpenseData,
  MaintenanceRequestData,
  VendorData,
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

export function ExpensesMobileScreen({ client = mobileApiClient }: { client?: RoomorahApiClient }) {
  const router = useRouter();
  const { palette } = useMobileTheme();
  const { t, formatCurrency } = useMobileLocale();
  const { hasPermission } = useMobileAuth();

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<AccountingSummaryReportData | null>(null);
  const [expenses, setExpenses] = useState<readonly ExpenseData[]>([]);
  const [categories, setCategories] = useState<readonly ExpenseCategoryData[]>([]);
  const [vendors, setVendors] = useState<readonly VendorData[]>([]);
  const [maintenance, setMaintenance] = useState<readonly MaintenanceRequestData[]>([]);

  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [categoryId, setCategoryId] = useState('');

  const canCreate = hasPermission('expenses.create') || hasPermission('expenses.manage');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [sumRes, expRes, catRes, venRes, mntRes] = await Promise.all([
        client.getAccountingSummaryReport().catch(() => null),
        client.listExpenses({ limit: 25 }),
        client.listExpenseCategories().catch(() => null),
        client.listVendors().catch(() => null),
        client.listMaintenanceRequests().catch(() => null),
      ]);
      if (sumRes) setSummary(sumRes.data);
      setExpenses(expRes.data.items);
      if (catRes) {
        setCategories(catRes.data.categories);
        if (!categoryId && catRes.data.categories[0]) {
          setCategoryId(catRes.data.categories[0].id);
        }
      }
      if (venRes) setVendors(venRes.data.vendors);
      if (mntRes) setMaintenance(mntRes.data.requests);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'));
    } finally {
      setLoading(false);
    }
  }, [categoryId, client, t]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleQuickCreate = async () => {
    if (!title.trim() || !amount.trim() || !categoryId) return;
    setSubmitting(true);
    try {
      await client.createExpense({
        categoryId,
        title: title.trim(),
        expenseType: 'operating',
        amount: amount.trim(),
        expenseDate: new Date().toISOString().slice(0, 10),
        submitForApproval: true,
      });
      setTitle('');
      setAmount('');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ResponsiveScreen>
      <View style={styles.container}>
        <Text style={[styles.headerTitle, { color: palette.textPrimary }]}>
          {t('expenses.title')}
        </Text>
        <Text style={[styles.subtitle, { color: palette.textSecondary }]}>
          {t('expenses.mobile.summaryNote')}
        </Text>

        {loading && !summary ? <MobileLoadingState label={t('common.loading')} /> : null}
        {error ? (
          <MobileErrorState
            title={t('expenses.title')}
            description={error}
            onRetry={() => void loadData()}
          />
        ) : null}

        {summary ? (
          <MobileCard style={styles.card}>
            <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>
              {t('expenses.nav.dashboard')}
            </Text>
            <View style={styles.kpiRow}>
              <View style={styles.kpiCell}>
                <Text style={[styles.label, { color: palette.textMuted }]}>
                  {t('expenses.kpis.thisMonth')}
                </Text>
                <Text
                  testID="mobile-expense-month"
                  style={[styles.value, { color: palette.textPrimary }]}
                >
                  {formatCurrency(Number(summary.thisMonthExpenses))}
                </Text>
              </View>
              <View style={styles.kpiCell}>
                <Text style={[styles.label, { color: palette.textMuted }]}>
                  {t('expenses.kpis.paid')}
                </Text>
                <Text style={[styles.value, { color: palette.textPrimary }]}>
                  {formatCurrency(Number(summary.totalExpensesPaid))}
                </Text>
              </View>
            </View>
            <View style={styles.kpiRow}>
              <View style={styles.kpiCell}>
                <Text style={[styles.label, { color: palette.textMuted }]}>
                  {t('expenses.kpis.payable')}
                </Text>
                <Text style={[styles.value, { color: palette.textPrimary }]}>
                  {formatCurrency(Number(summary.totalExpensesPayable))}
                </Text>
              </View>
              <View style={styles.kpiCell}>
                <Text style={[styles.label, { color: palette.textMuted }]}>
                  {t('expenses.kpis.netCashBalance')}
                </Text>
                <Text
                  testID="mobile-net-cash"
                  style={[styles.value, { color: palette.textPrimary }]}
                >
                  {formatCurrency(Number(summary.netCashOperatingBalance))}
                </Text>
              </View>
            </View>
          </MobileCard>
        ) : null}

        {canCreate && categories.length > 0 ? (
          <MobileCard style={styles.card}>
            <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>
              {t('expenses.nav.add')}
            </Text>
            <TextInput
              placeholder={t('expenses.form.title')}
              placeholderTextColor={palette.textMuted}
              value={title}
              onChangeText={setTitle}
              style={[
                styles.input,
                {
                  color: palette.textPrimary,
                  borderColor: palette.border,
                  backgroundColor: palette.surface,
                },
              ]}
            />
            <TextInput
              placeholder={t('expenses.form.amount')}
              placeholderTextColor={palette.textMuted}
              value={amount}
              onChangeText={setAmount}
              keyboardType="decimal-pad"
              style={[
                styles.input,
                {
                  color: palette.textPrimary,
                  borderColor: palette.border,
                  backgroundColor: palette.surface,
                },
              ]}
            />
            <MobileButton
              testID="mobile-create-expense-btn"
              label={submitting ? t('common.loading') : t('expenses.form.createBtn')}
              onPress={() => void handleQuickCreate()}
              disabled={submitting}
            />
          </MobileCard>
        ) : null}

        <MobileCard style={styles.card}>
          <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>
            {t('expenses.nav.list')} ({expenses.length})
          </Text>
          {expenses.length === 0 ? (
            <Text style={{ color: palette.textSecondary, fontSize: 13 }}>
              {t('expenses.empty')}
            </Text>
          ) : (
            expenses.map((exp) => (
              <View key={exp.id} style={[styles.rowCard, { borderColor: palette.border }]}>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 11, color: palette.textMuted }}>
                    {exp.expenseCode} · {exp.expenseDate}
                  </Text>
                  <Text style={{ fontSize: 14, fontWeight: '700', color: palette.textPrimary }}>
                    {exp.title}
                  </Text>
                  <Text style={{ fontSize: 12, color: palette.textSecondary }}>
                    {exp.categoryName} ·{' '}
                    {t(`expenses.status.${exp.status}` as Parameters<typeof t>[0])}
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end', gap: 4 }}>
                  <Text style={{ fontSize: 14, fontWeight: '700', color: palette.textPrimary }}>
                    {formatCurrency(Number(exp.amount))}
                  </Text>
                  <MobileButton
                    label={t('common.view')}
                    variant="outline"
                    onPress={() => router.push(`/expenses/${exp.id}`)}
                  />
                </View>
              </View>
            ))
          )}
        </MobileCard>

        <MobileCard style={styles.card}>
          <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>
            {t('vendors.title')} ({vendors.length}) & {t('maintenance.title')} ({maintenance.length}
            )
          </Text>
          {vendors.slice(0, 3).map((v) => (
            <Text key={v.id} style={{ fontSize: 12, color: palette.textSecondary }}>
              • {v.vendorName} ({v.vendorCategory}) — {formatCurrency(Number(v.totalPaid))}
            </Text>
          ))}
          {maintenance.slice(0, 3).map((m) => (
            <Text key={m.id} style={{ fontSize: 12, color: palette.textSecondary }}>
              • {m.requestCode}: {m.title} [{m.status}]
            </Text>
          ))}
        </MobileCard>
      </View>
    </ResponsiveScreen>
  );
}

export default function ExpensesPage() {
  return <ExpensesMobileScreen />;
}

const styles = StyleSheet.create({
  container: { gap: spacing.md, paddingBottom: spacing.xl },
  headerTitle: { fontSize: 22, fontWeight: '800' },
  subtitle: { fontSize: 13 },
  card: { gap: spacing.sm },
  sectionTitle: { fontSize: 16, fontWeight: '700' },
  kpiRow: { flexDirection: 'row', gap: spacing.md },
  kpiCell: { flex: 1 },
  label: { fontSize: 11, fontWeight: '600' },
  value: { fontSize: 16, fontWeight: '800', marginTop: 2 },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 14,
  },
  rowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderTopWidth: 1,
    paddingTop: spacing.sm,
    marginTop: spacing.xs,
  },
});
