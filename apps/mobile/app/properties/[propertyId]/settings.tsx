import { ApiClientError, type RoomorahApiClient } from '@roomorah/api-client';
import type { FoodAvailability } from '@roomorah/shared-types';
import { propertySettingsSchema } from '@roomorah/validation';
import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';
import { MobileButton } from '../../../src/components/MobileButton';
import { MobileCard } from '../../../src/components/MobileCard';
import { MobileInput } from '../../../src/components/MobileInput';
import { PreferenceBar } from '../../../src/components/PreferenceBar';
import { ResponsiveScreen } from '../../../src/components/ResponsiveLayout';
import { MobileErrorState, MobileLoadingState } from '../../../src/components/StateView';
import { useMobileAuth } from '../../../src/contexts/MobileAuthContext';
import { useMobileLocale } from '../../../src/contexts/MobileLocaleContext';
import { useMobileTheme } from '../../../src/contexts/MobileThemeContext';
import { mobileApiClient } from '../../../src/lib/api';
import { spacing } from '../../../src/theme/tokens';

const FOOD_OPTIONS: readonly FoodAvailability[] = ['available', 'not_available', 'optional'];

export function PropertySettingsMobileScreen({
  client = mobileApiClient,
  overridePropertyId,
}: {
  client?: RoomorahApiClient;
  overridePropertyId?: string;
}) {
  const params = useLocalSearchParams<{ propertyId?: string }>();
  const propertyId = overridePropertyId ?? String(params.propertyId ?? '');
  const { palette } = useMobileTheme();
  const { t } = useMobileLocale();
  const { hasPermission } = useMobileAuth();

  const canEdit = hasPermission('property_settings.manage');

  const [checkInPolicy, setCheckInPolicy] = useState('12:00 PM');
  const [checkOutPolicy, setCheckOutPolicy] = useState('11:00 AM');
  const [visitorPolicy, setVisitorPolicy] = useState('');
  const [foodAvailable, setFoodAvailable] = useState<FoodAvailability>('optional');
  const [wifiAvailable, setWifiAvailable] = useState(true);
  const [laundryAvailable, setLaundryAvailable] = useState(false);
  const [parkingAvailable, setParkingAvailable] = useState(false);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadSettings = useCallback(async () => {
    if (!propertyId) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await client.getPropertySettings(propertyId);
      const s = res.data.settings;
      setCheckInPolicy(s.checkInPolicy);
      setCheckOutPolicy(s.checkOutPolicy);
      setVisitorPolicy(s.visitorPolicy ?? '');
      setFoodAvailable(s.foodAvailable);
      setWifiAvailable(s.wifiAvailable);
      setLaundryAvailable(s.laundryAvailable);
      setParkingAvailable(s.parkingAvailable);
    } catch (error) {
      setErrorMsg(error instanceof ApiClientError ? error.message : t('mobile.home.disconnected'));
    } finally {
      setLoading(false);
    }
  }, [client, propertyId, t]);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const handleSave = async () => {
    setErrorMsg(null);
    setStatusMessage(null);
    const parsed = propertySettingsSchema.safeParse({
      checkInPolicy,
      checkOutPolicy,
      visitorPolicy,
      foodAvailable,
      wifiAvailable,
      laundryAvailable,
      parkingAvailable,
    });
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message ?? 'Validation error');
      return;
    }

    setSaving(true);
    try {
      await client.upsertPropertySettings(propertyId, parsed.data);
      setStatusMessage(t('propSettings.savedToast'));
    } catch (error) {
      setErrorMsg(error instanceof ApiClientError ? error.message : t('contact.form.errorDesc'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <ResponsiveScreen>
      <PreferenceBar />

      {loading ? <MobileLoadingState label={t('common.loading')} /> : null}

      {!loading && errorMsg ? (
        <MobileErrorState title={t('propSettings.title')} description={errorMsg} />
      ) : null}

      {!loading ? (
        <MobileCard style={styles.card}>
          <Text style={[styles.title, { color: palette.textPrimary }]}>
            {t('propSettings.title')}
          </Text>

          {statusMessage ? (
            <Text style={{ fontSize: 13, fontWeight: '700', color: palette.successText }}>
              {statusMessage}
            </Text>
          ) : null}

          <MobileInput
            testID="mobile-settings-checkin"
            label={t('propSettings.checkIn')}
            value={checkInPolicy}
            onChangeText={setCheckInPolicy}
          />
          <MobileInput
            testID="mobile-settings-checkout"
            label={t('propSettings.checkOut')}
            value={checkOutPolicy}
            onChangeText={setCheckOutPolicy}
          />
          <MobileInput
            testID="mobile-settings-visitor"
            label={t('propSettings.visitorPolicy')}
            value={visitorPolicy}
            onChangeText={setVisitorPolicy}
          />

          <Text style={[styles.label, { color: palette.textPrimary }]}>
            {t('propSettings.foodAvailability')}
          </Text>
          <View style={styles.group}>
            {FOOD_OPTIONS.map((option) => (
              <MobileButton
                key={option}
                label={t(`propSettings.food.${option}` as Parameters<typeof t>[0])}
                variant={foodAvailable === option ? 'primary' : 'outline'}
                onPress={() => setFoodAvailable(option)}
              />
            ))}
          </View>

          <View style={styles.switchRow}>
            <Text style={[styles.switchLabel, { color: palette.textPrimary }]}>
              {t('propSettings.wifi')}
            </Text>
            <Switch value={wifiAvailable} onValueChange={setWifiAvailable} />
          </View>
          <View style={styles.switchRow}>
            <Text style={[styles.switchLabel, { color: palette.textPrimary }]}>
              {t('propSettings.laundry')}
            </Text>
            <Switch value={laundryAvailable} onValueChange={setLaundryAvailable} />
          </View>
          <View style={styles.switchRow}>
            <Text style={[styles.switchLabel, { color: palette.textPrimary }]}>
              {t('propSettings.parking')}
            </Text>
            <Switch value={parkingAvailable} onValueChange={setParkingAvailable} />
          </View>

          {canEdit ? (
            <MobileButton
              testID="mobile-settings-save-btn"
              label={saving ? t('common.loading') : t('propSettings.save')}
              disabled={saving}
              onPress={() => void handleSave()}
            />
          ) : null}
        </MobileCard>
      ) : null}
    </ResponsiveScreen>
  );
}

export default function PropertySettingsRoute() {
  return <PropertySettingsMobileScreen />;
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.sm,
  },
  title: {
    fontSize: 20,
    fontWeight: '700',
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
  },
  group: {
    gap: spacing.xs,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
  },
  switchLabel: {
    fontSize: 14,
    fontWeight: '500',
  },
});
