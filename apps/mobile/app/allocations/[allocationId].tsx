import { ApiClientError, type RoomorahApiClient } from '@roomorah/api-client';
import type { BedAllocationDetailData } from '@roomorah/shared-types';
import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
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

export function AllocationDetailMobileScreen({
  client = mobileApiClient,
  overrideAllocationId,
}: {
  client?: RoomorahApiClient;
  overrideAllocationId?: string;
}) {
  const params = useLocalSearchParams<{ allocationId?: string }>();
  const allocationId = overrideAllocationId ?? String(params.allocationId ?? '');
  const { palette } = useMobileTheme();
  const { t, formatCurrency } = useMobileLocale();
  const { hasPermission } = useMobileAuth();

  const [allocation, setAllocation] = useState<BedAllocationDetailData | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [checkoutReason, setCheckoutReason] = useState('Notice period completed');
  const [busy, setBusy] = useState(false);

  const canCheckIn = hasPermission('allocations.checkin');
  const canCheckOut = hasPermission('allocations.checkout');

  const loadData = useCallback(async () => {
    if (!allocationId) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await client.getAllocation(allocationId);
      setAllocation(res.data.allocation);
    } catch (error) {
      setErrorMsg(error instanceof ApiClientError ? error.message : t('mobile.home.disconnected'));
    } finally {
      setLoading(false);
    }
  }, [client, allocationId, t]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleCheckIn = async () => {
    if (!allocation) return;
    setBusy(true);
    try {
      await client.checkInAllocation(allocation.id, {
        identityConfirmed: true,
        documentsVerified: true,
        bedAvailabilityConfirmed: true,
        roomConditionConfirmed: true,
      });
      await loadData();
    } catch (error) {
      setErrorMsg(error instanceof ApiClientError ? error.message : t('mobile.home.disconnected'));
    } finally {
      setBusy(false);
    }
  };

  const handleCheckOut = async () => {
    if (!allocation) return;
    setBusy(true);
    try {
      await client.checkOutAllocation(allocation.id, {
        checkoutReason,
        roomCondition: 'good',
      });
      await loadData();
    } catch (error) {
      setErrorMsg(error instanceof ApiClientError ? error.message : t('mobile.home.disconnected'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ResponsiveScreen>
      <PreferenceBar />
      {loading ? <MobileLoadingState label={t('common.loading')} /> : null}
      {errorMsg ? (
        <MobileErrorState
          title={t('allocations.title')}
          description={errorMsg}
          retryLabel={t('common.retry')}
          onRetry={() => void loadData()}
        />
      ) : null}

      {!loading && allocation ? (
        <MobileCard style={styles.card}>
          <Text style={{ fontSize: 12, fontWeight: '700', color: palette.primary }}>
            {allocation.allocationCode} · {t(`allocations.status.${allocation.status}` as const)}
          </Text>
          <Text style={[styles.title, { color: palette.textPrimary }]}>
            {allocation.tenantFullName} ({allocation.tenantCode})
          </Text>
          <Text style={{ fontSize: 14, color: palette.textSecondary }}>
            {allocation.propertyName} · {allocation.buildingName} · {allocation.roomNumber} ·{' '}
            {allocation.bedLabel}
          </Text>
          <Text style={{ fontSize: 14, fontWeight: '700', color: palette.textPrimary }}>
            {formatCurrency(Number(allocation.agreedMonthlyRent))} · Deposit{' '}
            {formatCurrency(Number(allocation.securityDeposit))}
          </Text>

          {(allocation.status === 'reserved' || allocation.status === 'confirmed') && canCheckIn ? (
            <MobileButton
              testID="mobile-alloc-checkin-btn"
              label={t('allocations.actions.checkIn')}
              disabled={busy}
              onPress={() => void handleCheckIn()}
            />
          ) : null}

          {allocation.status === 'checked_in' && canCheckOut ? (
            <>
              <MobileInput
                label={t('allocations.checkout.reason')}
                value={checkoutReason}
                onChangeText={setCheckoutReason}
              />
              <MobileButton
                testID="mobile-alloc-checkout-btn"
                label={t('allocations.actions.checkOut')}
                variant="outline"
                disabled={busy}
                onPress={() => void handleCheckOut()}
              />
            </>
          ) : null}
        </MobileCard>
      ) : null}
    </ResponsiveScreen>
  );
}

export default AllocationDetailMobileScreen;

const styles = StyleSheet.create({
  card: {
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
  },
});
