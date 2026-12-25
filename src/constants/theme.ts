/**
 * ShopLi colour tokens. The names come from the first (brown) design and are kept so every screen
 * picks up the new look; read each one by its job, not its name.
 * Use these instead of raw hex values so the phone app and web dashboard stay in step.
 */
export const Colors = {
  espresso: '#2b1a10', // body text
  mocha: '#3b2418', // headings, selected chips, table headers (dark brown)
  terracotta: '#854442', // the one accent: primary buttons, Charge and links (the logo brown)
  gold: '#e8d7bd', // borders, dividers, empty-photo icons
  inputBorder: '#9f8268', // the edge of a box you type in: darker than gold, so the box is easy to find
  cream: '#fbf3e4', // page background, input fields, text on dark fills
  bar: '#3b2418', // the dark brown header, tab bar and web sidebar
  barText: '#fbf3e4', // text on the dark bars
  barMuted: '#d9c2a3', // inactive tabs and quiet text on the dark bars
  highlight: '#f2b544', // gold: the active tab and the Scan buttons (not a warning colour)
  white: '#ffffff', // cards, tables, forms
  amber: '#d9a441', // low stock fill (badges, flags)
  amberText: '#92400e', // low stock text
  danger: '#b42318', // errors, out of stock, amounts that are wrong
  ink: '#2b1a10', // prices and totals
  grey: '#7a5a44', // secondary text
  placeholder: '#836852', // hint text inside empty boxes (lighter than real text, but still readable in bright light)
  online: '#15803d', // "Online" dot
} as const;

export type ColorName = keyof typeof Colors;

/**
 * Baloo 2, the rounded sign-painted heading font (loaded in app/_layout.tsx). Use it for screen titles and
 * big prices only; body text stays the system font. Leave fontWeight unset with it: the weight is in the font.
 */
export const Fonts = {
  heading: 'Baloo2_800ExtraBold',
  headingMedium: 'Baloo2_700Bold',
} as const;

export const Radius = {
  card: 14,
} as const;

export const Layout = {
  minTapTarget: 48, // phone tap targets
  webHeaderHeight: 64,
  webSidebarWidth: 220,
} as const;

export const Shadow = {
  card: {
    shadowColor: '#1c1917',
    shadowOpacity: 0,
    shadowRadius: 0,
    shadowOffset: { width: 0, height: 0 },
    elevation: 0,
  },
} as const;
