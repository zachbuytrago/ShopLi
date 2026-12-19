import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Muted } from '@/components/ui';
import { Colors } from '@/constants/theme';

export type Bar = { key: string; label: string; value: number };

/**
 * One series of bars (daily sales). Tap or hover a bar to read its exact value above the chart.
 * A plain list of the same numbers sits under it for anyone who cannot see the bars.
 */
export function BarChart({
  bars,
  format,
  height = 160,
}: {
  bars: Bar[];
  format: (value: number) => string;
  height?: number;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const max = Math.max(...bars.map((b) => b.value), 0);
  const current = bars.find((b) => b.key === picked) ?? bars[bars.length - 1];
  const showEvery = Math.ceil(bars.length / 8);

  return (
    <View style={styles.wrap}>
      <Text style={styles.readout}>
        {current ? `${current.label}: ${format(current.value)}` : ' '}
      </Text>
      {max === 0 ? <Muted>No sales in this period yet.</Muted> : null}
      <View style={[styles.plot, { height }]}>
        {[0.25, 0.5, 0.75, 1].map((f) => (
          <View key={f} pointerEvents="none" style={[styles.grid, { bottom: f * height }]} />
        ))}
        {bars.map((bar) => {
          const h = max === 0 ? 0 : Math.max(bar.value > 0 ? 3 : 0, (bar.value / max) * (height - 4));
          return (
            <Pressable
              key={bar.key}
              accessibilityRole="button"
              accessibilityLabel={`${bar.label}: ${format(bar.value)}`}
              onPress={() => setPicked(bar.key)}
              onHoverIn={() => setPicked(bar.key)}
              style={styles.slot}>
              <View
                style={[
                  styles.bar,
                  { height: h },
                  bar.key === current?.key && styles.barOn,
                ]}
              />
            </Pressable>
          );
        })}
      </View>
      <View style={styles.axis}>
        {bars.map((bar, i) => (
          <Text key={bar.key} style={styles.tick} numberOfLines={1}>
            {i % showEvery === 0 ? bar.label.replace(/^[A-Za-z]+, /, '') : ''}
          </Text>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 6 },
  readout: { fontSize: 15, fontWeight: '600', color: Colors.espresso },
  plot: { flexDirection: 'row', alignItems: 'flex-end', gap: 2, borderBottomWidth: 1, borderBottomColor: Colors.gold },
  grid: { position: 'absolute', left: 0, right: 0, height: StyleSheet.hairlineWidth, backgroundColor: Colors.gold, opacity: 0.5 },
  slot: { flex: 1, height: '100%', justifyContent: 'flex-end' },
  bar: { width: '100%', backgroundColor: Colors.terracotta, borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  barOn: { backgroundColor: Colors.terracotta },
  axis: { flexDirection: 'row', gap: 2 },
  tick: { flex: 1, fontSize: 10, color: Colors.grey },
});
