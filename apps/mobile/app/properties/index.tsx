import { ApiClientError, type RoomorahApiClient } from '@roomorah/api-client';
import type { PropertyData, PropertyStatus } from '@roomorah/shared-types';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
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

export function PropertiesListMobileScreen({
  client = mobileApiClient,
}: {
  client?: RoomorahApiClient;
}) {
  const router = useRouter();
  const { palette } = useMobileTheme();
  const { t } = useMobileLocale();
  const { hasPermission } = useMobileAuth();

  const [properties, setProperties] = useState<readonly PropertyData[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<PropertyStatus | ''>('');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const canCreate = hasPermission('properties.create');

  const loadProperties = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await client.listProperties({ search, status: statusFilter });
      setProperties(res.data.properties);
    } catch (error) {
      setErrorMsg(error instanceof ApiClientError ? error.message : t('mobile.home.disconnected'));
    } finally {
      setLoading(false);
    }
  }, [client, search, statusFilter, t]);

  useEffect(() => {
    void loadProperties();
  }, [loadProperties]);

  return (
    <ResponsiveScreen>
      <PreferenceBar />

      <MobileCard style={styles.headerCard}>
        <Text style={[styles.title, { color: palette.textPrimary }]}>{t('properties.title')}</Text>
        <Text style={[styles.subtitle, { color: palette.textSecondary }]}>
          {t('properties.subtitle')}
        </Text>
        {canCreate ? (
          <MobileButton
            testID="mobile-add-property-btn"
            label={t('properties.add')}
            onPress={() => router.push('/properties/new')}
          />
        ) : null}
        <MobileInput
          testID="mobile-properties-search"
          label={t('common.search')}
          placeholder={t('properties.searchPlaceholder')}
          value={search}
          onChangeText={setSearch}
        />
        <View style={styles.filterRow}>
          {(['', 'active', 'inactive', 'under_maintenance'] as const).map((status) => (
            <MobileButton
              key={status || 'all'}
              label={
                status
                  ? t(`properties.status.${status}` as Parameters<typeof t>[0])
                  : t('properties.filterAll')
              }
              variant={statusFilter === status ? 'primary' : 'outline'}
              onPress={() => setStatusFilter(status)}
            />
          ))}
        </View>
      </MobileCard>

      {loading ? <MobileLoadingState label={t('common.loading')} /> : null}

      {!loading && errorMsg ? (
        <MobileErrorState
          title={t('properties.title')}
          description={errorMsg}
          retryLabel={t('common.retry')}
          onRetry={() => void loadProperties()}
        />
      ) : null}

      {!loading && !errorMsg && properties.length === 0 ? (
        <MobileCard style={styles.emptyCard}>
          <Text style={[styles.emptyTitle, { color: palette.textPrimary }]}>
            {t('properties.emptyTitle')}
          </Text>
          <Text style={[styles.subtitle, { color: palette.textSecondary }]}>
            {t('properties.emptyDesc')}
          </Text>
        </MobileCard>
      ) : null}

      {!loading && !errorMsg
        ? properties.map((property) => (
            <MobileCard key={property.id} style={styles.propCard}>
              <Text style={[styles.propCode, { color: palette.primary }]}>
                {property.propertyCode} •{' '}
                {t(`properties.status.${property.status}` as Parameters<typeof t>[0])}
              </Text>
              <Text style={[styles.propName, { color: palette.textPrimary }]}>
                {property.propertyName}
              </Text>
              <Text style={[styles.subtitle, { color: palette.textSecondary }]}>
                {property.city}, {property.state}
              </Text>
              <MobileButton
                testID={`mobile-prop-details-${property.propertyCode}`}
                label={t('properties.details')}
                variant="outline"
                onPress={() => router.push(`/properties/${property.id}`)}
              />
            </MobileCard>
          ))
        : null}
    </ResponsiveScreen>
  );
}

export default function PropertiesListRoute() {
  return <PropertiesListMobileScreen />;
}

const styles = StyleSheet.create({
  headerCard: {
    gap: spacing.sm,
  },
  title: {
    fontSize: 20,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 13,
    lineHeight: 19,
  },
  filterRow: {
    gap: spacing.xs,
  },
  emptyCard: {
    gap: spacing.xs,
    alignItems: 'center',
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
  },
  propCard: {
    gap: spacing.xs,
  },
  propCode: {
    fontSize: 12,
    fontWeight: '700',
  },
  propName: {
    fontSize: 17,
    fontWeight: '700',
  },
});
