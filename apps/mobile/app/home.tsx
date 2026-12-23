import { ApiClientError, type RoomorahApiClient } from '@roomorah/api-client';
import type { DashboardOverviewPayload } from '@roomorah/shared-types';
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
  const [selectedPropertyId, setSelectedPropertyId] = useState<string>('');
  const [overview, setOverview] = useState<DashboardOverviewPayload | null>(null);
  const [dashboardLoading, setDashboardLoading] = useState(false);
  const [dashboardError, setDashboardError] = useState<string | null>(null);

  const isTenant = activeWorkspace?.role.name === 'TENANT';
  const canViewOwnerDashboard = !isTenant && hasPermission('owner_dashboard.view');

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

  const loadDashboardOverview = useCallback(async () => {
    if (status !== 'authenticated' || !canViewOwnerDashboard) {
      setOverview(null);
      return;
    }

    setDashboardLoading(true);
    setDashboardError(null);
    try {
      const res = await client.getDashboardOverview({
        propertyId: selectedPropertyId || undefined,
        period: '30d',
      });
      setOverview(res.data);
    } catch (error) {
      setDashboardError(
        error instanceof ApiClientError ? error.message : t('mobile.home.disconnected'),
      );
    } finally {
      setDashboardLoading(false);
    }
  }, [client, status, canViewOwnerDashboard, selectedPropertyId, t]);

  useEffect(() => {
    void checkApiStatus();
  }, [checkApiStatus]);

  useEffect(() => {
    void loadDashboardOverview();
  }, [loadDashboardOverview, activeWorkspace?.organization.id]);

  const handlePropertyFilter = async (nextPropId: string) => {
    setSelectedPropertyId(nextPropId);
    try {
      await client.updateDashboardPreferences({
        selectedPropertyId: nextPropId ? nextPropId : null,
      });
    } catch {
      // Non-blocking preference save
    }
  };

  const handleMarkNotifRead = async (notificationId: string) => {
    try {
      const res = await client.markNotificationRead(notificationId);
      setOverview((prev) =>
        prev
          ? {
              ...prev,
              notifications: {
                items: prev.notifications.items.map((n) =>
                  n.id === notificationId ? { ...n, isRead: true } : n,
                ),
                unreadCount: res.data.unreadCount,
              },
            }
          : prev,
      );
    } catch {
      // Ignore transient errors
    }
  };

  const handleLogout = async () => {
    await logout();
    router.replace('/login');
  };

  return (
    <ResponsiveScreen>
      <PreferenceBar />

      {status === 'authenticated' && user && activeWorkspace ? (
        <>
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

            {organizations.length > 1 ? (
              <View style={{ gap: 8 }}>
                <Text style={{ fontSize: 12, fontWeight: '700', color: palette.textMuted }}>
                  {t('workspace.org.switch')}
                </Text>
                {organizations.map((org) => (
                  <MobileButton
                    key={org.id}
                    testID={`mobile-switch-org-${org.id}`}
                    label={org.name}
                    variant={org.id === activeWorkspace.organization.id ? 'primary' : 'outline'}
                    onPress={() => {
                      setSelectedPropertyId('');
                      void switchOrganization(org.id);
                    }}
                  />
                ))}
              </View>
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

          {isTenant ? (
            <>
              <MobileErrorState
                title={t('dashboard.tenantRestrictedTitle')}
                description={t('dashboard.tenantRestrictedDesc')}
              />
              <MobileCard style={styles.apiCard}>
                <Text style={[styles.cardTitle, { color: palette.textPrimary }]}>
                  {t('tenantHub.title')}
                </Text>
                <Text style={{ fontSize: 13, color: palette.textSecondary }}>
                  {t('tenantHub.subtitle')}
                </Text>
                <MobileButton
                  testID="mobile-tenant-complaints-btn"
                  label={t('tenantHub.openComplaintsCta')}
                  onPress={() => router.push('/complaints')}
                />
              </MobileCard>
            </>
          ) : null}

          {canViewOwnerDashboard ? (
            <>
              {dashboardLoading ? <MobileLoadingState label={t('common.loading')} /> : null}

              {!dashboardLoading && dashboardError ? (
                <MobileErrorState
                  title={t('workspace.nav.overview')}
                  description={dashboardError}
                  retryLabel={t('common.retry')}
                  onRetry={() => void loadDashboardOverview()}
                />
              ) : null}

              {overview ? (
                <>
                  {overview.allPropertiesSummary.length > 0 ? (
                    <MobileCard style={styles.apiCard}>
                      <Text style={[styles.cardTitle, { color: palette.textPrimary }]}>
                        {t('dashboard.topNav.propertyFilter')}
                      </Text>
                      <MobileButton
                        testID="mobile-filter-all-properties"
                        label={t('dashboard.topNav.allProperties')}
                        variant={selectedPropertyId === '' ? 'primary' : 'outline'}
                        onPress={() => void handlePropertyFilter('')}
                      />
                      {overview.allPropertiesSummary.map((prop) => (
                        <MobileButton
                          key={prop.id}
                          testID={`mobile-filter-prop-${prop.propertyCode}`}
                          label={`${prop.propertyName} (${prop.propertyCode})`}
                          variant={selectedPropertyId === prop.id ? 'primary' : 'outline'}
                          onPress={() => void handlePropertyFilter(prop.id)}
                        />
                      ))}
                    </MobileCard>
                  ) : null}

                  <View style={metrics.isTablet ? styles.gridRow : styles.gridColumn}>
                    {overview.kpis.slice(0, 8).map((kpi) => (
                      <MobileCard
                        key={kpi.key}
                        style={metrics.isTablet ? styles.halfCard : undefined}
                      >
                        <Text style={[styles.metricLabel, { color: palette.textMuted }]}>
                          {t(`dashboard.kpi.${kpi.key}` as Parameters<typeof t>[0])}
                        </Text>
                        <Text
                          testID={`mobile-kpi-${kpi.key}`}
                          style={[styles.metricValue, { color: palette.textPrimary }]}
                        >
                          {kpi.availability === 'available' && kpi.value !== null
                            ? String(kpi.value)
                            : kpi.availability === 'restricted'
                              ? t('dashboard.kpi.restricted')
                              : t('dashboard.kpi.pendingPhase', {
                                  phase: kpi.availableAfterPhase ?? 5,
                                })}
                        </Text>
                      </MobileCard>
                    ))}
                  </View>

                  <MobileCard style={styles.apiCard}>
                    <Text style={[styles.cardTitle, { color: palette.textPrimary }]}>
                      {t('dashboard.financial.title')}
                    </Text>
                    {!overview.financialOverview.permitted ? (
                      <Text style={{ fontSize: 13, color: palette.textSecondary }}>
                        {t('dashboard.financial.restrictedDesc')}
                      </Text>
                    ) : (
                      <>
                        <Text
                          style={{ fontSize: 14, fontWeight: '700', color: palette.textPrimary }}
                        >
                          {t('prefs.securityDeposit')}:{' '}
                          {formatCurrency(
                            Number(overview.financialOverview.defaultSecurityDeposit ?? 0),
                          )}
                        </Text>
                        <Text style={{ fontSize: 12, color: palette.textSecondary }}>
                          {t('dashboard.financial.collectedRent')}:{' '}
                          {formatCurrency(
                            Number(overview.financialOverview.totalCollectedRent ?? 0),
                          )}{' '}
                          · {t('dashboard.financial.outstandingRent')}:{' '}
                          {formatCurrency(Number(overview.financialOverview.outstandingRent ?? 0))}
                        </Text>
                        {overview.financialOverview.expenseModuleAvailable ? (
                          <Text style={{ fontSize: 12, color: palette.textSecondary }}>
                            {t('dashboard.financial.expenseTotal')}:{' '}
                            {formatCurrency(
                              Number(overview.financialOverview.monthlyExpenseTotal ?? 0),
                            )}{' '}
                            · {t('dashboard.financial.netBalance')}:{' '}
                            {formatCurrency(
                              Number(overview.financialOverview.netOperatingBalance ?? 0),
                            )}
                          </Text>
                        ) : null}
                      </>
                    )}
                  </MobileCard>

                  <MobileCard style={styles.apiCard}>
                    <Text style={[styles.cardTitle, { color: palette.textPrimary }]}>
                      {t('dashboard.quickActions.title')}
                    </Text>
                    {overview.availableQuickActions.includes('complete_onboarding') ? (
                      <MobileButton
                        testID="mobile-nav-onboarding-btn"
                        label={t('workspace.nav.onboarding')}
                        onPress={() => router.push('/onboarding')}
                      />
                    ) : null}
                    {overview.availableQuickActions.includes('add_property') ? (
                      <MobileButton
                        testID="mobile-quick-add-prop-btn"
                        label={t('dashboard.quickActions.addProperty')}
                        variant="outline"
                        onPress={() => router.push('/properties/new')}
                      />
                    ) : null}
                    {overview.availableQuickActions.includes('view_properties') ? (
                      <MobileButton
                        testID="mobile-nav-properties-btn"
                        label={t('workspace.nav.properties')}
                        variant="outline"
                        onPress={() => router.push('/properties')}
                      />
                    ) : null}
                    {hasPermission('rooms.view') ? (
                      <MobileButton
                        testID="mobile-nav-rooms-btn"
                        label={t('workspace.nav.roomsBeds')}
                        variant="outline"
                        onPress={() => router.push('/rooms')}
                      />
                    ) : null}
                    {hasPermission('tenants.view') ? (
                      <MobileButton
                        testID="mobile-nav-tenants-btn"
                        label={t('workspace.nav.tenants')}
                        variant="outline"
                        onPress={() => router.push('/tenants')}
                      />
                    ) : null}
                    {hasPermission('allocations.view') ? (
                      <MobileButton
                        testID="mobile-nav-allocations-btn"
                        label={t('workspace.nav.allocations')}
                        variant="outline"
                        onPress={() => router.push('/allocations')}
                      />
                    ) : null}
                    {hasPermission('billing.view') ? (
                      <MobileButton
                        testID="mobile-nav-billing-btn"
                        label={t('workspace.nav.rent')}
                        variant="outline"
                        onPress={() => router.push('/billing')}
                      />
                    ) : null}
                    {hasPermission('payments.view') ? (
                      <MobileButton
                        testID="mobile-nav-payments-btn"
                        label={t('workspace.nav.payments')}
                        variant="outline"
                        onPress={() => router.push('/payments')}
                      />
                    ) : null}
                    {hasPermission('expenses.view') || hasPermission('maintenance.manage') ? (
                      <MobileButton
                        testID="mobile-nav-expenses-btn"
                        label={t('workspace.nav.expenses')}
                        variant="outline"
                        onPress={() => router.push('/expenses')}
                      />
                    ) : null}
                    {hasPermission('staff.view') || hasPermission('staff.manage') ? (
                      <MobileButton
                        testID="mobile-nav-staff-btn"
                        label={t('workspace.nav.staff')}
                        variant="outline"
                        onPress={() => router.push('/staff')}
                      />
                    ) : null}
                    {hasPermission('reports.view') ? (
                      <MobileButton
                        testID="mobile-nav-reports-btn"
                        label={t('workspace.nav.reports')}
                        variant="outline"
                        onPress={() => router.push('/reports')}
                      />
                    ) : null}
                    {hasPermission('complaints.view') ||
                    hasPermission('complaints.create') ||
                    hasPermission('complaints.manage') ? (
                      <MobileButton
                        testID="mobile-nav-complaints-btn"
                        label={t('workspace.nav.complaints')}
                        variant="outline"
                        onPress={() => router.push('/complaints')}
                      />
                    ) : null}
                    <MobileButton
                      testID="mobile-nav-marketplace-btn"
                      label={t('nav.findPg')}
                      variant="outline"
                      onPress={() => router.push('/marketplace')}
                    />
                    {hasPermission('subscriptions.view') ? (
                      <MobileButton
                        testID="mobile-nav-subscription-btn"
                        label={t('workspace.nav.subscription')}
                        variant="outline"
                        onPress={() => router.push('/subscription')}
                      />
                    ) : null}
                    {overview.availableQuickActions.includes('edit_business_profile') ? (
                      <MobileButton
                        testID="mobile-nav-business-btn"
                        label={t('workspace.nav.businessProfile')}
                        variant="outline"
                        onPress={() => router.push('/business-profile')}
                      />
                    ) : null}
                  </MobileCard>

                  <MobileCard style={styles.apiCard}>
                    <Text style={[styles.cardTitle, { color: palette.textPrimary }]}>
                      {t('dashboard.notifications.title')} ({overview.notifications.unreadCount})
                    </Text>
                    {overview.notifications.items.length === 0 ? (
                      <Text style={{ fontSize: 13, color: palette.textSecondary }}>
                        {t('dashboard.notifications.empty')}
                      </Text>
                    ) : (
                      overview.notifications.items.map((alert) => (
                        <View key={alert.id} style={styles.alertBox}>
                          <Text
                            style={{ fontSize: 13, fontWeight: '700', color: palette.textPrimary }}
                          >
                            {alert.title}
                          </Text>
                          <Text style={{ fontSize: 12, color: palette.textSecondary }}>
                            {alert.message}
                          </Text>
                          {!alert.isRead ? (
                            <MobileButton
                              testID={`mobile-mark-read-${alert.id}`}
                              label={t('dashboard.notifications.markRead')}
                              variant="outline"
                              onPress={() => void handleMarkNotifRead(alert.id)}
                            />
                          ) : null}
                        </View>
                      ))
                    )}
                  </MobileCard>

                  <MobileCard style={styles.apiCard}>
                    <Text style={[styles.cardTitle, { color: palette.textPrimary }]}>
                      {t('dashboard.activity.title')}
                    </Text>
                    {overview.recentActivities.length === 0 ? (
                      <Text style={{ fontSize: 13, color: palette.textSecondary }}>
                        {t('dashboard.activity.emptyTitle')}
                      </Text>
                    ) : (
                      overview.recentActivities.map((act) => (
                        <Text key={act.id} style={{ fontSize: 12, color: palette.textSecondary }}>
                          {act.action.replace(/_/g, ' ')} • {act.actorName}
                        </Text>
                      ))
                    )}
                  </MobileCard>
                </>
              ) : null}
            </>
          ) : null}
        </>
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
    flexWrap: 'wrap',
    gap: spacing.md,
  },
  gridColumn: {
    gap: spacing.md,
  },
  halfCard: {
    width: '48%',
  },
  metricLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  metricValue: {
    marginTop: 6,
    fontSize: 18,
    fontWeight: '800',
  },
  alertBox: {
    gap: 6,
    paddingVertical: 6,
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
