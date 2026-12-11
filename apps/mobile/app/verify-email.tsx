import { ApiClientError } from '@roomorah/api-client';
import { verifyEmailSchema } from '@roomorah/validation';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { MobileButton } from '../src/components/MobileButton';
import { MobileCard } from '../src/components/MobileCard';
import { MobileInput } from '../src/components/MobileInput';
import { PreferenceBar } from '../src/components/PreferenceBar';
import { ResponsiveScreen } from '../src/components/ResponsiveLayout';
import { MobileErrorState } from '../src/components/StateView';
import { useMobileAuth } from '../src/contexts/MobileAuthContext';
import { useMobileLocale } from '../src/contexts/MobileLocaleContext';
import { useMobileTheme } from '../src/contexts/MobileThemeContext';
import { mobileApiClient } from '../src/lib/api';
import { spacing } from '../src/theme/tokens';

export default function VerifyEmailScreen() {
  const { palette } = useMobileTheme();
  const { t } = useMobileLocale();
  const { user, restoreSession } = useMobileAuth();

  const [token, setToken] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [verified, setVerified] = useState(false);

  const handleVerify = async () => {
    setErrorMsg(null);
    const parsed = verifyEmailSchema.safeParse({ token });
    if (!parsed.success) {
      setErrorMsg(t('validation.tokenInvalid'));
      return;
    }

    try {
      await mobileApiClient.verifyEmail(parsed.data);
      setVerified(true);
      if (user) {
        await restoreSession();
      }
    } catch (error) {
      setErrorMsg(error instanceof ApiClientError ? error.message : t('contact.form.errorDesc'));
    }
  };

  return (
    <ResponsiveScreen>
      <PreferenceBar />
      <MobileCard style={styles.card}>
        <Text style={[styles.title, { color: palette.textPrimary }]}>{t('auth.verify.title')}</Text>
        <Text style={[styles.subtitle, { color: palette.textSecondary }]}>
          {t('auth.verify.subtitle')}
        </Text>

        {verified ? (
          <Text style={{ fontSize: 13, fontWeight: '600', color: palette.successText }}>
            {t('auth.verify.success')}
          </Text>
        ) : null}

        {errorMsg ? (
          <MobileErrorState title={t('auth.verify.title')} description={errorMsg} />
        ) : null}

        <View style={styles.form}>
          <MobileInput
            label={t('auth.verify.token')}
            value={token}
            onChangeText={setToken}
            autoCapitalize="none"
          />
          <MobileButton label={t('auth.verify.submit')} onPress={() => void handleVerify()} />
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
