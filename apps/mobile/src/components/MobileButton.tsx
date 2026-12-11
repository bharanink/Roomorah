import { Pressable, StyleSheet, Text } from 'react-native';
import { useMobileTheme } from '../contexts/MobileThemeContext';
import { radius, spacing } from '../theme/tokens';

export interface MobileButtonProps {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'outline';
  disabled?: boolean;
  testID?: string;
}

export function MobileButton({
  label,
  onPress,
  variant = 'primary',
  disabled = false,
  testID,
}: MobileButtonProps) {
  const { palette } = useMobileTheme();

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        variant === 'primary'
          ? { backgroundColor: palette.primary, borderColor: palette.primary }
          : { backgroundColor: palette.surface, borderColor: palette.border },
        pressed && styles.pressed,
        disabled && styles.disabled,
      ]}
    >
      <Text
        style={[
          styles.label,
          { color: variant === 'primary' ? palette.primaryText : palette.textPrimary },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 48,
    borderRadius: radius.md,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontSize: 15,
    fontWeight: '600',
  },
  pressed: {
    opacity: 0.85,
  },
  disabled: {
    opacity: 0.5,
  },
});
