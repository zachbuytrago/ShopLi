import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  type StyleProp,
  type SwitchProps,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';

import { Colors, Layout, Radius, Shadow } from '@/constants/theme';
import { useFitButtons } from '@/lib/layout';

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

/** A labelled text box. `prefix` sits inside the box before the text (₱ for money); `hint` is a line of help under it. */
export function Field({
  label,
  prefix,
  hint,
  ...props
}: TextInputProps & { label: string; prefix?: string; hint?: string }) {
  const input = (
    <TextInput
      placeholderTextColor={Colors.placeholder}
      {...props}
      style={[prefix ? styles.inputBare : styles.input, props.style]}
      accessibilityLabel={label}
    />
  );
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      {prefix ? (
        <View style={[styles.inputWrap, props.editable === false && styles.inputWrapOff]}>
          <Text style={styles.prefix}>{prefix}</Text>
          {input}
        </View>
      ) : (
        input
      )}
      {hint ? <Text style={styles.fieldHint}>{hint}</Text> : null}
    </View>
  );
}

// On the web the switch's knob is teal when on unless told otherwise, and only the web version knows this prop.
const WEB_KNOB = Platform.OS === 'web' ? ({ activeThumbColor: Colors.white } as object) : null;

/** An on/off switch in ShopLi's colours. */
export function Toggle(props: SwitchProps) {
  return <Switch trackColor={{ true: Colors.terracotta, false: Colors.gold }} {...WEB_KNOB} {...props} />;
}

type ButtonProps = {
  title: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  variant?: 'primary' | 'secondary';
  /** Fill the row even on a computer (by default a computer-layout page sizes buttons to their text). */
  block?: boolean;
};

export function Button({ title, onPress, loading, disabled, variant = 'primary', block }: ButtonProps) {
  const primary = variant === 'primary';
  const fit = useFitButtons() && !block;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.button,
        fit && styles.buttonFit,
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
    borderWidth: 1,
    borderColor: Colors.gold,
    padding: 16,
    gap: 12,
    ...Shadow.card,
  },
  heading: { fontSize: 20, fontWeight: '700', color: Colors.mocha },
  muted: { fontSize: 14, color: Colors.grey },
  field: { gap: 6 },
  label: { fontSize: 14, fontWeight: '600', color: Colors.espresso },
  input: {
    minHeight: Layout.minTapTarget,
    borderWidth: 1,
    borderColor: Colors.inputBorder,
    borderRadius: 12,
    backgroundColor: Colors.cream,
    paddingHorizontal: 12,
    fontSize: 16,
    color: Colors.espresso,
  },
  inputWrap: {
    minHeight: Layout.minTapTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: Colors.inputBorder,
    borderRadius: 12,
    backgroundColor: Colors.cream,
    paddingHorizontal: 12,
  },
  inputWrapOff: { opacity: 0.7 },
  inputBare: { flex: 1, minHeight: Layout.minTapTarget, fontSize: 16, color: Colors.espresso },
  prefix: { fontSize: 16, fontWeight: '600', color: Colors.grey },
  fieldHint: { fontSize: 13, color: Colors.grey },
  button: {
    minHeight: Layout.minTapTarget,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  buttonFit: { alignSelf: 'flex-start', minWidth: 200, paddingHorizontal: 28 },
  buttonPrimary: { backgroundColor: Colors.terracotta },
  buttonSecondary: { backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.terracotta },
  buttonDisabled: { opacity: 0.6 },
  buttonPressed: { opacity: 0.85 },
  buttonText: { color: Colors.white, fontSize: 16, fontWeight: '600' },
  buttonTextSecondary: { color: Colors.terracotta },
  error: { color: Colors.danger, fontSize: 14 },
  notice: { color: Colors.mocha, fontSize: 14, backgroundColor: Colors.cream, padding: 10, borderRadius: 12 },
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
