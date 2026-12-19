import { SUPPORTED_LOCALES, getLocaleMetadata } from '@roomorah/i18n';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useMobileLocale } from '../contexts/MobileLocaleContext';
import { useMobileTheme } from '../contexts/MobileThemeContext';
import { radius, spacing } from '../theme/tokens';

export function PreferenceBar() {
  const { theme, palette, toggleTheme } = useMobileTheme();
  const { locale, setLocale, t } = useMobileLocale();
  const [pickerOpen, setPickerOpen] = useState(false);

  const activeMeta = getLocaleMetadata(locale);

  return (
    <View style={styles.container}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.localeRow}
      >
        {SUPPORTED_LOCALES.slice(0, 3).map((item) => {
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

        <Pressable
          testID="mobile-lang-more"
          accessibilityRole="button"
          onPress={() => setPickerOpen(true)}
          style={[
            styles.chip,
            {
              borderColor: palette.primary,
              backgroundColor: palette.surface,
            },
          ]}
        >
          <Text style={{ fontSize: 12, fontWeight: '600', color: palette.primary }}>
            {activeMeta.nativeLabel} ({SUPPORTED_LOCALES.length})
          </Text>
        </Pressable>
      </ScrollView>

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

      <Modal visible={pickerOpen} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: palette.surface }]}>
            <Text style={[styles.modalTitle, { color: palette.textPrimary }]}>
              {t('common.selectLanguage')}
            </Text>
            <ScrollView style={styles.modalList}>
              {SUPPORTED_LOCALES.map((item) => {
                const active = locale === item.code;
                return (
                  <Pressable
                    key={item.code}
                    testID={`mobile-lang-modal-${item.code}`}
                    onPress={() => {
                      setLocale(item.code);
                      setPickerOpen(false);
                    }}
                    style={[
                      styles.modalRow,
                      {
                        borderColor: active ? palette.primary : palette.border,
                        backgroundColor: active ? palette.primary : palette.canvas,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 14,
                        fontWeight: '700',
                        color: active ? palette.primaryText : palette.textPrimary,
                      }}
                    >
                      {item.nativeLabel}
                    </Text>
                    <Text
                      style={{
                        fontSize: 12,
                        color: active ? palette.primaryText : palette.textSecondary,
                      }}
                    >
                      {item.englishLabel} ({item.dir.toUpperCase()})
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
            <Pressable
              onPress={() => setPickerOpen(false)}
              style={[styles.closeBtn, { borderColor: palette.border }]}
            >
              <Text style={{ fontSize: 14, fontWeight: '600', color: palette.textPrimary }}>
                {t('common.close')}
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal>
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
  modalBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(15,23,42,0.55)',
  },
  modalCard: {
    maxHeight: '75%',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: spacing.lg,
    gap: spacing.md,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  modalList: {
    gap: 8,
  },
  modalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginBottom: 8,
  },
  closeBtn: {
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 10,
  },
});
