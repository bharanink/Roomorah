import { useRouter } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { MobileButton } from '../src/components/MobileButton';
import { MobileCard } from '../src/components/MobileCard';
import { PreferenceBar } from '../src/components/PreferenceBar';
import { ResponsiveScreen } from '../src/components/ResponsiveLayout';
import { MobileLoadingState } from '../src/components/StateView';
import { useMobileAuth } from '../src/contexts/MobileAuthContext';
import { useMobileLocale } from '../src/contexts/MobileLocaleContext';
import { useMobileTheme } from '../src/contexts/MobileThemeContext';
import { spacing } from '../src/theme/tokens';

export default function WelcomeScreen() {
  const router = useRouter();
  const { palette } = useMobileTheme();
  const { t } = useMobileLocale();
  const { status, user } = useMobileAuth();

  return (
    <ResponsiveScreen>
      <PreferenceBar />

      <View style={styles.hero}>
        <View style={[styles.badge, { backgroundColor: palette.primary }]}>
          <Text style={[styles.badgeText, { color: palette.primaryText }]}>{t('brand.name')}</Text>
        </View>
        <Text style={[styles.title, { color: palette.textPrimary }]}>
          {t('mobile.welcome.title')}
        </Text>
        <Text style={[styles.subtitle, { color: palette.textSecondary }]}>
          {t('mobile.welcome.subtitle')}
        </Text>
      </View>

      {status === 'loading' ? (
        <MobileLoadingState label={t('common.loading')} />
      ) : (
        <MobileCard style={styles.card}>
          <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>
            {t('brand.tagline')}
          </Text>
          <Text style={[styles.body, { color: palette.textSecondary }]}>
            {user ? `${user.fullName} (${user.email})` : t('brand.subtitle')}
          </Text>
          <View style={styles.actions}>
            <MobileButton
              testID="welcome-marketplace-btn"
              label={t('nav.findPg')}
              variant="outline"
              onPress={() => router.push('/marketplace')}
            />
            {status === 'authenticated' ? (
              <MobileButton
                testID="welcome-home-btn"
                label={t('workspace.nav.dashboard')}
                onPress={() => router.push('/home')}
              />
            ) : (
              <>
                <MobileButton
                  testID="welcome-login-btn"
                  label={t('nav.login')}
                  onPress={() => router.push('/login')}
                />
                <MobileButton
                  testID="welcome-register-btn"
                  label={t('nav.register')}
                  variant="outline"
                  onPress={() => router.push('/register')}
                />
                <MobileButton
                  testID="welcome-home-btn"
                  label={t('mobile.home.title')}
                  variant="outline"
                  onPress={() => router.push('/home')}
                />
              </>
            )}
          </View>
        </MobileCard>
      )}
    </ResponsiveScreen>
  );
}

const styles = StyleSheet.create({
  hero: {
    marginTop: spacing.md,
    gap: spacing.sm,
  },
  badge: {
    alignSelf: 'flex-start',
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  badgeText: {
    fontSize: 13,
    fontWeight: '700',
  },
  title: {
    fontSize: 28,
    fontWeight: '800',
    lineHeight: 34,
  },
  subtitle: {
    fontSize: 15,
    lineHeight: 22,
  },
  card: {
    gap: spacing.sm,
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  body: {
    fontSize: 14,
    lineHeight: 20,
  },
  actions: {
    marginTop: spacing.sm,
    gap: spacing.sm,
  },
});
