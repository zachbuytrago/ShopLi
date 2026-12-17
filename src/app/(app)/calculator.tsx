import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Screen } from '@/components/screen';
import { Colors } from '@/constants/theme';

const KEYS = [
  ['C', '⌫', '%', '÷'],
  ['7', '8', '9', '×'],
  ['4', '5', '6', '−'],
  ['1', '2', '3', '+'],
  ['00', '0', '.', '='],
];
const OPS: Record<string, (a: number, b: number) => number> = {
  '+': (a, b) => a + b,
  '−': (a, b) => a - b,
  '×': (a, b) => a * b,
  '÷': (a, b) => (b === 0 ? NaN : a / b),
};

const show = (n: number) => (Number.isFinite(n) ? String(Math.round(n * 100) / 100) : 'Error');

// A simple counter calculator: big keys, two decimals, works offline.
export default function CalculatorScreen() {
  const [display, setDisplay] = useState('0');
  const [stored, setStored] = useState<number | null>(null);
  const [op, setOp] = useState<string | null>(null);
  const [fresh, setFresh] = useState(true);
  const [line, setLine] = useState('');

  function press(key: string) {
    if (/^\d+$/.test(key) || key === '.') {
      if (key === '.' && !fresh && display.includes('.')) return;
      const base = fresh || display === '0' || display === 'Error' ? '' : display;
      const next = `${base}${key}`.replace(/^\./, '0.');
      setDisplay(next === '00' ? '0' : next);
      setFresh(false);
      return;
    }
    const value = Number(display);
    if (key === 'C') {
      setDisplay('0');
      setStored(null);
      setOp(null);
      setFresh(true);
      setLine('');
    } else if (key === '⌫') {
      setDisplay((d) => (fresh || d.length <= 1 ? '0' : d.slice(0, -1)));
    } else if (key === '%') {
      setDisplay(show(stored !== null && op ? (stored * value) / 100 : value / 100));
      setFresh(false);
    } else if (key === '=') {
      if (stored === null || !op) return;
      setLine(`${show(stored)} ${op} ${show(value)} =`);
      setDisplay(show(OPS[op](stored, value)));
      setStored(null);
      setOp(null);
      setFresh(true);
    } else {
      const total = stored !== null && op && !fresh ? OPS[op](stored, value) : value;
      setStored(total);
      setOp(key);
      setDisplay(show(total));
      setLine(`${show(total)} ${key}`);
      setFresh(true);
    }
  }

  return (
    <Screen title="Calculator">
      <View style={styles.screen}>
        <Text style={styles.line}>{line || ' '}</Text>
        <Text style={styles.display} numberOfLines={1} adjustsFontSizeToFit>
          {display}
        </Text>
      </View>
      <View style={styles.pad}>
        {KEYS.map((row) => (
          <View key={row.join()} style={styles.row}>
            {row.map((key) => {
              const isOp = key in OPS || key === '=';
              return (
                <Pressable
                  key={key}
                  accessibilityRole="button"
                  accessibilityLabel={key === '⌫' ? 'Delete' : key}
                  onPress={() => press(key)}
                  style={({ pressed }) => [styles.key, isOp && styles.opKey, pressed && styles.pressed]}>
                  <Text style={[styles.keyText, isOp && styles.opText]}>{key}</Text>
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: Colors.espresso, borderRadius: 12, padding: 16, maxWidth: 420, width: '100%', alignSelf: 'center' },
  line: { color: Colors.gold, fontSize: 16, textAlign: 'right' },
  display: { color: Colors.cream, fontSize: 44, fontWeight: '700', textAlign: 'right' },
  pad: { gap: 8, maxWidth: 420, width: '100%', alignSelf: 'center' },
  row: { flexDirection: 'row', gap: 8 },
  key: {
    flex: 1,
    height: 64,
    borderRadius: 12,
    backgroundColor: Colors.white,
    borderWidth: 1,
    borderColor: Colors.gold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  opKey: { backgroundColor: Colors.terracotta, borderColor: Colors.terracotta },
  pressed: { opacity: 0.7 },
  keyText: { fontSize: 24, fontWeight: '600', color: Colors.espresso },
  opText: { color: Colors.white },
});
