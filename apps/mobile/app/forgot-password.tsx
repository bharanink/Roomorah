import { ApiClientError } from '@roomorah/api-client';
import { forgotPasswordSchema } from '@roomorah/validation';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { MobileButton } from '../src/components/MobileButton';
import { MobileCard } from '../src/components/MobileCard';
import { MobileInput } from '../src/components/MobileInput';
import { PreferenceBar } from '../src/components/PreferenceBar';
import { ResponsiveScreen } from '../src/components/ResponsiveLayout';
import { MobileErrorState } from '../src/components/StateView';
import { useMobileLocale } from '../src/contexts/MobileLocaleContext';
import { useMobileTheme } from '../src/contexts/MobileThemeContext';
import { mobileApiClient } from '../src/lib/api';
import { spacing } from '../src/theme/tokens';

export default function ForgotPasswordScreen() {
  const router = useRouter();
  const { palette } = useMobileTheme();
  const { t } = useMobileLocale();

  const [email, setEmail] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const handleSubmit = async () => {
    setErrorMsg(null);
    const parsed = forgotPasswordSchema.safeParse({ email });
    if (!parsed.success) {
      setErrorMsg(t('validation.emailInvalid'));
      return;
    }

    try {
      await mobileApiClient.forgotPassword(parsed.data);
      setSent(true);
    } catch (error) {
      setErrorMsg(error instanceof ApiClientError ? error.message : t('contact.form.errorDesc'));
    }
  };

  return (
    <ResponsiveScreen>
      <PreferenceBar />
      <MobileCard style={styles.card}>
        <Text style={[styles.title, { color: palette.textPrimary }]}>{t('auth.forgot.title')}</Text>
        <Text style={[styles.subtitle, { color: palette.textSecondary }]}>
          {t('auth.forgot.subtitle')}
        </Text>

        {sent ? (
          <Text style={{ fontSize: 13, fontWeight: '600', color: palette.successText }}>
            {t('auth.forgot.sent')}
          </Text>
        ) : null}

        {errorMsg ? (
          <MobileErrorState title={t('auth.forgot.title')} description={errorMsg} />
        ) : null}

        <View style={styles.form}>
          <MobileInput
            label={t('auth.login.email')}
            value={email}
            onChangeText={setEmail}
            placeholder="owner@example.in"
            keyboardType="email-address"
            autoCapitalize="none"
          />
          <MobileButton label={t('auth.forgot.submit')} onPress={() => void handleSubmit()} />
          <MobileButton
            label={t('auth.reset.title')}
            variant="outline"
            onPress={() => router.push('/reset-password')}
          />
        </View>
      </MobileCard>
    </ResponsiveScreen>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.sm },
  title: { fontSize: 22, fontWeight: '800' },
  subtitle: { fontSize: 13, lineHeight: 19 },
  form: { marginTop: spacing.sm, gap: spacing.md },
});
