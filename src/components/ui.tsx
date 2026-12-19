import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';

import { Colors, Layout, Radius, Shadow } from '@/constants/theme';

export function Card({
  children,
  style,
  nativeID,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  nativeID?: string;
}) {
  return (
    <View style={[styles.card, style]} nativeID={nativeID}>
      {children}
    </View>
  );
}

export function Heading({ children }: { children: ReactNode }) {
  return <Text style={styles.heading}>{children}</Text>;
}

export function Muted({ children }: { children: ReactNode }) {
  return <Text style={styles.muted}>{children}</Text>;
}

export function Field({ label, ...props }: TextInputProps & { label: string }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        placeholderTextColor={Colors.placeholder}
        {...props}
        style={[styles.input, props.style]}
        accessibilityLabel={label}
      />
    </View>
  );
}

type ButtonProps = {
  title: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  variant?: 'primary' | 'secondary';
};

export function Button({ title, onPress, loading, disabled, variant = 'primary' }: ButtonProps) {
  const primary = variant === 'primary';
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.button,
        primary ? styles.buttonPrimary : styles.buttonSecondary,
        (disabled || loading) && styles.buttonDisabled,
        pressed && styles.buttonPressed,
      ]}>
      {loading ? (
        <ActivityIndicator color={primary ? Colors.white : Colors.terracotta} />
      ) : (
        <Text style={[styles.buttonText, !primary && styles.buttonTextSecondary]}>{title}</Text>
      )}
    </Pressable>
  );
}

export function ErrorText({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <Text accessibilityRole="alert" style={styles.error}>
      {message}
    </Text>
  );
}

export function Notice({ message }: { message: string | null }) {
  if (!message) return null;
  return <Text style={styles.notice}>{message}</Text>;
}

export function Badge({ label }: { label: string }) {
  return (
    <View style={styles.badge}>
      <Text style={styles.badgeText}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: Colors.white,
    borderRadius: Radius.card,
    borderLeftWidth: 4,
    borderLeftColor: Colors.gold,
    padding: 20,
    gap: 12,
    ...Shadow.card,
  },
  heading: { fontSize: 22, fontWeight: '700', color: Colors.mocha },
  muted: { fontSize: 14, color: Colors.grey },
  field: { gap: 6 },
  label: { fontSize: 14, fontWeight: '600', color: Colors.espresso },
  input: {
    minHeight: Layout.minTapTarget,
    borderWidth: 1,
    borderColor: Colors.gold,
    borderRadius: 8,
    backgroundColor: Colors.cream,
    paddingHorizontal: 12,
    fontSize: 16,
    color: Colors.espresso,
  },
  button: {
    minHeight: Layout.minTapTarget,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  buttonPrimary: { backgroundColor: Colors.terracotta },
  buttonSecondary: { backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.terracotta },
  buttonDisabled: { opacity: 0.6 },
  buttonPressed: { opacity: 0.85 },
  buttonText: { color: Colors.white, fontSize: 16, fontWeight: '600' },
  buttonTextSecondary: { color: Colors.terracotta },
  error: { color: Colors.terracotta, fontSize: 14 },
  notice: { color: Colors.mocha, fontSize: 14, backgroundColor: Colors.cream, padding: 10, borderRadius: 8 },
  badge: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderColor: Colors.gold,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 2,
  },
  badgeText: { fontSize: 12, fontWeight: '600', color: Colors.mocha },
});
