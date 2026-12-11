import { ApiClientError } from '@roomorah/api-client';
import { registerSchema } from '@roomorah/validation';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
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

export default function RegisterScreen() {
  const router = useRouter();
  const { palette } = useMobileTheme();
  const { t } = useMobileLocale();
  const { register } = useMobileAuth();

  const [fullName, setFullName] = useState('');
  const [organizationName, setOrganizationName] = useState('');
  const [email, setEmail] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleRegister = async () => {
    setSubmitError(null);
    const result = registerSchema.safeParse({
      fullName,
      organizationName,
      email,
      phoneNumber,
      password,
      confirmPassword,
      acceptTerms,
    });

    if (!result.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of result.error.issues) {
        const key = String(issue.path[0] ?? 'form');
        nextErrors[key] = issue.message.startsWith('validation.')
          ? t(issue.message as Parameters<typeof t>[0])
          : issue.message;
      }
      setErrors(nextErrors);
      return;
    }

    setErrors({});
    setSubmitting(true);
    try {
      await register(result.data);
      router.replace('/home');
    } catch (error) {
      setSubmitError(error instanceof ApiClientError ? error.message : t('auth.register.failed'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ResponsiveScreen>
      <PreferenceBar />

      <MobileCard style={styles.card}>
        <Text style={[styles.title, { color: palette.textPrimary }]}>
          {t('auth.register.title')}
        </Text>
        <Text style={[styles.subtitle, { color: palette.textSecondary }]}>
          {t('auth.register.realSubtitle')}
        </Text>

        {submitError ? (
          <MobileErrorState title={t('auth.register.failed')} description={submitError} />
        ) : null}

        <View style={styles.form}>
          <MobileInput
            testID="mobile-register-name"
            label={t('auth.register.ownerName')}
            value={fullName}
            onChangeText={setFullName}
            placeholder="Meera Nair"
            error={errors.fullName}
          />
          <MobileInput
            testID="mobile-register-org"
            label={t('auth.register.optionalOrg')}
            value={organizationName}
            onChangeText={setOrganizationName}
            placeholder="Sri Lakshmi PG Homes"
            error={errors.organizationName}
          />
          <MobileInput
            testID="mobile-register-email"
            label={t('auth.login.email')}
            value={email}
            onChangeText={setEmail}
            placeholder="owner@example.in"
            keyboardType="email-address"
            autoCapitalize="none"
            error={errors.email}
          />
          <MobileInput
            testID="mobile-register-phone"
            label={t('auth.register.phone')}
            value={phoneNumber}
            onChangeText={setPhoneNumber}
            placeholder="9840012345"
            keyboardType="phone-pad"
            error={errors.phoneNumber}
          />
          <MobileInput
            testID="mobile-register-password"
            label={t('auth.login.password')}
            value={password}
            onChangeText={setPassword}
            placeholder="••••••••"
            secureTextEntry
            error={errors.password}
          />
          <MobileInput
            testID="mobile-register-confirm"
            label={t('auth.register.confirmPassword')}
            value={confirmPassword}
            onChangeText={setConfirmPassword}
            placeholder="••••••••"
            secureTextEntry
            error={errors.confirmPassword}
          />

          <Pressable
            testID="mobile-register-terms"
            accessibilityRole="checkbox"
            accessibilityState={{ checked: acceptTerms }}
            onPress={() => setAcceptTerms((prev) => !prev)}
            style={styles.termsRow}
          >
            <View
              style={[
                styles.checkbox,
                {
                  borderColor: acceptTerms ? palette.primary : palette.border,
                  backgroundColor: acceptTerms ? palette.primary : palette.surface,
                },
              ]}
            >
              {acceptTerms ? (
                <Text style={{ color: palette.primaryText, fontSize: 11 }}>✓</Text>
              ) : null}
            </View>
            <Text style={[styles.termsText, { color: palette.textSecondary }]}>
              {t('auth.register.acceptTerms')}
            </Text>
          </Pressable>
          {errors.acceptTerms ? (
            <Text style={{ fontSize: 12, color: palette.errorText }}>{errors.acceptTerms}</Text>
          ) : null}

          {submitting ? (
            <MobileLoadingState label={t('auth.register.submitting')} />
          ) : (
            <MobileButton
              testID="mobile-register-submit"
              label={t('auth.register.submit')}
              onPress={() => void handleRegister()}
            />
          )}

          <MobileButton
            label={t('nav.login')}
            variant="outline"
            onPress={() => router.push('/login')}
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
  termsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderWidth: 1,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  termsText: {
    flex: 1,
    fontSize: 13,
  },
});
