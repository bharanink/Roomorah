import { ApiClientError, type RoomorahApiClient } from '@roomorah/api-client';
import type { PropertyData, PropertySettingsData } from '@roomorah/shared-types';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { MobileButton } from '../../src/components/MobileButton';
import { MobileCard } from '../../src/components/MobileCard';
import { PreferenceBar } from '../../src/components/PreferenceBar';
import { ResponsiveScreen } from '../../src/components/ResponsiveLayout';
import { MobileErrorState, MobileLoadingState } from '../../src/components/StateView';
import { useMobileAuth } from '../../src/contexts/MobileAuthContext';
import { useMobileLocale } from '../../src/contexts/MobileLocaleContext';
import { useMobileTheme } from '../../src/contexts/MobileThemeContext';
import { mobileApiClient } from '../../src/lib/api';
import { spacing } from '../../src/theme/tokens';

export function PropertyDetailsMobileScreen({
  client = mobileApiClient,
  overridePropertyId,
}: {
  client?: RoomorahApiClient;
  overridePropertyId?: string;
}) {
  const params = useLocalSearchParams<{ propertyId?: string }>();
  const propertyId = overridePropertyId ?? String(params.propertyId ?? '');
  const router = useRouter();
  const { palette } = useMobileTheme();
  const { t } = useLocaleShim();
  const { hasPermission } = useMobileAuth();

  const [property, setProperty] = useState<PropertyData | null>(null);
  const [settings, setSettings] = useState<PropertySettingsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadDetails = useCallback(async () => {
    if (!propertyId) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const propRes = await client.getProperty(propertyId);
      setProperty(propRes.data.property);
      if (hasPermission('property_settings.view')) {
        const sRes = await client.getPropertySettings(propertyId);
        setSettings(sRes.data.settings);
      }
    } catch (error) {
      setErrorMsg(error instanceof ApiClientError ? error.message : t('mobile.home.disconnected'));
    } finally {
      setLoading(false);
    }
  }, [client, propertyId, hasPermission, t]);

  useEffect(() => {
    void loadDetails();
  }, [loadDetails]);

  return (
    <ResponsiveScreen>
      <PreferenceBar />

      {loading ? <MobileLoadingState label={t('common.loading')} /> : null}

      {!loading && errorMsg ? (
        <MobileErrorState
          title={t('properties.details')}
          description={errorMsg}
          retryLabel={t('common.retry')}
          onRetry={() => void loadDetails()}
        />
      ) : null}

      {!loading && property ? (
        <MobileCard style={styles.card}>
          <Text style={[styles.code, { color: palette.primary }]}>
            {property.propertyCode} •{' '}
            {t(`properties.status.${property.status}` as Parameters<typeof t>[0])}
          </Text>
          <Text style={[styles.title, { color: palette.textPrimary }]}>
            {property.propertyName}
          </Text>
          <Text style={[styles.body, { color: palette.textSecondary }]}>
            {property.addressLine1}, {property.city}, {property.state} - {property.postalCode}
          </Text>
          <Text style={[styles.body, { color: palette.textSecondary }]}>
            {property.contactPerson} • {property.contactPhone}
          </Text>

          {settings ? (
            <Text style={[styles.body, { color: palette.textMuted }]}>
              {t('propSettings.checkIn')}: {settings.checkInPolicy} | {t('propSettings.checkOut')}:{' '}
              {settings.checkOutPolicy}
            </Text>
          ) : null}

          {hasPermission('property_settings.view') ? (
            <MobileButton
              testID="mobile-open-prop-settings-btn"
              label={t('properties.settings')}
              onPress={() => router.push(`/properties/${property.id}/settings`)}
            />
          ) : null}
        </MobileCard>
      ) : null}
    </ResponsiveScreen>
  );
}

function useLocaleShim() {
  return useMobileLocale();
}

export default function PropertyDetailsRoute() {
  return <PropertyDetailsMobileScreen />;
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.xs,
  },
  code: {
    fontSize: 12,
    fontWeight: '700',
  },
  title: {
    fontSize: 20,
    fontWeight: '700',
  },
  body: {
    fontSize: 14,
    lineHeight: 20,
  },
});
