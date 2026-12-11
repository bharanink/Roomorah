import { ApiClientError, type RoomorahApiClient } from '@roomorah/api-client';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { MobileButton } from '../src/components/MobileButton';
import { MobileCard } from '../src/components/MobileCard';
import { PreferenceBar } from '../src/components/PreferenceBar';
import { ResponsiveScreen, getResponsiveLayoutMetrics } from '../src/components/ResponsiveLayout';
import { MobileErrorState, MobileLoadingState } from '../src/components/StateView';
import { useMobileAuth } from '../src/contexts/MobileAuthContext';
import { useMobileLocale } from '../src/contexts/MobileLocaleContext';
import { useMobileTheme } from '../src/contexts/MobileThemeContext';
import { mobileApiClient } from '../src/lib/api';
import { spacing } from '../src/theme/tokens';

type ConnectionState =
  | { status: 'loading' }
  | { status: 'connected'; version: string; environment: string }
  | { status: 'offline'; message: string }
  | { status: 'error'; message: string };

export function HomeWorkspaceScreen({ client = mobileApiClient }: { client?: RoomorahApiClient }) {
  const router = useRouter();
  const { palette } = useMobileTheme();
  const { t, formatCurrency } = useMobileLocale();
  const {
    status,
    user,
    organizations,
    activeWorkspace,
    hasPermission,
    switchOrganization,
    logout,
    logoutAll,
  } = useMobileAuth();
  const { width } = useWindowDimensions();
  const metrics = getResponsiveLayoutMetrics(width);

  const [connection, setConnection] = useState<ConnectionState>({ status: 'loading' });

  const checkApiStatus = useCallback(async () => {
    setConnection({ status: 'loading' });
    try {
      const versionRes = await client.getVersion();
      setConnection({
        status: 'connected',
        version: versionRes.data.version,
        environment: versionRes.data.environment,
      });
    } catch (error) {
      if (
        error instanceof ApiClientError &&
        (error.kind === 'network' || error.kind === 'timeout')
      ) {
        setConnection({
          status: 'offline',
          message: t('common.offlineDescription'),
        });
        return;
      }
      setConnection({
        status: 'error',
        message: error instanceof Error ? error.message : t('mobile.home.disconnected'),
      });
    }
  }, [client, t]);

  useEffect(() => {
    void checkApiStatus();
  }, [checkApiStatus]);

  const handleLogout = async () => {
    await logout();
    router.replace('/login');
  };

  return (
    <ResponsiveScreen>
      <PreferenceBar />

      {status === 'authenticated' && user && activeWorkspace ? (
        <MobileCard style={styles.apiCard}>
          <Text style={[styles.cardTitle, { color: palette.textPrimary }]}>
            {t('workspace.dashboard.title', { orgName: activeWorkspace.organization.name })}
          </Text>
          <Text style={{ fontSize: 13, color: palette.textSecondary }}>
            {user.fullName} • {activeWorkspace.role.displayName}
          </Text>
          <Text style={{ fontSize: 12, color: palette.textMuted }}>
            {t('workspace.dashboard.emailStatus')}:{' '}
            {user.emailVerifiedAt
              ? t('workspace.dashboard.verified')
              : t('workspace.dashboard.unverified')}
          </Text>

          {!user.emailVerifiedAt ? (
            <MobileButton
              label={t('auth.verify.submit')}
              variant="outline"
              onPress={() => router.push('/verify-email')}
            />
          ) : null}

          {organizations.length > 1 ? (
            <View style={{ gap: 8 }}>
              <Text style={{ fontSize: 12, fontWeight: '700', color: palette.textMuted }}>
                {t('workspace.org.switch')}
              </Text>
              {organizations.map((org) => (
                <MobileButton
                  key={org.id}
                  label={org.name}
                  variant={org.id === activeWorkspace.organization.id ? 'primary' : 'outline'}
                  onPress={() => void switchOrganization(org.id)}
                />
              ))}
            </View>
          ) : null}

          {hasPermission('onboarding.view') ? (
            <MobileButton
              testID="mobile-nav-onboarding-btn"
              label={t('workspace.nav.onboarding')}
              onPress={() => router.push('/onboarding')}
            />
          ) : null}

          {hasPermission('business_profile.view') ? (
            <MobileButton
              testID="mobile-nav-business-btn"
              label={t('workspace.nav.businessProfile')}
              variant="outline"
              onPress={() => router.push('/business-profile')}
            />
          ) : null}

          {hasPermission('properties.view') ? (
            <MobileButton
              testID="mobile-nav-properties-btn"
              label={t('workspace.nav.properties')}
              variant="outline"
              onPress={() => router.push('/properties')}
            />
          ) : null}

          <MobileButton
            testID="mobile-logout-btn"
            label={t('auth.logout')}
            variant="outline"
            onPress={() => void handleLogout()}
          />
          <MobileButton
            testID="mobile-logout-all-btn"
            label={t('auth.logoutAll')}
            variant="outline"
            onPress={() => void logoutAll().then(() => router.replace('/login'))}
          />
        </MobileCard>
      ) : (
        <View
          style={[
            styles.banner,
            { backgroundColor: palette.warningBg, borderColor: palette.warningText },
          ]}
        >
          <Text style={[styles.bannerText, { color: palette.warningText }]}>
            {t('auth.login.realSubtitle')}
          </Text>
        </View>
      )}

      <View style={metrics.isTablet ? styles.gridRow : styles.gridColumn}>
        <MobileCard style={metrics.isTablet ? styles.halfCard : undefined}>
          <Text style={[styles.metricLabel, { color: palette.textMuted }]}>
            {t('preview.kpi.totalBeds')}
          </Text>
          <Text style={[styles.metricValue, { color: palette.textPrimary }]}>48</Text>
        </MobileCard>

        <MobileCard style={metrics.isTablet ? styles.halfCard : undefined}>
          <Text style={[styles.metricLabel, { color: palette.textMuted }]}>
            {t('preview.kpi.pendingRent')}
          </Text>
          <Text style={[styles.metricValue, { color: palette.textPrimary }]}>
            {formatCurrency(15500)}
          </Text>
        </MobileCard>
      </View>

      <MobileCard style={styles.apiCard}>
        <Text style={[styles.cardTitle, { color: palette.textPrimary }]}>
          {t('mobile.home.apiStatus')}
        </Text>

        {connection.status === 'loading' && (
          <MobileLoadingState label={t('mobile.home.checking')} />
        )}

        {connection.status === 'connected' && (
          <View
            testID="mobile-api-connected"
            style={[
              styles.statusPill,
              { backgroundColor: palette.successBg, borderColor: palette.successText },
            ]}
          >
            <Text style={[styles.statusText, { color: palette.successText }]}>
              {t('mobile.home.connected', { version: connection.version })}
            </Text>
          </View>
        )}

        {connection.status === 'offline' && (
          <MobileErrorState
            title={t('common.offlineTitle')}
            description={connection.message}
            retryLabel={t('common.retry')}
            onRetry={() => void checkApiStatus()}
          />
        )}

        {connection.status === 'error' && (
          <MobileErrorState
            title={t('mobile.home.disconnected')}
            description={connection.message}
            retryLabel={t('common.retry')}
            onRetry={() => void checkApiStatus()}
          />
        )}

        <MobileButton
          testID="mobile-check-api-btn"
          label={t('mobile.home.checkConnection')}
          variant="outline"
          onPress={() => void checkApiStatus()}
        />
      </MobileCard>

      {status !== 'authenticated' ? (
        <View style={styles.navActions}>
          <MobileButton label={t('nav.login')} onPress={() => router.push('/login')} />
          <MobileButton
            label={t('nav.register')}
            variant="outline"
            onPress={() => router.push('/register')}
          />
        </View>
      ) : null}
    </ResponsiveScreen>
  );
}

export default function HomeRoute() {
  return <HomeWorkspaceScreen />;
}

const styles = StyleSheet.create({
  banner: {
    borderWidth: 1,
    borderRadius: 12,
    padding: spacing.sm + 4,
  },
  bannerText: {
    fontSize: 13,
    fontWeight: '600',
  },
  gridRow: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  gridColumn: {
    gap: spacing.md,
  },
  halfCard: {
    flex: 1,
  },
  metricLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  metricValue: {
    marginTop: 6,
    fontSize: 22,
    fontWeight: '800',
  },
  apiCard: {
    gap: spacing.sm + 4,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  statusPill: {
    borderWidth: 1,
    borderRadius: 12,
    padding: spacing.sm + 4,
  },
  statusText: {
    fontSize: 14,
    fontWeight: '600',
  },
  navActions: {
    gap: spacing.sm,
  },
});
