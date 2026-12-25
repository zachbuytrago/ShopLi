import { Ionicons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Colors } from '@/constants/theme';
import type { PaymentMethod } from '@/lib/pricing';

type IconName = ComponentProps<typeof Ionicons>['name'];

// The labels are short on purpose. The values (cash, ewallet, card, utang) are the ones the database already uses.
const TILES: { method: PaymentMethod; label: string; icon: IconName; tint: string; ink: string }[] = [
  { method: 'cash', label: 'Cash', icon: 'cash-outline', tint: '#e6f4ea', ink: '#147a3a' },
  { method: 'ewallet', label: 'E-wallet', icon: 'phone-portrait-outline', tint: '#e8f0fb', ink: '#1d4f8a' },
  { method: 'card', label: 'Card', icon: 'card-outline', tint: '#e9eaf6', ink: '#3f4a8a' },
  { method: 'utang', label: 'Utang', icon: 'journal-outline', tint: '#fff3d6', ink: '#92400e' },
];

/** How the customer pays: one even row of four tiles. The selected tile takes its own colour. */
export function PaymentTiles({
  method,
  onChange,
  utangAllowed,
}: {
  method: PaymentMethod;
  onChange: (method: PaymentMethod) => void;
  utangAllowed: boolean;
}) {
  return (
    <View style={styles.row}>
      {TILES.map((tile) => {
        const on = method === tile.method;
        const blocked = tile.method === 'utang' && !utangAllowed;
        return (
          <Pressable
            key={tile.method}
            accessibilityRole="button"
            accessibilityLabel={tile.label}
            accessibilityState={{ selected: on, disabled: blocked }}
            disabled={blocked}
            onPress={() => onChange(tile.method)}
            style={[styles.tile, on && { backgroundColor: tile.tint, borderColor: tile.ink }, blocked && styles.blocked]}>
            <Ionicons name={tile.icon} size={24} color={on ? tile.ink : Colors.grey} />
            <Text style={[styles.label, on && { color: tile.ink, fontWeight: '700' }]} numberOfLines={1}>
              {tile.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8 },
  tile: {
    flex: 1,
    minHeight: 64,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: Colors.gold,
    backgroundColor: Colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: 2,
  },
  blocked: { opacity: 0.4 },
  label: { fontSize: 13, fontWeight: '600', color: Colors.grey },
});
