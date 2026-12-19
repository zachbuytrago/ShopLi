import type { IconName } from '@/components/nav';
import type { Role } from '@/lib/auth';

export type MoreLink = {
  href:
    | '/scan'
    | '/receipts'
    | '/cash-count'
    | '/buy-list'
    | '/history'
    | '/customers'
    | '/calculator'
    | '/profile'
    | '/region'
    | '/about'
    | '/terms'
    | '/faq'
    | '/feedback';
  label: string;
  icon: IconName;
  /** which section of the More screen it sits in */
  group: 'selling' | 'manage' | 'help';
  roles?: Role[];
  /** also in the web account menu */
  account?: boolean;
};

/** The phone's More list; the `account` ones also appear in the web account menu. */
export const MORE_LINKS: MoreLink[] = [
  { href: '/scan', group: 'selling', label: 'Check price or scan', icon: 'barcode-outline' },
  { href: '/receipts', group: 'selling', label: 'Receipts', icon: 'receipt-outline' },
  { href: '/customers', group: 'manage', label: 'Customers and utang', icon: 'people-outline', roles: ['owner', 'co_manager'] },
  { href: '/buy-list', group: 'manage', label: 'What to buy', icon: 'cart-outline', roles: ['owner', 'co_manager'] },
  { href: '/cash-count', group: 'manage', label: 'End-of-day cash count and summary', icon: 'cash-outline', roles: ['owner', 'co_manager'] },
  { href: '/history', group: 'manage', label: 'Price and stock history', icon: 'time-outline', roles: ['owner', 'co_manager'] },
  { href: '/calculator', group: 'selling', label: 'Calculator', icon: 'calculator-outline' },
  { href: '/profile', group: 'help', label: 'Profile', icon: 'person-circle-outline', account: true },
  { href: '/region', group: 'help', label: 'Region and language', icon: 'globe-outline', account: true },
  { href: '/faq', group: 'help', label: 'Help and FAQ', icon: 'help-circle-outline', account: true },
  { href: '/feedback', group: 'help', label: 'Send feedback', icon: 'chatbubble-ellipses-outline', account: true },
  { href: '/terms', group: 'help', label: 'Terms of use', icon: 'document-text-outline', account: true },
  { href: '/about', group: 'help', label: 'About ShopLi', icon: 'information-circle-outline', account: true },
];
