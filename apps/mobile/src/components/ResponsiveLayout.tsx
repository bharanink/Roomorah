import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMobileTheme } from '../contexts/MobileThemeContext';
import { spacing } from '../theme/tokens';

export function getResponsiveLayoutMetrics(width: number) {
  const isTablet = width >= 768;
  return {
    isTablet,
    maxContentWidth: isTablet ? 680 : width,
    columns: isTablet ? 2 : 1,
  };
}

export function ResponsiveScreen({ children }: { children: ReactNode }) {
  const { palette } = useMobileTheme();
  const { width } = useWindowDimensions();
  const metrics = getResponsiveLayoutMetrics(width);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: palette.canvas }]}>
      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          { alignItems: metrics.isTablet ? 'center' : 'stretch' },
        ]}
      >
        <View
          testID="responsive-container"
          style={[
            styles.inner,
            {
              width: '100%',
              maxWidth: metrics.maxContentWidth,
            },
          ]}
        >
          {children}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  scroll: {
    padding: spacing.md,
    paddingBottom: spacing.xl,
  },
  inner: {
    gap: spacing.md,
  },
});
