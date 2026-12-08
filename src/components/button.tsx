import { ActivityIndicator, Pressable, StyleSheet, type PressableProps } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export const ACCENT = '#3FA34D';

type Props = PressableProps & { label: string; busy?: boolean; variant?: 'primary' | 'quiet' };

export function Button({ label, busy, variant = 'primary', disabled, ...rest }: Props) {
  const theme = useTheme();
  const primary = variant === 'primary';

  return (
    <Pressable
      disabled={disabled || busy}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: primary ? ACCENT : theme.backgroundElement },
        (pressed || disabled || busy) && styles.dim,
      ]}
      {...rest}>
      {busy ? (
        <ActivityIndicator color={primary ? '#fff' : theme.text} />
      ) : (
        <ThemedText type="smallBold" style={primary && styles.primaryLabel}>
          {label}
        </ThemedText>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 48,
    paddingHorizontal: Spacing.four,
    borderRadius: Spacing.three,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dim: { opacity: 0.6 },
  primaryLabel: { color: '#fff' },
});
