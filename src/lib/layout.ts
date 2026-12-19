import { createContext, useContext } from 'react';
import { Platform, useWindowDimensions } from 'react-native';

/** The computer (dashboard) layout: a browser window at least 900 px wide. Phones never get it. */
export function useWide(): boolean {
  const { width } = useWindowDimensions();
  return Platform.OS === 'web' && width >= 900;
}

/** How wide a page's content may grow on a computer, by the kind of page. */
export const CONTENT_WIDTH = { form: 760, list: 1000, wide: 1240 } as const;
export type ContentWidth = keyof typeof CONTENT_WIDTH;

/**
 * True inside a computer-layout page: buttons there size to their text instead of filling the row.
 * Screen sets it; anything outside a Screen (sign-in, pop-ups, the phone) keeps full-width buttons.
 */
export const FitButtonsContext = createContext(false);
export const useFitButtons = () => useContext(FitButtonsContext);
