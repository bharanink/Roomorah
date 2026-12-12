import { ApiClientError, type RoomorahApiClient } from '@roomorah/api-client';
import type { AvailabilityBedSlot, TenantData } from '@roomorah/shared-types';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { MobileButton } from '../../src/components/MobileButton';
import { MobileCard } from '../../src/components/MobileCard';
import { MobileInput } from '../../src/components/MobileInput';
import { PreferenceBar } from '../../src/components/PreferenceBar';
import { ResponsiveScreen } from '../../src/components/ResponsiveLayout';
import { MobileLoadingState } from '../../src/components/StateView';
import { useMobileLocale } from '../../src/contexts/MobileLocaleContext';
import { useMobileTheme } from '../../src/contexts/MobileThemeContext';
import { mobileApiClient } from '../../src/lib/api';
import { spacing } from '../../src/theme/tokens';

function getTodayIso(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export function NewAllocationMobileScreen({
  client = mobileApiClient,
}: {
  client?: RoomorahApiClient;
}) {
  const router = useRouter();
  const { palette } = useMobileTheme();
  const { t, formatCurrency } = useMobileLocale();

  const [beds, setBeds] = useState<readonly AvailabilityBedSlot[]>([]);
  const [tenants, setTenants] = useState<readonly TenantData[]>([]);
  const [selectedBedId, setSelectedBedId] = useState('');
  const [selectedTenantId, setSelectedTenantId] = useState('');
  const [startDate, setStartDate] = useState(getTodayIso());
  const [agreedMonthlyRent, setAgreedMonthlyRent] = useState('');
  const [securityDeposit, setSecurityDeposit] = useState('0.00');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadBootstrap = useCallback(async () => {
    setLoading(true);
    try {
      const [availRes, tenantRes] = await Promise.all([
        client.getAvailabilityOverview({ status: 'available' }),
        client.listTenants({ status: 'active', limit: 30 }),
      ]);
      setBeds(availRes.data.beds);
      const unallocated = tenantRes.data.items.filter((item) => !item.currentAllocation);
      setTenants(unallocated);
      if (availRes.data.beds[0]) {
        setSelectedBedId(availRes.data.beds[0].bedId);
        setAgreedMonthlyRent(availRes.data.beds[0].monthlyRent);
        setSecurityDeposit(availRes.data.beds[0].securityDeposit ?? '0.00');
      }
      if (unallocated[0]) {
        setSelectedTenantId(unallocated[0].id);
      }
    } catch (error) {
      setErrorMsg(error instanceof ApiClientError ? error.message : t('mobile.home.disconnected'));
    } finally {
      setLoading(false);
    }
  }, [client, t]);

  useEffect(() => {
    void loadBootstrap();
  }, [loadBootstrap]);

  const handleSubmit = async () => {
    if (!selectedBedId || !selectedTenantId) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await client.createAllocation({
        bedId: selectedBedId,
        tenantId: selectedTenantId,
        startDate,
        agreedMonthlyRent,
        securityDeposit: securityDeposit || '0.00',
      });
      router.replace(`/allocations/${res.data.allocation.id}`);
    } catch (error) {
      setErrorMsg(error instanceof ApiClientError ? error.message : t('mobile.home.disconnected'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ResponsiveScreen>
      <PreferenceBar />
      {loading ? <MobileLoadingState label={t('common.loading')} /> : null}
      {!loading ? (
        <MobileCard style={styles.card}>
          <Text style={[styles.title, { color: palette.textPrimary }]}>
            {t('allocations.wizard.title')}
          </Text>
          {errorMsg ? <Text style={{ color: palette.errorText }}>{errorMsg}</Text> : null}

          <Text style={[styles.sectionLabel, { color: palette.textPrimary }]}>
            {t('allocations.wizard.selectBed')}
          </Text>
          <View style={styles.chipRow}>
            {beds.map((bed) => (
              <MobileButton
                key={bed.bedId}
                label={`${bed.roomNumber} · ${bed.bedLabel} (${formatCurrency(Number(bed.monthlyRent))})`}
                variant={selectedBedId === bed.bedId ? 'primary' : 'outline'}
                onPress={() => {
                  setSelectedBedId(bed.bedId);
                  setAgreedMonthlyRent(bed.monthlyRent);
                  setSecurityDeposit(bed.securityDeposit ?? '0.00');
                }}
              />
            ))}
          </View>

          <Text style={[styles.sectionLabel, { color: palette.textPrimary }]}>
            {t('allocations.wizard.selectTenant')}
          </Text>
          <View style={styles.chipRow}>
            {tenants.map((ten) => (
              <MobileButton
                key={ten.id}
                label={`${ten.fullName} (${ten.tenantCode})`}
                variant={selectedTenantId === ten.id ? 'primary' : 'outline'}
                onPress={() => setSelectedTenantId(ten.id)}
              />
            ))}
          </View>

          <MobileInput
            label={t('allocations.wizard.startDate')}
            value={startDate}
            onChangeText={setStartDate}
            testID="mobile-alloc-start-input"
          />
          <MobileInput
            label={t('allocations.wizard.agreedMonthlyRent')}
            value={agreedMonthlyRent}
            onChangeText={setAgreedMonthlyRent}
            testID="mobile-alloc-rent-input"
          />
          <MobileInput
            label={t('allocations.wizard.securityDeposit')}
            value={securityDeposit}
            onChangeText={setSecurityDeposit}
          />

          <MobileButton
            testID="mobile-alloc-submit-btn"
            label={t('allocations.wizard.confirmBtn')}
            disabled={!selectedBedId || !selectedTenantId || submitting}
            onPress={() => void handleSubmit()}
          />
        </MobileCard>
      ) : null}
    </ResponsiveScreen>
  );
}

export default NewAllocationMobileScreen;

const styles = StyleSheet.create({
  card: {
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
  },
  sectionLabel: {
    fontSize: 13,
    fontWeight: '700',
    marginTop: spacing.xs,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
});
