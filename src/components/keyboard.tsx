import { useEffect, useImperativeHandle, useRef, useState, type ComponentRef, type ReactNode, type Ref } from 'react';
import {
  Keyboard,
  Platform,
  ScrollView,
  TextInput,
  View,
  type KeyboardMetrics,
  type ScrollViewProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import type { ScrollHandle } from '@/components/screen';

/** Room kept around the box you type in: its label above, a little air below. */
const ROOM_ABOVE = 36;
const ROOM_BELOW = 16;
const SETTLE_MS = 60; // the new size has to be on screen before it can be measured

/**
 * Ends its content at the top of the keyboard. React Native's own KeyboardAvoidingView counts from its parent, not
 * from the top of the screen, so under the store header it stopped short and the keyboard hid the lowest part.
 */
export function KeyboardView({ style, children }: { style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const frame = useRef<ComponentRef<typeof View>>(null);
  const keyboard = useRef<KeyboardMetrics | null>(null);
  const [covered, setCovered] = useState(0);

  function measure() {
    if (!keyboard.current) return setCovered(0);
    frame.current?.measureInWindow((_x, y, _width, height) => {
      const top = keyboard.current?.screenY;
      setCovered(top === undefined ? 0 : Math.max(0, Math.round(y + height - top)));
    });
  }

  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', (event) => {
      keyboard.current = event.endCoordinates;
      measure();
    });
    const hidden = Keyboard.addListener('keyboardDidHide', () => {
      keyboard.current = null;
      measure();
    });
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);

  return (
    <View ref={frame} onLayout={measure} style={[style, covered > 0 && { paddingBottom: covered }]}>
      {children}
    </View>
  );
}

type Measurable = { measureInWindow: (done: (x: number, y: number, width: number, height: number) => void) => void };

/** The text box being typed in. The web version of React Native only has the older name for this. */
function focusedInput(): Measurable | null {
  const state = TextInput.State as { currentlyFocusedInput?: () => Measurable | null; currentlyFocusedField?: () => unknown };
  return state.currentlyFocusedInput?.() ?? (state.currentlyFocusedField?.() as Measurable | null | undefined) ?? null;
}

/** A ScrollView that brings the box you are typing in into view, above the keyboard and any floating buttons. */
export function KeyboardScroll({
  ref,
  coveredBelow = 0,
  children,
  ...props
}: ScrollViewProps & {
  ref?: Ref<ScrollHandle>;
  /** Height of whatever floats over the bottom of the page, such as the Save buttons or the cart bar. */
  coveredBelow?: number;
}) {
  const scroller = useRef<ScrollHandle>(null);
  const offset = useRef(0);
  const height = useRef(0);
  const typing = useRef(false); // the box being typed in is on this page, not in a sheet above it
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useImperativeHandle(ref, () => scroller.current as ScrollHandle, []);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  function showFocused() {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const input = typing.current ? focusedInput() : null;
      if (!input) return;
      (scroller.current as Measurable | null)?.measureInWindow((_areaX, areaTop, _areaWidth, areaHeight) => {
        input.measureInWindow((_x, top, _width, inputHeight) => {
          const above = top - (areaTop + ROOM_ABOVE);
          const below = top + inputHeight - (areaTop + areaHeight - coveredBelow - ROOM_BELOW);
          // Down far enough to see all of it, but never so far that its top goes out of view.
          const by = below > 0 ? Math.min(below, above) : Math.min(above, 0);
          if (Math.abs(by) > 1) scroller.current?.scrollTo({ y: Math.max(0, offset.current + by), animated: true });
        });
      });
    }, SETTLE_MS);
  }

  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      scrollEventThrottle={16}
      {...props}
      ref={scroller}
      onScroll={(event) => {
        offset.current = event.nativeEvent.contentOffset.y;
      }}
      onFocus={() => {
        typing.current = true;
        // With the keyboard still closed, the page gets shorter in a moment and onLayout takes it from there.
        if (Platform.OS === 'web' || Keyboard.isVisible()) showFocused();
      }}
      onBlur={() => {
        typing.current = false;
      }}
      onLayout={(event) => {
        const next = event.nativeEvent.layout.height;
        if (next < height.current) showFocused();
        height.current = next;
      }}>
      {children}
    </ScrollView>
  );
}
