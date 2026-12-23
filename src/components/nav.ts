import type { Ionicons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';

import type { Role } from '@/lib/auth';

export type IconName = ComponentProps<typeof Ionicons>['name'];

export type NavItem = {
  href: '/scan' | '/sell' | '/products' | '/more' | '/home' | '/inventory' | '/customers' | '/receipts' | '/analytics' | '/store' | '/data' | '/cash-count' | '/history' | '/buy-list';
  label: string;
  icon: IconName;
  /** Who sees this in the menu. Row-Level Security in the database is what actually enforces access. */
  roles?: Role[];
};

const MANAGERS: Role[] = ['owner', 'co_manager'];

/** Phone: bottom tab bar. The price-check scanner (/scan) opens from Products and from More. */
export const PHONE_TABS: NavItem[] = [
  { href: '/sell', label: 'Sell', icon: 'cart-outline' },
  { href: '/products', label: 'Products', icon: 'pricetags-outline' },
  { href: '/more', label: 'More', icon: 'menu-outline' },
];

/** Computer: left sidebar. */
export const WEB_NAV: NavItem[] = [
  { href: '/home', label: 'Home', icon: 'home-outline' },
  { href: '/inventory', label: 'Inventory', icon: 'grid-outline', roles: MANAGERS },
  { href: '/products', label: 'Products', icon: 'pricetags-outline' },
  { href: '/customers', label: 'Customers', icon: 'people-outline', roles: MANAGERS },
  { href: '/data', label: 'Import / Export', icon: 'swap-vertical-outline', roles: MANAGERS },
  { href: '/buy-list', label: 'What to buy', icon: 'list-outline', roles: MANAGERS },
  { href: '/cash-count', label: 'Cash count', icon: 'cash-outline', roles: MANAGERS },
  { href: '/history', label: 'History', icon: 'time-outline', roles: MANAGERS },
  { href: '/receipts', label: 'Receipts', icon: 'receipt-outline', roles: MANAGERS },
  { href: '/analytics', label: 'Analytics', icon: 'stats-chart-outline', roles: ['owner'] },
  { href: '/store', label: 'Store', icon: 'storefront-outline', roles: ['owner'] },
];

export function visibleFor(items: NavItem[], role: Role): NavItem[] {
  return items.filter((item) => !item.roles || item.roles.includes(role));
}

// Pages opened from the phone's More list, so the More tab stays highlighted on them.
const MORE_PAGES = ['/receipts', '/buy-list', '/cash-count', '/history', '/customers', '/customer', '/calculator', '/profile', '/region', '/about', '/terms', '/faq', '/feedback'];

export function isActive(pathname: string, href: string): boolean {
  if (href === '/products' && (pathname === '/product-form' || pathname === '/library' || pathname === '/scan')) return true;
  if (href === '/sell' && pathname === '/receipt') return true;
  if (href === '/more' && MORE_PAGES.includes(pathname)) return true;
  if (href === '/customers' && pathname === '/customer') return true;
  return pathname === href || pathname.startsWith(`${href}/`);
}
