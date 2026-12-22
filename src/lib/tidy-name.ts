// Cleans up product names so they all read the same way: Brand + kind or flavor + size (pack color).
//   "c2 (r) 455ml apple 1.06 - 2.20"  ->  "C2 Apple 455ml (red)"
// No internet or paid service: plain rules for common sari-sari store goods. It only suggests; a person says yes.

export type TidyName = {
  name: string;
  /** Something the rules cannot settle, in words for the person checking. null when nothing is missing. */
  check: string | null;
};

const COLORS: Record<string, string> = {
  r: 'red', red: 'red', y: 'yellow', yellow: 'yellow', b: 'blue', blue: 'blue', g: 'green', green: 'green',
  w: 'white', white: 'white', o: 'orange', orange: 'orange', blk: 'black', black: 'black',
  bwn: 'brown', brn: 'brown', brown: 'brown', pink: 'pink', purple: 'purple', violet: 'violet', gold: 'gold', silver: 'silver',
};

/** Spelling fixes and words that only make a name longer. They run in order. */
const FIXES: [RegExp, string][] = [
  [/\bwhote\b/gi, 'white'],
  [/\bdawny\b/gi, 'Downy'],
  [/\baji-?no-?moto\b/gi, 'Ajinomoto'],
  [/\bhead (?:and|&) shoulders?\b/gi, 'Head & Shoulders'],
  [/\bnature'?s? spring\b/gi, "Nature's Spring"],
  [/\bfudgee barr?\b/gi, 'Fudgee Barr'],
  [/\bsky ?flakes\b/gi, 'SkyFlakes'],
  [/\bcream-?o\b/gi, 'Cream-O'],
  [/\bnestl[eé]\b/gi, 'Nestlé'],
  [/\bnescaf[eé]\b/gi, 'Nescafé'],
  [/\bdr\.? alvin\b/gi, 'Dr. Alvin'],
  [/\bjack ?'? ?n ?'? ?jill\b/gi, "Jack 'n Jill"],
  [/\bm\.? ?y\.? ?san\b/gi, 'M.Y. San'],
  [/\bsuncrest foods? (?:incorporated|inc\.?)/gi, ''],
  [/\bcoca[- ]?cola\b/gi, 'Coke'],
  [/\bcoke coke\b/gi, 'Coke'],
  [/\bcoke original taste\b/gi, 'Coke'],
  [/\bsprite lemon-lime\b/gi, 'Sprite'],
  [/\bcarbonated (?:\w+ )?drink\b/gi, ''],
  [/\b(?:sports|probiotic|energy|soy milk) drink\b/gi, ''],
  [/\bpurified drinking water\b/gi, 'Water'],
];

/** Company names, dropped when the product's own brand follows: "Nestlé Chuckie" is just "Chuckie". */
const MAKERS = /^(?:Jack 'n Jill|M\.Y\. San|Mayora|Rebisco|Nestlé|Coke)\s+(?=(?:Cloud 9|Magic Flakes|Presto|Piattos|Nova|Chippy|V-?Cut|Roller Coaster|Cream-O|SkyFlakes|Fita|Cal Cheese|Beng Beng|Hansel|Topps|Choco Mucho|Extreme|Frootees|Chuckie|Milo|Nescafé|Bear Brand|Wilkins|Sprite|Royal)\b)/i;

/** Brands that belong at the front when someone wrote them last: "ethyl alcohol casino". */
const BRANDS = /\b(?:Casino|Green Cross|Dr\. Alvin|Colgate|Safeguard|Silver Swan|Datu Puti)(?![\w'])/i;

const UPPER = new Set(['ss', 'xl', 'xxl', 'uht', 'spf', 'msg', 'bbq', 'rc', 'ufc', 'eq', 'c2']);
const SMALL = new Set(['and', 'with', 'of', 'in', 'sa', 'ng', 'na', 'nga', 'per']);
const KEEP = new Set(["'n"]);

const NUMBER = String.raw`\d+(?:[.,]\d+)?`;
const SIZE = new RegExp(String.raw`(?<![\w.])(${NUMBER})\s*(milliliters?|ml|liters?|litres?|l|cl|kilos?|kg|grams?|g|oz)(?![\w'])\.?`, 'gi');

function cleanSize(amount: string, unit: string): string {
  const n = Number(amount.replace(',', '.'));
  const u = unit.toLowerCase();
  if (u === 'cl') return `${n * 10}ml`;
  if (u.startsWith('milli') || u === 'ml') return `${n}ml`;
  if (u.startsWith('l')) return `${n}L`;
  if (u.startsWith('k')) return `${n}kg`;
  return u === 'oz' ? `${n}oz` : `${n}g`;
}

function capital(word: string, index: number): string {
  const lower = word.toLowerCase();
  if (word.startsWith('(')) return word; // a remark in brackets stays as it was written
  if (KEEP.has(lower)) return lower;
  if (UPPER.has(lower)) return word.toUpperCase();
  if (index > 0 && SMALL.has(lower)) return lower;
  const shouting = word === word.toUpperCase() && /[A-Z].*[A-Z]/.test(word) && !/\./.test(word) && (word.length > 3 || /[AEIOU]/.test(word));
  if (word !== lower && !shouting) return word; // already has its own capitals: GoodNom, SkyFlakes
  return lower.replace(/(^|[-/&(])(\p{L})/gu, (_, before: string, letter: string) => before + letter.toUpperCase());
}

export function tidyName(raw: string, soldByPiece = true): TidyName {
  let text = ` ${raw} `.replace(/[’‘`´]/g, "'").replace(/\s+/g, ' ');
  const checks: string[] = [];

  // What is in brackets: a pack color, "per stick", a size, or a remark nobody needs on the shelf.
  let color: string | null = null;
  let stick = false;
  text = text.replace(/\(([^)]*)\)/g, (whole, inner: string) => {
    const value = inner.trim().toLowerCase();
    if (COLORS[value] && !color) {
      color = COLORS[value];
      return ' ';
    }
    if (/^(?:per )?sticks?$/.test(value)) {
      stick = true;
      return ' ';
    }
    if (value === '' || /^(?:corrected|fortified\b.*|with added\b.*)$/.test(value)) return ' ';
    if (new RegExp(`^${SIZE.source}$`, 'i').test(value)) return ` ${inner} `;
    if (/^[a-z]{1,3}$/.test(value)) checks.push(`What does “(${inner.trim()})” mean?`);
    return whole;
  });

  text = text.replace(/\b\d+\.\d+ ?- ?\d+\.\d+\b/g, ' '); // "1.06 - 2.20", left over from a scan

  // Sizes go to the end, once. "12 x 30g" is a pack, not a repeated size, so those names keep their own order.
  const sizes: string[] = [];
  const isPack = new RegExp(`\\d ?x ?\\d|${SIZE.source} ?x ?\\d`, 'i').test(text);
  if (!isPack) {
    text = text.replace(SIZE, (_match, amount: string, unit: string) => {
      const size = cleanSize(amount, unit);
      if (!sizes.includes(size)) sizes.push(size);
      return ' \u0000 ';
    });
    const end = text.lastIndexOf('\u0000');
    // A lone number after the size says nothing: "26.5g 5"
    if (end >= 0) text = text.slice(0, end) + text.slice(end).replace(/^\u0000\s+\d+\s*$/, ' ');
    text = text.replace(/\u0000/g, ' ');
  }
  if (sizes.length > 1) checks.push(`It says ${sizes.join(' and ')}. Which size is right?`);

  const squeeze = (value: string) => value.replace(/\s+/g, ' ').trim();
  text = squeeze(text);
  for (const [pattern, better] of FIXES) text = squeeze(text.replace(pattern, better));
  text = text.replace(MAKERS, '');
  text = squeeze(text.replace(/\b(Fudgee Barr)(?: Fudgee Barr)+\b/g, '$1'));
  const brand = BRANDS.exec(text);
  if (brand && brand.index > 0) text = squeeze(`${brand[0]} ${text.slice(0, brand.index)}${text.slice(brand.index + brand[0].length)}`);

  const words: string[] = [];
  for (const word of text.split(' ').filter(Boolean)) {
    const same = words.findIndex((w) => w.toLowerCase() === word.toLowerCase());
    // Said again ("Cal Cheese ... cheese"). Only a name that starts with a pair keeps both: Beng Beng.
    if (same >= 0 && !(same === 0 && words.length === 1) && word.length > 3 && /^\p{L}+$/u.test(word)) continue;
    words.push(word);
  }
  const main = words.map(capital).join(' ').replace(/^[\s,.\-&]+|[\s,\-&]+$/g, '');
  if (!main) return { name: raw.trim(), check: null };

  // One stick or sachet is a size of its own.
  const hasSize = sizes.length > 0 || isPack || /\b(?:sticks?|sachets?|twin)\b/i.test(main);
  if (!hasSize && !stick && soldByPiece) checks.push('No size in the name.');
  return {
    name: [main, sizes[0], stick ? '(stick)' : null, color ? `(${color})` : null].filter(Boolean).join(' '),
    check: checks.length > 0 ? checks.join(' ') : null,
  };
}
