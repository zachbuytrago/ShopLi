import type { IconName } from '@/components/nav';

export type CategoryLook = { tint: string; ink: string; icon: IconName };

// A soft colour and icon per kind of category, picked from words in the category name.
// First match wins; anything else gets the grey box.
const LOOKS: { words: string[]; look: CategoryLook }[] = [
  // ShopLi's own category names first, because short words such as "ice" also sit inside "juice"
  { words: ['soft drinks'], look: { tint: '#fde8e8', ink: '#9b1c1c', icon: 'pint-outline' } },
  { words: ['energy and sports'], look: { tint: '#fff3d6', ink: '#8a5a00', icon: 'flash-outline' } },
  { words: ['juice'], look: { tint: '#fdf0e3', ink: '#9a4a0b', icon: 'wine-outline' } },
  { words: ['ice cream'], look: { tint: '#e0f2f9', ink: '#0b5f80', icon: 'ice-cream-outline' } },
  { words: ['choco and cereal'], look: { tint: '#f3ece6', ink: '#6b4a35', icon: 'cafe-outline' } },
  { words: ['cereal', 'rice and grains'], look: { tint: '#fff3d6', ink: '#8a5a00', icon: 'leaf-outline' } },
  { words: ['chocolates', 'candies and gum'], look: { tint: '#fbe9f1', ink: '#9b2459', icon: 'heart-outline' } },
  { words: ['cheese and spreads', 'baking'], look: { tint: '#fff3d6', ink: '#8a5a00', icon: 'restaurant-outline' } },
  { words: ['cooking oil'], look: { tint: '#fff3d6', ink: '#8a5a00', icon: 'flask-outline' } },
  { words: ['sardines'], look: { tint: '#e8f0fb', ink: '#1d4f8a', icon: 'fish-outline' } },
  { words: ['canned'], look: { tint: '#f0eeec', ink: '#57534e', icon: 'file-tray-stacked-outline' } },
  { words: ['shampoo', 'bath soap', 'lotion', 'deodorant', 'toothpaste'], look: { tint: '#efe9fb', ink: '#5b3a9b', icon: 'body-outline' } },
  { words: ['fabric conditioner', 'dishwashing', 'cleaners'], look: { tint: '#e0f2f1', ink: '#0f6b63', icon: 'sparkles-outline' } },
  { words: ['napkins', 'diapers'], look: { tint: '#fbe9f1', ink: '#9b2459', icon: 'happy-outline' } },
  { words: ['medicine'], look: { tint: '#fde8e8', ink: '#9b1c1c', icon: 'medkit-outline' } },
  { words: ['household'], look: { tint: '#f0eeec', ink: '#57534e', icon: 'home-outline' } },
  { words: ['beer', 'alcohol', 'liquor', 'wine', 'gin', 'rum', 'brandy'], look: { tint: '#fdf0e3', ink: '#9a4a0b', icon: 'beer-outline' } },
  { words: ['coffee', 'tea', 'milk', 'creamer'], look: { tint: '#f3ece6', ink: '#6b4a35', icon: 'cafe-outline' } },
  { words: ['drink', 'soda', 'beverage', 'juice', 'water', 'softdrink'], look: { tint: '#e8f0fb', ink: '#1d4f8a', icon: 'water-outline' } },
  { words: ['candy', 'candies', 'chocolate', 'sweet', 'dessert', 'ice cream'], look: { tint: '#fbe9f1', ink: '#9b2459', icon: 'ice-cream-outline' } },
  { words: ['snack', 'chip', 'biscuit', 'cracker', 'cookie', 'bread'], look: { tint: '#fff3d6', ink: '#8a5a00', icon: 'fast-food-outline' } },
  { words: ['condiment', 'sauce', 'spice', 'seasoning', 'cooking', 'oil', 'vinegar', 'sugar', 'salt'], look: { tint: '#fdf0e3', ink: '#9a4a0b', icon: 'restaurant-outline' } },
  { words: ['noodle', 'canned', 'can goods', 'rice', 'grocery', 'food', 'egg', 'meat', 'fish', 'vegetable', 'fruit', 'frozen'], look: { tint: '#e6f4ea', ink: '#166534', icon: 'nutrition-outline' } },
  { words: ['clean', 'laundry', 'detergent', 'soap', 'household', 'home'], look: { tint: '#e0f2f1', ink: '#0f6b63', icon: 'sparkles-outline' } },
  { words: ['personal', 'hygiene', 'shampoo', 'beauty', 'care', 'diaper', 'baby'], look: { tint: '#efe9fb', ink: '#5b3a9b', icon: 'body-outline' } },
  { words: ['medicine', 'health', 'vitamin', 'pharmacy'], look: { tint: '#fde8e8', ink: '#9b1c1c', icon: 'medkit-outline' } },
  { words: ['load', 'prepaid', 'sim', 'phone', 'battery'], look: { tint: '#e8f0fb', ink: '#1d4f8a', icon: 'phone-portrait-outline' } },
  { words: ['school', 'office', 'paper', 'pen', 'notebook'], look: { tint: '#fff3d6', ink: '#8a5a00', icon: 'pencil-outline' } },
  { words: ['ice'], look: { tint: '#e0f2f9', ink: '#0b5f80', icon: 'snow-outline' } },
  { words: ['cigarette', 'tobacco'], look: { tint: '#f0eeec', ink: '#57534e', icon: 'flame-outline' } },
];

const FALLBACK: CategoryLook = { tint: '#f0eeec', ink: '#57534e', icon: 'cube-outline' };

export function categoryLook(name: string | null | undefined): CategoryLook {
  const text = (name ?? '').toLowerCase();
  if (!text) return FALLBACK;
  for (const { words, look } of LOOKS) {
    if (words.some((word) => text.includes(word))) return look;
  }
  return FALLBACK;
}
