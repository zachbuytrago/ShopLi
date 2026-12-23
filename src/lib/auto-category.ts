// Guesses a category from a product name (and Open Food Facts categories, when a scan found the product).
// No internet or paid service: plain keyword rules for common sari-sari store goods. The guess only fills the
// Category box; you can always change it.

type Rule = {
  /** The category name ShopLi creates if your store has nothing similar yet */
  name: string;
  /** Your own category names that mean the same thing (so "De lata" is reused instead of adding "Canned goods") */
  aliases: string[];
  /** Words or brands in a product name */
  words: RegExp;
  /** Open Food Facts category tags */
  off?: string[];
};

const w = (...terms: string[]) => new RegExp(`(^|[^a-z0-9])(${terms.join('|')})([^a-z0-9]|$)`, 'i');

// Order matters: the first rule that matches wins, so specific ones come before general ones.
const RULES: Rule[] = [
  {
    name: 'Cigarettes',
    aliases: ['cigarette', 'sigarilyo', 'yosi', 'tobacco'],
    words: w('cigarettes?', 'sigarilyo', 'marlboro', 'fortune', 'hope', 'winston', 'mighty', 'philip morris', 'camel'),
  },
  {
    name: 'Coffee',
    aliases: ['coffee', 'kape'],
    words: w('coffee', 'kape', 'nescafe', 'nescafé', 'kopiko', 'great taste', 'san mig coffee', 'blend 45', 'cafe puro', '3in1', '3 in 1', 'twin pack', 'creamy white', 'brown coffee'),
    off: ['en:coffees', 'en:instant-coffees', 'en:coffee-drinks'],
  },
  {
    name: 'Milk',
    aliases: ['milk', 'gatas', 'dairy'],
    words: w('milk', 'gatas', 'bear brand', 'alaska', 'birch tree', 'nido', 'anchor', 'milo', 'bonakid', 'condensada', 'condensed', 'evaporada', 'evaporated', 'cowhead', 'yakult', 'nestogen', 'lactum'),
    off: ['en:milks', 'en:dairies', 'en:milk-powders', 'en:condensed-milks', 'en:evaporated-milks', 'en:cocoa-and-chocolate-powders'],
  },
  {
    name: 'Noodles',
    aliases: ['noodle', 'pancit', 'instant'],
    words: w('noodles?', 'pancit', 'canton', 'lucky me', 'payless', 'nissin', 'cup noodles', 'mami', 'bihon', 'sotanghon', 'miki', 'quickchow', 'quick chow', 'beef na beef', 'la paz batchoy', 'batchoy', 'ramen', 'yakisoba'),
    off: ['en:noodles', 'en:instant-noodles', 'en:pastas'],
  },
  {
    name: 'Canned goods',
    aliases: ['canned', 'de lata', 'delata', 'can goods'],
    words: w('sardines?', 'sardinas', 'corned', 'tuna', 'meat loaf', 'meatloaf', 'luncheon', 'vienna', 'sausage', 'ligo', 'mega', '555', 'argentina', 'purefoods', 'century', 'san marino', 'young.?s town', 'hakone', 'spam', 'liver spread', 'reno', 'beef loaf', 'pork and beans', 'mackerel', 'fruit cocktail', 'canned'),
    off: ['en:canned-foods', 'en:canned-fishes', 'en:canned-meats', 'en:sardines', 'en:tunas', 'en:corned-beef', 'en:canned-fruits'],
  },
  {
    name: 'Condiments',
    aliases: ['condiment', 'seasoning', 'sauce', 'rekado', 'pampalasa', 'spices'],
    words: w('magic sarap', 'maggi', 'ajinomoto', 'vetsin', 'msg', 'knorr', 'cubes?', 'toyo', 'soy ?sauce', 'suka', 'vinegar', 'patis', 'fish sauce', 'oyster sauce', 'ketchup', 'catsup', 'banana sauce', 'datu puti', 'silver swan', 'marca pina', 'ufc', 'mang tomas', 'lady.?s choice', 'mayonnaise', 'mayo', 'salt', 'asin', 'pepper', 'paminta', 'sugar', 'asukal', 'cooking oil', 'mantika', 'palm oil', 'canola', 'gravy', 'seasoning', 'sinigang mix', 'mama sita', 'tomato sauce', 'spaghetti sauce', 'garlic', 'bawang', 'onion', 'sibuyas'),
    off: ['en:condiments', 'en:sauces', 'en:seasonings', 'en:spices', 'en:vinegars', 'en:soy-sauces', 'en:fish-sauces', 'en:salts', 'en:sugars', 'en:vegetable-oils', 'en:ketchup', 'en:mayonnaises'],
  },
  {
    name: 'Laundry and cleaning',
    aliases: ['laundry', 'cleaning', 'detergent', 'panlinis', 'household'],
    words: w('detergent', 'surf', 'tide', 'ariel', 'champion', 'pride', 'breeze', 'downy', 'del fabric', 'zonrox', 'clorox', 'joy', 'smart dishwashing', 'axion', 'dishwashing', 'bleach', 'fabcon', 'fabric conditioner', 'domex', 'baygon', 'katol', 'muriatic', 'lysol', 'calla'),
    off: ['en:detergents', 'en:laundry-detergents', 'en:dishwashing-products', 'en:cleaning-products'],
  },
  {
    name: 'Toiletries',
    aliases: ['toiletr', 'personal care', 'hygiene', 'pang-ligo', 'panligo'],
    words: w('shampoo', 'conditioner', 'sabon', 'soap', 'safeguard', 'palmolive', 'creamsilk', 'sunsilk', 'head ?& ?shoulders', 'cream silk', 'pantene', 'dove', 'colgate', 'close.?up', 'hapee', 'toothpaste', 'toothbrush', 'sepillo', 'deodorant', 'rexona', 'tawas', 'modess', 'whisper', 'napkin', 'diaper', 'eq', 'huggies', 'lotion', 'alcohol', 'green cross', 'bioderm', 'tissue', 'cotton buds', 'razor', 'gillette', 'pomade'),
    off: ['en:hygiene', 'en:shampoos', 'en:soaps', 'en:toothpastes', 'en:body-care'],
  },
  {
    name: 'Drinks',
    aliases: ['drink', 'beverage', 'inumin', 'softdrink', 'soft drink', 'juice'],
    words: w('coke', 'coca.?cola', 'pepsi', 'sprite', 'royal', 'mountain dew', 'mt\\.? dew', '7.?up', 'rc', 'sarsi', 'mirinda', 'c2', 'zest.?o', 'tang', 'juice', 'del monte juice', 'minute maid', 'gatorade', 'pocari', 'cobra', 'sting', 'red horse', 'san miguel', 'beer', 'gin', 'ginebra', 'emperador', 'tanduay', 'water', 'tubig', 'absolute', 'wilkins', 'nature.?s spring', 'summit', 'softdrinks?', 'soda', 'iced tea', 'nestea', 'energy drink'),
    off: ['en:beverages', 'en:sodas', 'en:waters', 'en:juices', 'en:iced-teas', 'en:energy-drinks', 'en:alcoholic-beverages', 'en:beers'],
  },
  {
    name: 'Candies and chocolates',
    aliases: ['candy', 'candies', 'kendi', 'chocolate', 'sweets'],
    words: w('candy', 'candies', 'kendi', 'chocolate', 'tsokolate', 'cloud 9', 'mentos', 'halls', 'snow bear', 'storck', 'judge', 'big ?bang', 'kitkat', 'kit kat', 'goya', 'choc nut', 'chocnut', 'flat ?tops', 'potchi', 'lollipop', 'chupa chups', 'marshmallow', 'mallows', 'gum', 'bubble gum', 'maxx', 'dynamite', 'yema', 'polvoron', 'hany'),
    off: ['en:confectioneries', 'en:candies', 'en:chocolates', 'en:chewing-gum', 'en:lollipops'],
  },
  {
    name: 'Bread and biscuits',
    aliases: ['bread', 'tinapay', 'biscuit', 'biskwit', 'cracker'],
    words: w('bread', 'tinapay', 'pandesal', 'tasty', 'gardenia', 'monay', 'ensaymada', 'biscuits?', 'crackers?', 'skyflakes', 'sky flakes', 'rebisco', 'fita', 'magic flakes', 'hansel', 'presto', 'cream-?o', 'oreo', 'fibisco', 'combi', 'bingo', 'nissin wafer', 'wafer', 'cookies?', 'marie', 'jacob', 'lemon square', 'cupcake', 'mamon', 'cake'),
    off: ['en:breads', 'en:biscuits', 'en:crackers', 'en:cookies', 'en:wafers', 'en:cakes', 'en:biscuits-and-cakes'],
  },
  {
    name: 'Snacks',
    aliases: ['snack', 'chichirya', 'chips', 'junk food', 'sitsirya'],
    words: w('chips', 'piattos', 'nova', 'chippy', 'clover', 'v-?cut', 'oishi', 'jack.?n.?jill', 'jack n jill', 'leslie', 'boy bawang', 'mang juan', 'cheese ?ring', 'chiz ?curls', 'tortillos', 'pringles', 'lay.?s', 'roller coaster', 'kirei', 'prawn crackers', 'fishda', 'popcorn', 'peanuts?', 'mani', 'cornick', 'chicharon', 'chicharron', 'snacks?', 'pillows', 'ridges', 'martys', 'marty.?s'),
    off: ['en:snacks', 'en:salty-snacks', 'en:crisps', 'en:chips', 'en:appetizers', 'en:nuts'],
  },
  {
    name: 'Rice and grains',
    aliases: ['rice', 'bigas', 'grain'],
    words: w('rice', 'bigas', 'oats', 'quaker', 'cereal', 'corn ?flakes', 'champorado', 'flour', 'harina', 'malagkit', 'oatmeal'),
    off: ['en:rices', 'en:cereals-and-potatoes', 'en:breakfast-cereals', 'en:flours'],
  },
  {
    name: 'Eggs',
    aliases: ['egg', 'itlog'],
    words: w('eggs?', 'itlog', 'balut', 'penoy'),
    off: ['en:eggs'],
  },
  {
    name: 'Frozen and meat',
    aliases: ['frozen', 'meat', 'karne', 'ulam'],
    words: w('hotdog', 'hot dog', 'tocino', 'longganisa', 'longanisa', 'tapa', 'chicken', 'manok', 'pork', 'baboy', 'beef', 'baka', 'nuggets', 'bacon', 'ham', 'siomai', 'frozen', 'ice cream', 'sorbetes', 'ice candy', 'yelo', 'ice'),
    off: ['en:meats', 'en:frozen-foods', 'en:ice-creams', 'en:sausages'],
  },
  {
    name: 'School and office supplies',
    aliases: ['school', 'office', 'supplies'],
    words: w('notebook', 'kuwaderno', 'pencil', 'lapis', 'ballpen', 'pen', 'paper', 'papel', 'pad paper', 'bond paper', 'eraser', 'crayons?', 'glue', 'scotch tape', 'tape', 'folder', 'envelope'),
  },
  {
    name: 'Load and services',
    aliases: ['load', 'e-load', 'eload', 'services'],
    words: w('load', 'e-?load', 'globe', 'smart load', 'tm', 'tnt', 'dito', 'gcash', 'prepaid'),
  },
];

/**
 * Picks a category for a product. Returns your store's own category name when one already means the same thing,
 * otherwise the default name. Returns null when nothing matches (leave it for you to fill in).
 */
export function guessCategory(
  productName: string,
  existingCategories: string[],
  offTags: string[] = [],
): string | null {
  const name = productName.trim();
  if (!name && offTags.length === 0) return null;
  const tags = new Set(offTags.map((t) => t.toLowerCase()));
  const rule =
    // Open Food Facts first: when a scan found the product, its categories are the better clue
    RULES.find((r) => r.off?.some((t) => tags.has(t))) ?? (name ? RULES.find((r) => r.words.test(name)) : undefined);
  return rule ? storeCategory(rule.name, existingCategories) : null;
}

/** Your store's own category that means the same as `name` ("De lata" for "Canned goods"), or `name` itself. */
export function storeCategory(name: string, existingCategories: string[]): string {
  const wanted = name.toLowerCase();
  const same = existingCategories.find((c) => c.trim().toLowerCase() === wanted);
  if (same) return same;
  const aliases = RULES.find((r) => r.name.toLowerCase() === wanted)?.aliases ?? [];
  return existingCategories.find((c) => aliases.some((a) => c.toLowerCase().includes(a))) ?? name;
}
