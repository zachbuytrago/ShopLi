/**
 * ShopLi colour tokens. The names come from the first (brown) design and are kept so every screen
 * picks up the new look; read each one by its job, not its name.
 * Use these instead of raw hex values so the phone app and web dashboard stay in step.
 */
export const Colors = {
  espresso: '#1c1917', // body text
  mocha: '#292524', // headings, selected chips, table headers
  terracotta: '#15803d', // the one accent (emerald): primary buttons, links, active tab, selected pills, Scan buttons
  accentSoft: '#dcfce7', // soft tint of the accent: selected rows, Selling icons on More
  accentDeep: '#166534', // pressed or "on" state of an accent fill, text on accentSoft
  gold: '#d5dcd8', // borders, dividers, empty-photo icons
  cream: '#f1f5f3', // page background, input fields, text on dark fills
  white: '#ffffff', // cards, tables, forms
  amber: '#d9a441', // low stock ONLY (badges, flags)
  amberText: '#92400e', // low stock text ONLY
  danger: '#b42318', // ONLY errors, out of stock, overdue utang and destructive actions (void, delete)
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
