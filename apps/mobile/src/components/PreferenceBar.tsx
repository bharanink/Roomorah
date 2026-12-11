import { SUPPORTED_LOCALES } from '@roomorah/i18n';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useMobileLocale } from '../contexts/MobileLocaleContext';
import { useMobileTheme } from '../contexts/MobileThemeContext';
import { radius, spacing } from '../theme/tokens';

export function PreferenceBar() {
  const { theme, palette, toggleTheme } = useMobileTheme();
  const { locale, setLocale, t } = useMobileLocale();

  return (
    <View style={styles.container}>
      <View style={styles.localeRow}>
        {SUPPORTED_LOCALES.map((item) => {
          const active = locale === item.code;
          return (
            <Pressable
              key={item.code}
              testID={`mobile-lang-${item.code}`}
              accessibilityRole="button"
              onPress={() => setLocale(item.code)}
              style={[
                styles.chip,
                {
                  borderColor: active ? palette.primary : palette.border,
                  backgroundColor: active ? palette.primary : palette.surface,
                },
              ]}
            >
              <Text
                style={{
                  fontSize: 12,
                  fontWeight: '600',
                  color: active ? palette.primaryText : palette.textPrimary,
                }}
              >
                {item.nativeLabel}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Pressable
        testID="mobile-theme-toggle"
        accessibilityRole="button"
        onPress={toggleTheme}
        style={[
          styles.chip,
          {
            borderColor: palette.border,
            backgroundColor: palette.surface,
          },
        ]}
      >
        <Text style={{ fontSize: 12, fontWeight: '600', color: palette.textPrimary }}>
          {theme === 'dark' ? t('common.lightMode') : t('common.darkMode')}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  localeRow: {
    flexDirection: 'row',
    gap: 6,
  },
  chip: {
    borderWidth: 1,
    borderRadius: radius.full,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
});
