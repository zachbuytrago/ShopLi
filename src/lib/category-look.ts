import type { CategoryIconName } from '@/lib/category-icons';

export type CategoryLook = { tint: string; ink: string; icon: CategoryIconName };

const RED = { tint: '#fde8e8', ink: '#9b1c1c' };
const YELLOW = { tint: '#fff3d6', ink: '#8a5a00' };
const ORANGE = { tint: '#fdf0e3', ink: '#9a4a0b' };
const BROWN = { tint: '#f3ece6', ink: '#6b4a35' };
const PINK = { tint: '#fbe9f1', ink: '#9b2459' };
const PURPLE = { tint: '#efe9fb', ink: '#5b3a9b' };
const BLUE = { tint: '#e8f0fb', ink: '#1d4f8a' };
const SKY = { tint: '#e0f2f9', ink: '#0b5f80' };
const TEAL = { tint: '#e0f2f1', ink: '#0f6b63' };
const GREY = { tint: '#f0eeec', ink: '#57534e' };

// A soft colour and icon per kind of category, picked from whole words in the category name, so "oil" does not
// match "toiletries". Plurals match too. First match wins, so names made of two kinds come before single words.
const LOOKS: [words: string, look: CategoryLook][] = [
  // Names where a later, more general word would pick the wrong icon
  ['ice cream, sorbetes', { ...SKY, icon: 'iceCream' }],
  ['energy, sports drink', { ...YELLOW, icon: 'energy' }],
  ['choco and cereal, chocolate drink, choco drink, malt', { ...BROWN, icon: 'hotDrink' }],
  ['soft drink, softdrink, soda, cola', { ...RED, icon: 'soda' }],
  ['fabric conditioner, fabcon, softener', { ...PURPLE, icon: 'shirt' }],
  ['dishwashing, dish, dishwasher', { ...TEAL, icon: 'dishes' }],
  ['cooking oil, oil, mantika', { ...YELLOW, icon: 'oil' }],
  ['pet, dog, cat, feeds', { ...BROWN, icon: 'paw' }],
  ['canned, can, can goods, delata', { ...GREY, icon: 'can' }],
  ['diaper, baby', { ...PINK, icon: 'baby' }],
  ['laundry, detergent, washing', { ...BLUE, icon: 'laundry' }],
  ['shampoo, hair, conditioner', { ...PURPLE, icon: 'shampoo' }],
  ['toothpaste, toothbrush, tooth, dental, oral', { ...SKY, icon: 'toothbrush' }],
  ['toiletry, toiletries, personal care, personal, hygiene, bath and body', { ...PURPLE, icon: 'shower' }],
  ['lotion, skin, skincare', { ...PINK, icon: 'lotion' }],
  ['deodorant, cologne, perfume', { ...PURPLE, icon: 'cologne' }],
  ['makeup, cosmetic, beauty', { ...PINK, icon: 'makeup' }],
  ['napkin, tissue', { ...PINK, icon: 'tissue' }],
  ['soap, sabon, bath', { ...PURPLE, icon: 'soap' }],
  ['cleaner, cleaning, clean, insect, insecticide, bleach', { ...TEAL, icon: 'spray' }],
  // Drinks
  ['beer, alcohol, alcoholic', { ...ORANGE, icon: 'beer' }],
  ['liquor, wine, gin, rum, brandy, whisky, whiskey, vodka', { ...ORANGE, icon: 'liquor' }],
  ['coffee, kape, creamer', { ...BROWN, icon: 'coffee' }],
  ['milk, gatas, dairy', { ...BLUE, icon: 'milk' }],
  ['juice', { ...ORANGE, icon: 'juice' }],
  ['tea', { ...ORANGE, icon: 'tea' }],
  ['water, tubig', { ...BLUE, icon: 'water' }],
  ['drink, beverage, inumin, ilimnon', { ...RED, icon: 'soda' }],
  // Food
  ['chocolate, choco', { ...BROWN, icon: 'chocolate' }],
  ['candy, gum, sweet, lollipop', { ...PINK, icon: 'candy' }],
  ['dessert', { ...PINK, icon: 'cupcake' }],
  ['biscuit, cookie, cracker', { ...YELLOW, icon: 'cookie' }],
  ['bread, pan, bakery, tinapay', { ...YELLOW, icon: 'bread' }],
  ['cake, pastry', { ...PINK, icon: 'cupcake' }],
  ['snack, chip, chichirya, junk food', { ...YELLOW, icon: 'chips' }],
  ['baking, cooking', { ...YELLOW, icon: 'chefHat' }],
  ['cereal, oat, oatmeal', { ...YELLOW, icon: 'cereal' }],
  ['cheese, spread, butter, margarine', { ...YELLOW, icon: 'cheese' }],
  ['sardine, tuna, fish, isda, seafood', { ...BLUE, icon: 'fish' }],
  ['egg, itlog', { ...YELLOW, icon: 'egg' }],
  ['noodle, pasta, pancit, bihon, ramen', { ...ORANGE, icon: 'noodles' }],
  ['rice, bugas, bigas, grain', { ...YELLOW, icon: 'rice' }],
  ['seasoning, spice, pepper', { ...ORANGE, icon: 'shaker' }],
  ['condiment, sauce, vinegar, suka, toyo, patis', { ...ORANGE, icon: 'sauce' }],
  ['sugar, asukal, salt, asin', { ...GREY, icon: 'sugar' }],
  ['meat, karne, chicken, pork, beef, hotdog', { ...RED, icon: 'meat' }],
  ['frozen, ice', { ...SKY, icon: 'snowflake' }],
  ['vegetable, gulay, utan', { ...ORANGE, icon: 'vegetable' }],
  ['fruit, prutas', { ...RED, icon: 'apple' }],
  // Everything else
  ['medicine, health, vitamin, pharmacy, tambal, gamot, first aid', { ...RED, icon: 'medicine' }],
  ['cigarette, tobacco, sigarilyo, yosi, vape', { ...GREY, icon: 'cigarette' }],
  ['load, prepaid, sim, phone, cellphone, gcash', { ...BLUE, icon: 'phone' }],
  ['school, office, paper, pen, pencil, notebook, stationery', { ...YELLOW, icon: 'school' }],
  ['battery', { ...GREY, icon: 'battery' }],
  ['candle, kandila, match, lighter', { ...YELLOW, icon: 'candle' }],
  ['hardware, tool, electrical', { ...GREY, icon: 'tools' }],
  ['clothes, clothing, shirt, slipper', { ...PURPLE, icon: 'shirt' }],
  ['toy, game', { ...PINK, icon: 'toy' }],
  ['plant, flower, garden', { ...PINK, icon: 'plant' }],
  ['household, home, kitchen, housekeeping', { ...GREY, icon: 'home' }],
  ['grocery, food, general', { ...ORANGE, icon: 'basket' }],
];

const FALLBACK: CategoryLook = { ...GREY, icon: 'package' };

/** Lower case, one space between words and no plurals: "Candies & Gums" becomes " candy gum ". */
function plainWords(text: string) {
  const words = text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .map((word) => (word.length < 4 || word.endsWith('ss') ? word : word.replace(/ies$/, 'y').replace(/(ch|sh|x)es$/, '$1').replace(/s$/, '')));
  return ` ${words.join(' ')} `;
}

const RULES = LOOKS.flatMap(([words, look]) => words.split(', ').map((word) => ({ word: plainWords(word), look })));

export function categoryLook(name: string | null | undefined): CategoryLook {
  const text = plainWords(name ?? '');
  return RULES.find(({ word }) => text.includes(word))?.look ?? FALLBACK;
}
