import type { IconName } from '@/components/nav';

export type CategoryLook = { tint: string; strong: string; ink: string; icon: IconName };

// A soft colour and icon per kind of category, picked from words in the category name.
// `tint` is the everyday background, `strong` the fill when it is selected, `ink` the icon and text on both.
// Amber-orange and red are kept away from stock warnings: no category uses the low-stock amber or the out-of-stock red.
// First match wins; anything else gets the slate box.
const LOOKS: { words: string[]; look: CategoryLook }[] = [
  { words: ['beer', 'alcohol', 'liquor', 'wine', 'gin', 'rum', 'brandy'], look: { tint: '#ede4fb', strong: '#d8c7f6', ink: '#5b2a9e', icon: 'beer-outline' } },
  { words: ['coffee', 'tea', 'milk', 'creamer'], look: { tint: '#f0e6dc', strong: '#e0cbb6', ink: '#5f3c24', icon: 'cafe-outline' } },
  { words: ['drink', 'soda', 'beverage', 'juice', 'water', 'softdrink'], look: { tint: '#dbeafe', strong: '#bfdbfe', ink: '#1d4f91', icon: 'water-outline' } },
  { words: ['candy', 'candies', 'chocolate', 'sweet', 'dessert', 'ice cream'], look: { tint: '#fce7f3', strong: '#fbcfe8', ink: '#9d174d', icon: 'ice-cream-outline' } },
  { words: ['snack', 'chip', 'biscuit', 'cracker', 'cookie', 'bread'], look: { tint: '#ffedd5', strong: '#fed7aa', ink: '#9a3412', icon: 'fast-food-outline' } },
  { words: ['condiment', 'sauce', 'spice', 'seasoning', 'cooking', 'oil', 'vinegar', 'sugar', 'salt'], look: { tint: '#fef3c7', strong: '#fde68a', ink: '#854d0e', icon: 'restaurant-outline' } },
  { words: ['noodle', 'canned', 'can goods', 'rice', 'grocery', 'food', 'egg', 'meat', 'fish', 'vegetable', 'fruit', 'frozen'], look: { tint: '#dcfce7', strong: '#bbf7d0', ink: '#166534', icon: 'nutrition-outline' } },
  { words: ['clean', 'laundry', 'detergent', 'soap', 'household', 'home'], look: { tint: '#ccfbf1', strong: '#99f6e4', ink: '#115e59', icon: 'sparkles-outline' } },
  { words: ['personal', 'hygiene', 'shampoo', 'beauty', 'care', 'diaper', 'baby'], look: { tint: '#e0e7ff', strong: '#c7d2fe', ink: '#3730a3', icon: 'body-outline' } },
  { words: ['medicine', 'health', 'vitamin', 'pharmacy'], look: { tint: '#cffafe', strong: '#a5f3fc', ink: '#155e75', icon: 'medkit-outline' } },
  { words: ['load', 'prepaid', 'sim', 'phone', 'battery'], look: { tint: '#e0e7ff', strong: '#c7d2fe', ink: '#3730a3', icon: 'phone-portrait-outline' } },
  { words: ['school', 'office', 'paper', 'pen', 'notebook'], look: { tint: '#fef3c7', strong: '#fde68a', ink: '#854d0e', icon: 'pencil-outline' } },
  { words: ['ice'], look: { tint: '#e0f2fe', strong: '#bae6fd', ink: '#075985', icon: 'snow-outline' } },
  { words: ['cigarette', 'tobacco'], look: { tint: '#e5e9ec', strong: '#cfd6dc', ink: '#3f4b55', icon: 'flame-outline' } },
];

const FALLBACK: CategoryLook = { tint: '#e6ebe8', strong: '#d0d8d3', ink: '#3f4b45', icon: 'cube-outline' };

export function categoryLook(name: string | null | undefined): CategoryLook {
  const text = (name ?? '').toLowerCase();
  if (!text) return FALLBACK;
  for (const { words, look } of LOOKS) {
    if (words.some((word) => text.includes(word))) return look;
  }
  return FALLBACK;
}
