import { ApiClientError } from '@roomorah/api-client';
import { loginSchema } from '@roomorah/validation';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { MobileButton } from '../src/components/MobileButton';
import { MobileCard } from '../src/components/MobileCard';
import { MobileInput } from '../src/components/MobileInput';
import { PreferenceBar } from '../src/components/PreferenceBar';
import { ResponsiveScreen } from '../src/components/ResponsiveLayout';
import { MobileErrorState, MobileLoadingState } from '../src/components/StateView';
import { useMobileAuth } from '../src/contexts/MobileAuthContext';
import { useMobileLocale } from '../src/contexts/MobileLocaleContext';
import { useMobileTheme } from '../src/contexts/MobileThemeContext';
import { spacing } from '../src/theme/tokens';

export default function LoginScreen() {
  const router = useRouter();
  const { palette } = useMobileTheme();
  const { t } = useMobileLocale();
  const { login } = useMobileAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleLogin = async () => {
    setSubmitError(null);
    const result = loginSchema.safeParse({ email, password });
    if (!result.success) {
      const nextErrors: { email?: string; password?: string } = {};
      for (const issue of result.error.issues) {
        const key = issue.path[0];
        const msg = issue.message.startsWith('validation.')
          ? t(issue.message as Parameters<typeof t>[0])
          : issue.message;
        if (key === 'email') nextErrors.email = msg;
        if (key === 'password') nextErrors.password = msg;
      }
      setErrors(nextErrors);
      return;
    }

    setErrors({});
    setSubmitting(true);
    try {
      await login(result.data);
      router.replace('/home');
    } catch (error) {
      setSubmitError(error instanceof ApiClientError ? error.message : t('auth.login.failed'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ResponsiveScreen>
      <PreferenceBar />

      <MobileCard style={styles.card}>
        <Text style={[styles.title, { color: palette.textPrimary }]}>{t('auth.login.title')}</Text>
        <Text style={[styles.subtitle, { color: palette.textSecondary }]}>
          {t('auth.login.realSubtitle')}
        </Text>

        {submitError ? (
          <MobileErrorState title={t('auth.login.title')} description={submitError} />
        ) : null}

        <View style={styles.form}>
          <MobileInput
            testID="mobile-login-email"
            label={t('auth.login.email')}
            value={email}
            onChangeText={setEmail}
            placeholder="owner@example.in"
            keyboardType="email-address"
            autoCapitalize="none"
            error={errors.email}
          />
          <MobileInput
            testID="mobile-login-password"
            label={t('auth.login.password')}
            value={password}
            onChangeText={setPassword}
            placeholder="••••••••"
            secureTextEntry
            error={errors.password}
          />

          {submitting ? (
            <MobileLoadingState label={t('auth.login.submitting')} />
          ) : (
            <MobileButton
              testID="mobile-login-submit"
              label={t('auth.login.submit')}
              onPress={() => void handleLogin()}
            />
          )}

          <MobileButton
            testID="mobile-forgot-link"
            label={t('auth.login.forgotLink')}
            variant="outline"
            onPress={() => router.push('/forgot-password')}
          />
          <MobileButton
            label={t('nav.register')}
            variant="outline"
            onPress={() => router.push('/register')}
          />
        </View>
      </MobileCard>
    </ResponsiveScreen>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.sm,
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
  },
  subtitle: {
    fontSize: 13,
    lineHeight: 19,
  },
  form: {
    marginTop: spacing.sm,
    gap: spacing.md,
  },
});
