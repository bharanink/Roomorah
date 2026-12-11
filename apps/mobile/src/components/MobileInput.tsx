import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useMobileTheme } from '../contexts/MobileThemeContext';
import { radius, spacing } from '../theme/tokens';

export interface MobileInputProps {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  placeholder?: string;
  error?: string;
  secureTextEntry?: boolean;
  keyboardType?: 'default' | 'email-address' | 'phone-pad';
  autoCapitalize?: 'none' | 'sentences' | 'words';
  testID?: string;
}

export function MobileInput({
  label,
  value,
  onChangeText,
  placeholder,
  error,
  secureTextEntry,
  keyboardType = 'default',
  autoCapitalize = 'sentences',
  testID,
}: MobileInputProps) {
  const { palette } = useMobileTheme();

  return (
    <View style={styles.wrapper}>
      <Text style={[styles.label, { color: palette.textPrimary }]}>{label}</Text>
      <TextInput
        testID={testID}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={palette.textMuted}
        secureTextEntry={secureTextEntry}
        keyboardType={keyboardType}
        autoCapitalize={autoCapitalize}
        accessibilityLabel={label}
        style={[
          styles.input,
          {
            backgroundColor: palette.surface,
            color: palette.textPrimary,
            borderColor: error ? palette.errorText : palette.border,
          },
        ]}
      />
      {error ? (
        <Text accessibilityRole="alert" style={[styles.error, { color: palette.errorText }]}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    gap: 6,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
  },
  input: {
    minHeight: 46,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    fontSize: 15,
  },
  error: {
    fontSize: 12,
    fontWeight: '500',
  },
});
