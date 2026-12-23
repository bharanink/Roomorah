import { ApiClientError, type RoomorahApiClient } from '@roomorah/api-client';
import type {
  OwnerSubscriptionDashboardPayload,
  SubscriptionBillingCycle,
  SubscriptionPlanData,
} from '@roomorah/shared-types';
import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { MobileButton } from '../../src/components/MobileButton';
import { MobileCard } from '../../src/components/MobileCard';
import { PreferenceBar } from '../../src/components/PreferenceBar';
import { ResponsiveScreen } from '../../src/components/ResponsiveLayout';
import { useMobileAuth } from '../../src/contexts/MobileAuthContext';
import { useMobileLocale } from '../../src/contexts/MobileLocaleContext';
import { useMobileTheme } from '../../src/contexts/MobileThemeContext';
import { mobileApiClient } from '../../src/lib/api';

export function MobileSubscriptionScreen({
  client = mobileApiClient,
}: {
  client?: RoomorahApiClient;
}) {
  const { hasPermission } = useMobileAuth();
  const { t, formatCurrency } = useMobileLocale();
  const { palette } = useMobileTheme();

  const canManage = hasPermission('subscriptions.manage');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [dashboard, setDashboard] = useState<OwnerSubscriptionDashboardPayload | null>(null);
  const [billingCycle, setBillingCycle] = useState<SubscriptionBillingCycle>('monthly');
  const [busyPlan, setBusyPlan] = useState<string | null>(null);
  const [checkoutInfo, setCheckoutInfo] = useState<string | null>(null);

  const loadSubscription = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await client.getOwnerSubscriptionDashboard();
      setDashboard(res.data);
    } catch (error) {
      setErrorMsg(error instanceof ApiClientError ? error.message : t('contact.form.errorDesc'));
    } finally {
      setLoading(false);
    }
  }, [client, t]);

  useEffect(() => {
    void loadSubscription();
  }, [loadSubscription]);

  const handleUpgrade = async (plan: SubscriptionPlanData) => {
    setBusyPlan(plan.code);
    setCheckoutInfo(null);
    try {
      const res = await client.createSubscriptionCheckout({
        planCode: plan.code,
        billingCycle,
        preferredMethod: 'upi',
      });
      setCheckoutInfo(
        `Order ${res.data.razorpayOrder.orderId} (${res.data.invoice.invoiceNumber}) — ${formatCurrency(Number(res.data.invoice.totalAmount))}`,
      );
      await loadSubscription();
    } catch (error) {
      setErrorMsg(error instanceof ApiClientError ? error.message : t('contact.form.errorDesc'));
    } finally {
      setBusyPlan(null);
    }
  };

  return (
    <ResponsiveScreen>
      <PreferenceBar />

      <MobileCard style={styles.card}>
        <Text style={[styles.heading, { color: palette.textPrimary }]}>
          {t('subscriptions.title')}
        </Text>
        <Text style={[styles.sub, { color: palette.textSecondary }]}>
          {t('subscriptions.subtitle')}
        </Text>

        <View style={styles.cycleRow}>
          <MobileButton
            testID="mobile-sub-cycle-monthly"
            label="Monthly"
            variant={billingCycle === 'monthly' ? 'primary' : 'outline'}
            onPress={() => setBillingCycle('monthly')}
          />
          <MobileButton
            testID="mobile-sub-cycle-yearly"
            label="Yearly"
            variant={billingCycle === 'yearly' ? 'primary' : 'outline'}
            onPress={() => setBillingCycle('yearly')}
          />
        </View>
      </MobileCard>

      {loading && !dashboard ? (
        <MobileCard style={styles.card}>
          <Text style={{ color: palette.textSecondary }}>Loading subscription...</Text>
        </MobileCard>
      ) : errorMsg ? (
        <MobileCard style={styles.card}>
          <Text style={{ color: palette.errorText }}>{errorMsg}</Text>
          <MobileButton label="Retry" onPress={() => void loadSubscription()} />
        </MobileCard>
      ) : dashboard ? (
        <>
          <MobileCard style={styles.card}>
            <Text style={[styles.cardTitle, { color: palette.textPrimary }]}>
              {dashboard.subscription.plan.name} ({dashboard.subscription.status.toUpperCase()})
            </Text>
            <Text style={{ color: palette.textSecondary, fontSize: 13 }}>
              {dashboard.subscription.remainingDays !== null
                ? `${dashboard.subscription.remainingDays} days remaining`
                : t('subscriptions.noExpiry')}
            </Text>
            <Text style={{ color: palette.textSecondary, fontSize: 12, marginTop: 6 }}>
              PGs: {dashboard.usage.propertiesCount} /{' '}
              {dashboard.subscription.plan.maxProperties ?? 'Unlimited'} · Beds:{' '}
              {dashboard.usage.bedsCount} / {dashboard.subscription.plan.maxBeds ?? 'Unlimited'}
            </Text>
          </MobileCard>

          {checkoutInfo ? (
            <MobileCard style={styles.card}>
              <Text testID="mobile-sub-checkout-info" style={{ color: palette.primary }}>
                {checkoutInfo}
              </Text>
            </MobileCard>
          ) : null}

          {dashboard.availablePlans.map((plan) => {
            const isCurrent = plan.id === dashboard.subscription.plan.id;
            const amount =
              billingCycle === 'yearly'
                ? Number(plan.yearlyPriceInr)
                : Number(plan.monthlyPriceInr);
            return (
              <MobileCard key={plan.id} style={styles.card}>
                <Text style={[styles.cardTitle, { color: palette.textPrimary }]}>
                  {plan.name} — {amount === 0 ? 'Free' : formatCurrency(amount)}
                </Text>
                <Text style={{ color: palette.textSecondary, fontSize: 12 }}>{plan.tagline}</Text>
                {canManage && !isCurrent && amount > 0 ? (
                  <MobileButton
                    testID={`mobile-sub-upgrade-${plan.code}`}
                    label={busyPlan === plan.code ? 'Starting...' : t('subscriptions.upgradeBtn')}
                    onPress={() => void handleUpgrade(plan)}
                  />
                ) : null}
              </MobileCard>
            );
          })}
        </>
      ) : null}
    </ResponsiveScreen>
  );
}

export default function MobileSubscriptionRoute() {
  return <MobileSubscriptionScreen />;
}

const styles = StyleSheet.create({
  card: { gap: 8 },
  heading: { fontSize: 18, fontWeight: '700' },
  sub: { fontSize: 13 },
  cardTitle: { fontSize: 15, fontWeight: '700' },
  cycleRow: { flexDirection: 'row', gap: 8, marginTop: 6 },
});
