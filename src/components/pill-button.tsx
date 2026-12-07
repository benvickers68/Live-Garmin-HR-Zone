import { Pressable, StyleSheet, Text } from 'react-native';

export function PillButton({
  label,
  onPress,
  selected = false,
  compact = false,
  accessibilityLabel,
}: {
  label: string;
  onPress: () => void;
  selected?: boolean;
  /** Smaller text and padding, for rows of several buttons. */
  compact?: boolean;
  accessibilityLabel?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        compact && styles.compact,
        selected && styles.selected,
        pressed && styles.pressed,
      ]}>
      <Text
        numberOfLines={1}
        style={[styles.text, compact && styles.compactText, selected && styles.selectedText]}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 48,
    paddingHorizontal: 16,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#2A2D31',
  },
  compact: {
    minWidth: 44,
    minHeight: 44,
    paddingHorizontal: 6,
  },
  selected: {
    backgroundColor: '#FFFFFF',
  },
  pressed: {
    opacity: 0.7,
  },
  text: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '700',
  },
  compactText: {
    fontSize: 15,
  },
  selectedText: {
    color: '#000000',
  },
});
