import { useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

const STRIPS = 8;
const STRIP_WIDTH = 4;

/** One strip-by-strip fade, so a clipped chip fades out instead of being cut off. `color` is the colour behind the row. */
function Fade({ side, color }: { side: 'left' | 'right'; color: string }) {
  return (
    <View pointerEvents="none" style={[styles.fade, side === 'left' ? styles.fadeLeft : styles.fadeRight]}>
      {Array.from({ length: STRIPS }, (_, i) => (
        <View
          key={i}
          style={{
            width: STRIP_WIDTH,
            backgroundColor: color,
            // strongest at the edge of the row, clear towards the middle
            opacity: side === 'right' ? (i + 1) / STRIPS : (STRIPS - i) / STRIPS,
          }}
        />
      ))}
    </View>
  );
}

/** A sideways-scrolling row of chips that fades at the edge where more chips are hidden. */
export function ChipRow({ children, background }: { children: ReactNode; background: string }) {
  const [viewWidth, setViewWidth] = useState(0);
  const [contentWidth, setContentWidth] = useState(0);
  const [offset, setOffset] = useState(0);
  const overflows = contentWidth > viewWidth + 1;
  const more = overflows && offset + viewWidth < contentWidth - 4;
  const less = overflows && offset > 4;
  return (
    <View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.row}
        onLayout={(event) => setViewWidth(event.nativeEvent.layout.width)}
        onContentSizeChange={(width) => setContentWidth(width)}
        onScroll={(event) => setOffset(event.nativeEvent.contentOffset.x)}
        scrollEventThrottle={32}>
        {children}
      </ScrollView>
      {less ? <Fade side="left" color={background} /> : null}
      {more ? <Fade side="right" color={background} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingRight: 24 },
  fade: { position: 'absolute', top: 0, bottom: 0, flexDirection: 'row' },
  fadeLeft: { left: 0 },
  fadeRight: { right: 0 },
});
