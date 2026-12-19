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
  roles?: Role[];
  /** also in the web account menu */
  account?: boolean;
};

/** The phone's More list; the `account` ones also appear in the web account menu. */
export const MORE_LINKS: MoreLink[] = [
  { href: '/scan', label: 'Check price or scan', icon: 'barcode-outline' },
  { href: '/receipts', label: 'Receipts', icon: 'receipt-outline' },
  { href: '/customers', label: 'Customers and utang', icon: 'people-outline', roles: ['owner', 'co_manager'] },
  { href: '/buy-list', label: 'What to buy', icon: 'cart-outline', roles: ['owner', 'co_manager'] },
  { href: '/cash-count', label: 'End-of-day cash count and summary', icon: 'cash-outline', roles: ['owner', 'co_manager'] },
  { href: '/history', label: 'Price and stock history', icon: 'time-outline', roles: ['owner', 'co_manager'] },
  { href: '/calculator', label: 'Calculator', icon: 'calculator-outline' },
  { href: '/profile', label: 'Profile', icon: 'person-circle-outline', account: true },
  { href: '/region', label: 'Region and language', icon: 'globe-outline', account: true },
  { href: '/faq', label: 'Help and FAQ', icon: 'help-circle-outline', account: true },
  { href: '/feedback', label: 'Send feedback', icon: 'chatbubble-ellipses-outline', account: true },
  { href: '/terms', label: 'Terms of use', icon: 'document-text-outline', account: true },
  { href: '/about', label: 'About ShopLi', icon: 'information-circle-outline', account: true },
];
