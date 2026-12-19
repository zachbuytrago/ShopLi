/**
 * ShopLi brand tokens, carried over unchanged from the Django prototype.
 * Use these instead of raw hex values so the phone app and web dashboard stay in step.
 */
export const Colors = {
  espresso: '#3c2f2f', // body text, web sidebar background
  mocha: '#4b3832', // header, phone tab bar, table headers, headings, active tab
  terracotta: '#854442', // primary buttons, prices, + buttons, errors
  gold: '#be9b7b', // active nav item, title underlines, card accents, borders
  cream: '#fff4e6', // page background, input fields
  white: '#ffffff', // cards, tables, forms
  amber: '#d9a441', // low stock / flagged badges
  grey: '#8a817c', // archived badges, secondary text
  placeholder: '#c4b8ad', // hint text inside empty boxes (lighter than real text)
} as const;

export type ColorName = keyof typeof Colors;

export const Radius = {
  card: 12,
} as const;

export const Layout = {
  minTapTarget: 48, // phone tap targets
  webHeaderHeight: 64,
  webSidebarWidth: 220,
} as const;

export const Shadow = {
  card: {
    shadowColor: '#3c2f2f',
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
} as const;
