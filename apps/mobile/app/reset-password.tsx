import { ApiClientError } from '@roomorah/api-client';
import { resetPasswordSchema } from '@roomorah/validation';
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

export default function ResetPasswordScreen() {
  const router = useRouter();
  const { palette } = useMobileTheme();
  const { t } = useMobileLocale();

  const [token, setToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const handleReset = async () => {
    setErrorMsg(null);
    const parsed = resetPasswordSchema.safeParse({ token, newPassword, confirmPassword });
    if (!parsed.success) {
      const msg = parsed.error.issues[0]?.message ?? 'validation.tokenInvalid';
      setErrorMsg(msg.startsWith('validation.') ? t(msg as Parameters<typeof t>[0]) : msg);
      return;
    }

    try {
      await mobileApiClient.resetPassword(parsed.data);
      setDone(true);
    } catch (error) {
      setErrorMsg(error instanceof ApiClientError ? error.message : t('contact.form.errorDesc'));
    }
  };

  return (
    <ResponsiveScreen>
      <PreferenceBar />
      <MobileCard style={styles.card}>
        <Text style={[styles.title, { color: palette.textPrimary }]}>{t('auth.reset.title')}</Text>
        <Text style={[styles.subtitle, { color: palette.textSecondary }]}>
          {t('auth.reset.subtitle')}
        </Text>

        {done ? (
          <Text style={{ fontSize: 13, fontWeight: '600', color: palette.successText }}>
            {t('auth.reset.success')}
          </Text>
        ) : null}

        {errorMsg ? (
          <MobileErrorState title={t('auth.reset.title')} description={errorMsg} />
        ) : null}

        <View style={styles.form}>
          <MobileInput
            label={t('auth.reset.token')}
            value={token}
            onChangeText={setToken}
            autoCapitalize="none"
          />
          <MobileInput
            label={t('auth.reset.newPassword')}
            value={newPassword}
            onChangeText={setNewPassword}
            secureTextEntry
          />
          <MobileInput
            label={t('auth.register.confirmPassword')}
            value={confirmPassword}
            onChangeText={setConfirmPassword}
            secureTextEntry
          />
          <MobileButton label={t('auth.reset.submit')} onPress={() => void handleReset()} />
          <MobileButton
            label={t('nav.login')}
            variant="outline"
            onPress={() => router.replace('/login')}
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
