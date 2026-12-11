import type { ReactNode } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import { useMobileTheme } from '../contexts/MobileThemeContext';
import { radius, spacing } from '../theme/tokens';

export function MobileCard({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const { palette } = useMobileTheme();

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: palette.surface,
          borderColor: palette.border,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radius.lg,
    borderWidth: 1,
    padding: spacing.md,
  },
});
