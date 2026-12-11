import { ApiClientError, type RoomorahApiClient } from '@roomorah/api-client';
import type { OnboardingStatePayload } from '@roomorah/shared-types';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { MobileButton } from '../src/components/MobileButton';
import { MobileCard } from '../src/components/MobileCard';
import { PreferenceBar } from '../src/components/PreferenceBar';
import { ResponsiveScreen } from '../src/components/ResponsiveLayout';
import { MobileErrorState, MobileLoadingState } from '../src/components/StateView';
import { useMobileAuth } from '../src/contexts/MobileAuthContext';
import { useMobileLocale } from '../src/contexts/MobileLocaleContext';
import { useMobileTheme } from '../src/contexts/MobileThemeContext';
import { mobileApiClient } from '../src/lib/api';
import { radius, spacing } from '../src/theme/tokens';

export function OnboardingMobileScreen({
  client = mobileApiClient,
}: {
  client?: RoomorahApiClient;
}) {
  const router = useRouter();
  const { palette } = useMobileTheme();
  const { t } = useMobileLocale();
  const { hasPermission } = useMobileAuth();

  const [state, setState] = useState<OnboardingStatePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [completing, setCompleting] = useState(false);

  const loadState = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await client.getOnboarding();
      setState(res.data);
    } catch (error) {
      setErrorMsg(error instanceof ApiClientError ? error.message : t('mobile.home.disconnected'));
    } finally {
      setLoading(false);
    }
  }, [client, t]);

  useEffect(() => {
    void loadState();
  }, [loadState]);

  const handleComplete = async () => {
    setCompleting(true);
    setErrorMsg(null);
    try {
      await client.completeOnboarding();
      await loadState();
      router.replace('/home');
    } catch (error) {
      setErrorMsg(
        error instanceof ApiClientError ? error.message : t('onboarding.missingRequirements'),
      );
    } finally {
      setCompleting(false);
    }
  };

  const readyToComplete = Boolean(
    state?.businessProfile && state.properties.length > 0 && state.organizationPreferences,
  );

  return (
    <ResponsiveScreen>
      <PreferenceBar />

      <MobileCard>
        <Text style={[styles.heading, { color: palette.textPrimary }]}>
          {t('onboarding.title')}
        </Text>
        <Text style={[styles.subtext, { color: palette.textSecondary }]}>
          {t('onboarding.step1.desc')}
        </Text>
      </MobileCard>

      {loading ? <MobileLoadingState label={t('common.loading')} /> : null}

      {!loading && errorMsg ? (
        <MobileErrorState
          title={t('onboarding.title')}
          description={errorMsg}
          retryLabel={t('common.retry')}
          onRetry={() => void loadState()}
        />
      ) : null}

      {!loading && state ? (
        <MobileCard style={styles.section}>
          <View
            style={[styles.badge, { backgroundColor: palette.subtle, borderColor: palette.border }]}
          >
            <Text style={{ fontSize: 12, fontWeight: '700', color: palette.primary }}>
              {t('onboarding.stepOf', { current: state.progress.currentStep, total: 6 })}
            </Text>
          </View>

          <Text style={[styles.statusLine, { color: palette.textPrimary }]}>
            {t('onboarding.step2.title')}:{' '}
            {state.businessProfile ? state.businessProfile.displayName : 'Pending'}
          </Text>
          <Text style={[styles.statusLine, { color: palette.textPrimary }]}>
            {t('onboarding.step3.title')}: {state.properties.length}
          </Text>
          <Text style={[styles.statusLine, { color: palette.textPrimary }]}>
            {t('onboarding.step5.title')}:{' '}
            {state.organizationPreferences
              ? state.organizationPreferences.receiptDisplayName
              : 'Pending'}
          </Text>

          {hasPermission('business_profile.view') ? (
            <MobileButton
              testID="mobile-onboarding-profile-btn"
              label={t('onboarding.step2.title')}
              variant="outline"
              onPress={() => router.push('/business-profile')}
            />
          ) : null}

          {hasPermission('properties.create') ? (
            <MobileButton
              testID="mobile-onboarding-add-prop-btn"
              label={t('onboarding.step3.title')}
              variant="outline"
              onPress={() => router.push('/properties/new')}
            />
          ) : null}

          {hasPermission('properties.view') ? (
            <MobileButton
              testID="mobile-onboarding-props-btn"
              label={t('workspace.nav.properties')}
              variant="outline"
              onPress={() => router.push('/properties')}
            />
          ) : null}

          {hasPermission('onboarding.manage') ? (
            <MobileButton
              testID="mobile-onboarding-complete-btn"
              label={t('onboarding.completeBtn')}
              disabled={!readyToComplete || completing}
              onPress={() => void handleComplete()}
            />
          ) : null}
        </MobileCard>
      ) : null}
    </ResponsiveScreen>
  );
}

export default function OnboardingRoute() {
  return <OnboardingMobileScreen />;
}

const styles = StyleSheet.create({
  heading: {
    fontSize: 20,
    fontWeight: '700',
  },
  subtext: {
    fontSize: 13,
    lineHeight: 20,
    marginTop: 4,
  },
  section: {
    gap: spacing.sm,
  },
  badge: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
  },
  statusLine: {
    fontSize: 14,
    fontWeight: '600',
  },
});
