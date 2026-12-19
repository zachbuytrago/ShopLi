/**
 * ShopLi colour tokens. The names come from the first (brown) design and are kept so every screen
 * picks up the new look; read each one by its job, not its name.
 * Use these instead of raw hex values so the phone app and web dashboard stay in step.
 */
export const Colors = {
  espresso: '#1c1917', // body text
  mocha: '#292524', // headings, selected chips, table headers
  terracotta: '#854442', // the one accent: primary buttons and links
  gold: '#d6d3d1', // borders, dividers, empty-photo icons
  cream: '#f5f5f4', // page background, input fields, text on dark fills
  white: '#ffffff', // cards, tables, forms
  amber: '#d9a441', // low stock fill (badges, flags)
  amberText: '#92400e', // low stock text
  danger: '#b42318', // errors, out of stock, amounts that are wrong
  ink: '#1c1917', // prices and totals
  grey: '#57534e', // secondary text
  placeholder: '#a8a29e', // hint text inside empty boxes (lighter than real text)
  online: '#15803d', // "Online" dot
} as const;

export type ColorName = keyof typeof Colors;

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
