import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useMobileTheme } from '../contexts/MobileThemeContext';
import { radius, spacing } from '../theme/tokens';
import { MobileButton } from './MobileButton';

export function MobileLoadingState({ label }: { label: string }) {
  const { palette } = useMobileTheme();
  return (
    <View
      testID="mobile-loading-state"
      style={[styles.box, { backgroundColor: palette.subtle, borderColor: palette.border }]}
    >
      <ActivityIndicator size="small" color={palette.primary} />
      <Text style={[styles.message, { color: palette.textSecondary }]}>{label}</Text>
    </View>
  );
}

export function MobileErrorState({
  title,
  description,
  retryLabel,
  onRetry,
}: {
  title: string;
  description: string;
  retryLabel?: string;
  onRetry?: () => void;
}) {
  const { palette } = useMobileTheme();
  return (
    <View
      testID="mobile-error-state"
      accessibilityRole="alert"
      style={[
        styles.box,
        {
          backgroundColor: palette.errorBg,
          borderColor: palette.errorText,
        },
      ]}
    >
      <Text style={[styles.title, { color: palette.errorText }]}>{title}</Text>
      <Text style={[styles.message, { color: palette.textSecondary }]}>{description}</Text>
      {retryLabel && onRetry ? (
        <View style={styles.retryWrapper}>
          <MobileButton label={retryLabel} onPress={onRetry} variant="outline" />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.md,
    alignItems: 'center',
    gap: spacing.sm,
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
    textAlign: 'center',
  },
  message: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
  },
  retryWrapper: {
    marginTop: 4,
    width: '100%',
  },
});
