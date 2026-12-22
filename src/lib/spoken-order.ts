// Reads a sentence such as "usa ka rebisco ug duha ka kopiko" (said through the keyboard's mic, or typed) into
// quantities and products. Plain rules, no AI: it is instant, free and works offline. It never sells anything
// by itself; the Sell screen shows what was understood and a person accepts it.

export type OrderProduct = { id: string; name: string; unit: string };

export type OrderLine<P extends OrderProduct> = {
  /** The words this line came from, to show when no product fits */
  heard: string;
  /** How many, in the product's own unit once one is picked (see quantityFor) */
  amount: number;
  /** The unit that was said, if any ("250 grams"), written like the product units */
  unit: string | null;
  /** Products that could be meant, best first */
  choices: P[];
  /** true when the first choice is clearly the one */
  sure: boolean;
};

// Numbers in Bisaya, Tagalog, the Spanish ones used for counting, and English, with common spellings.
const NUMBERS = new Map<string, number>(
  (
    [
      [0.25, 'quarter kwarter kuwarter'],
      [0.5, 'tunga katunga half kalahati kalahating'],
      [1, 'usa isa isang uno one'],
      [2, 'duha duwa doha dalawa dalawang dos two'],
      [3, 'tulo tulu tolo tatlo tatlong tres three'],
      [4, 'upat opat apat kwatro kuwatro quatro cuatro four'],
      [5, 'lima lema limang singko cinco five'],
      [6, 'unom onom unum anim sais seis six'],
      [7, 'pito pitu pitong syete siyete siete seven'],
      [8, 'walo walu walong otso ocho eight'],
      [9, 'siyam siam syam nwebe nuwebe nueve nine'],
      [10, 'napulo napulu sampu sampung dyes diyes dies ten'],
      [11, 'onse once eleven'],
      [12, 'dose dosena dusena doce dozen twelve'],
      [15, 'kinse quince fifteen'],
      [20, 'bente baynte beinte twenty'],
    ] as [number, string][]
  ).flatMap(([value, words]) => words.split(' ').map((word) => [word, value] as [string, number])),
);
const DOZEN = new Set(['dosena', 'dusena', 'dozen']);

// Units, written the way products store them.
const UNITS = new Map<string, string>(
  (
    [
      ['kg', 'kg kgs kilo kilos kilong kilogram kilograms'],
      ['g', 'g gram grams gramo gramos'],
      ['L', 'l liter liters litre litres litro litros'],
      ['mL', 'ml milliliter milliliters'],
    ] as [string, string][]
  ).flatMap(([unit, words]) => words.split(' ').map((word) => [word, unit] as [string, string])),
);
const UNIT_SIZE: Record<string, { kind: string; size: number }> = {
  kg: { kind: 'weight', size: 1000 },
  g: { kind: 'weight', size: 1 },
  L: { kind: 'volume', size: 1000 },
  mL: { kind: 'volume', size: 1 },
};

/** Words that start another item */
const JOINERS = new Set('ug og at and plus saka tapos unya dayon then'.split(' '));
/** Words that carry no meaning for the order */
const FILLERS = new Set(
  'ka nga ng na sa buok kabuok bouk piraso pirasong piraso pc pcs piece pieces x of a an ang the palihug please pls po kuya ate te papalit palit palita pabili gusto ko'.split(
    ' ',
  ),
);

// Everyday words for the same thing, so "itlog" finds Egg and "dako" finds Large. The first word stands for the rest.
const SAME = new Map<string, string>(
  [
    'egg eggs itlog',
    'rice bugas bigas',
    'sugar asukal kamay',
    'oil mantika lana',
    'salt asin',
    'water tubig',
    'vinegar suka',
    'soy toyo',
    'soap sabon',
    'milk gatas',
    'coffee kape',
    'ice yelo',
    'candy candies kendi',
    'bread pan tinapay',
    'match matches posporo',
    'candle candles kandila',
    'cigarette cigarettes sigarilyo',
    'noodles noodle',
    'sardines sardine sardinas',
    'large big dako malaki',
    'small gamay maliit',
    'red pula',
    'white puti',
    'black itom itim',
  ].flatMap((group) => {
    const [first, ...rest] = group.split(' ');
    return rest.map((word) => [word, first] as [string, string]);
  }),
);

/** `text` is what gets compared, `said` is what to show. */
type Token = { text: string; said: string; value: number | null };

/** Writes a word the way it sounds, so "rebisko", "ribisco" and "Rebisco" are the same. */
function sound(word: string): string {
  return word
    .replace(/ph/g, 'f')
    .replace(/ck|q|c(?![eiy])/g, 'k')
    .replace(/c|z/g, 's')
    .replace(/x/g, 'ks')
    .replace(/v/g, 'b')
    .replace(/([^aeiou])e$/, '$1') // the silent e in sprite, coke
    .replace(/ay|y|e/g, 'i')
    .replace(/o/g, 'u')
    .replace(/(.)\1+/g, '$1');
}

/** What the Cebuano voice keyboard really writes for the numbers, collected from saying them on a phone. */
const MISHEARD: [RegExp, string][] = [
  [/\bo?saka\b|\busaca\b|\bo saka\b/g, 'usa ka'],
  [/\bto lu?[ck]a\b|\btoluca\b|\btuluca\b/g, 'tulo ka'],
  [/\bto l[ou]\b/g, 'tulo'],
  [/\bubat\b/g, 'upat'],
  [/\bkusa\b/g, 'usa'],
  [/\bug(tunga|usa|duha|tulo|upat|lima|unom|pito|walo|siyam)\b/g, 'ug $1'],
  // Only where nothing else makes sense: "a kilo of tomorrow" is rice, and "two yellow" on its own is ice
  [/\b(kilong?(?: (?:nga|na|ng|ang))*) bukas\b/g, '$1 bugas'],
  [/\b(ka|nga) yellow(?=\s*(?:$|,|(?:ug|og|at|and)\b))/g, '$1 yelo'],
  // "na po" alone is also polite Tagalog ("isang milo na po"), so it is only ten before "ka" or as the first words
  [/\bna ?p[ou] ?[ck]a\b/g, 'napulo ka'],
  [/^\s*na ?po\b(?=\s+[a-z])/, 'napulo'],
];

function tokenize(text: string): Token[] {
  const clean = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f'’]/g, '');
  const words = MISHEARD.reduce((now, [heard, meant]) => now.replace(heard, meant), clean)
    .replace(/\bnapulog\b/g, 'napulo ug') // napulo'g duha = 12
    .replace(/½/g, ' 1/2 ')
    .replace(/¼/g, ' 1/4 ')
    .replace(/(\d+)\s*\/\s*(\d+)/g, (_, a, b) => (Number(b) > 0 ? ` ${Math.round((Number(a) / Number(b)) * 1000) / 1000} ` : ' '))
    .replace(/(\d)(?=[a-z])|([a-z])(?=\d)/g, '$1$2 ')
    .replace(/[,;+&\n]/g, ' , ')
    .replace(/[^a-z0-9., ]|\.(?!\d)|(?<!\d)\./g, ' ')
    .split(' ')
    .filter(Boolean);

  const tokens: Token[] = [];
  for (let word of words) {
    // "usaka", "duhaka": the speech recognition sometimes joins the "ka"
    // "dosenang", "singkong"
    if (word.length > 4 && word.endsWith('ng') && !NUMBERS.has(word) && NUMBERS.has(word.slice(0, -2))) word = word.slice(0, -2);
    if (word.length > 4 && /[ck]a$/.test(word) && NUMBERS.has(word.slice(0, -2))) word = word.slice(0, -2);
    const value = /^\d+(\.\d+)?$/.test(word) ? Number(word) : (NUMBERS.get(word) ?? null);
    const last = tokens[tokens.length - 1];
    if (value !== null && last?.text === 'triple') {
      tokens[tokens.length - 1] = { text: String(value).repeat(3), said: String(value).repeat(3), value: Number(String(value).repeat(3)) }; // triple five = 555
    } else if (DOZEN.has(word) && last?.value != null) {
      tokens[tokens.length - 1] = { ...last, value: last.value * 12 };
    } else if (DOZEN.has(word) && last?.text === 'ka' && tokens[tokens.length - 2]?.value != null) {
      const count = tokens[tokens.length - 2];
      tokens.splice(-2, 2, { ...count, value: count.value! * 12 });
    } else {
      tokens.push({ text: UNITS.get(word)?.toLowerCase() ?? SAME.get(word) ?? word, said: word, value });
    }
  }
  return addParts(tokens);
}

/** "usa ug tunga" and "1 1/2" are 1.5; "napulo ug duha" is 12. */
function addParts(tokens: Token[]): Token[] {
  const out: Token[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    const joined = JOINERS.has(tokens[i + 1]?.text ?? '');
    const next = tokens[i + (joined ? 2 : 1)];
    const wholePlusPart = token.value !== null && Number.isInteger(token.value) && next?.value != null && next.value < 1;
    const tenPlus = /^napul[ou]$/.test(token.text) && next?.value != null && next.value < 10 && Number.isInteger(next.value) && joined;
    if (wholePlusPart || tenPlus) {
      out.push({ ...token, value: token.value! + next!.value! });
      i += joined ? 2 : 1;
    } else {
      out.push(token);
    }
  }
  return out;
}

/** The fewest letters to change to turn one word into the other. */
function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      next.push(Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)));
    }
    row = next;
  }
  return row[b.length];
}

/** How alike two words are, from 0 to 1. */
function alike(a: Token, b: Token): number {
  if (a.text === b.text) return 1;
  if (a.value !== null || b.value !== null) return a.value !== null && a.value === b.value ? 1 : 0;
  const x = sound(a.text);
  const y = sound(b.text);
  if (x === y) return 0.97;
  const short = Math.min(x.length, y.length);
  if (short >= 3 && y.startsWith(x)) return 0.9; // "sardin" for "sardines"
  if (short >= 4 && x.startsWith(y) && !a.said.includes(' ')) return 0.85; // not for two words joined, see readings
  const allowed = short >= 7 ? 2 : short >= 4 ? 1 : 0;
  return distance(x, y) <= allowed ? 0.8 : 0;
}

type Entry<P> = { product: P; tokens: Token[]; joined: string };

/** true when this word of the sentence belongs to a product name: the 3 and 1 in "kopiko 3 in 1", the "and" in "salt and vinegar" */
function partOfName<P>(tokens: Token[], at: number, entries: Entry<P>[]): boolean {
  const near = (i: number, word: Token | undefined) => word !== undefined && i >= 0 && i < tokens.length && alike(tokens[i], word) > 0;
  return entries.some((entry) =>
    entry.tokens.some((word, k) => {
      if (alike(tokens[at], word) < 1) return false;
      const before = k > 0;
      const after = k < entry.tokens.length - 1;
      if (!before && !after) return false;
      return (
        (!before || near(at - 1, entry.tokens[k - 1])) &&
        (!after || near(at + 1, entry.tokens[k + 1]) || (before && UNITS.has(entry.tokens[k + 1].text)))
      ); // "coke 1.5" for Coke 1.5L
    }),
  );
}

type Piece = { words: Token[]; amount: number | null; unit: string | null };

/** Cuts the sentence into one piece per item. */
function cut<P>(tokens: Token[], entries: Entry<P>[]): Piece[] {
  const named = tokens.map((token, i) => (token.value !== null || JOINERS.has(token.text) ? partOfName(tokens, i, entries) : false));
  // A big bare number (555 sardines) is a name, not a quantity, when some product has it.
  tokens.forEach((token, i) => {
    const measured = UNITS.has(tokens[i + 1]?.text ?? '');
    if (token.value !== null && token.value >= 100 && !measured && entries.some((e) => e.tokens.some((t) => t.value === token.value)))
      named[i] = true;
  });

  const groups: { token: Token; named: boolean }[][] = [[]];
  tokens.forEach((token, i) => {
    if (token.text === ',' || (JOINERS.has(token.text) && !named[i])) groups.push([]);
    else groups[groups.length - 1].push({ token, named: named[i] });
  });

  const pieces: Piece[] = [];
  for (const group of groups) {
    const isCount = (item: { token: Token; named: boolean }) => item.token.value !== null && !item.named;
    const meaningful = group.filter((item) => item.named || !FILLERS.has(item.token.text));
    if (meaningful.length === 0) continue;
    // "rebisco 2 kopiko 3": the numbers come after the names
    const countsLast = !isCount(meaningful[0]) && isCount(meaningful[meaningful.length - 1]);
    let piece: Piece = { words: [], amount: null, unit: null };
    const finish = () => {
      // A number with no product after it is kept too, so nothing that was said disappears silently.
      if (piece.words.length > 0 || piece.amount !== null) pieces.push(piece);
      piece = { words: [], amount: null, unit: null };
    };
    meaningful.forEach((item, i) => {
      const { token } = item;
      if (isCount(item)) {
        if (countsLast) {
          piece.amount = token.value;
          finish();
        } else if (piece.amount !== null && piece.words.length === 0) {
          piece.words.push(token); // "usa ka 1.5 nga coke": the second number is part of the name
        } else {
          if (piece.amount !== null || piece.words.length > 0) finish();
          piece.amount = token.value;
        }
      } else if (UNITS.has(token.text) && i > 0 && isCount(meaningful[i - 1]) && piece.words.length === 0) {
        piece.unit = UNITS.get(token.text)!;
      } else {
        piece.words.push(token);
      }
    });
    finish();
  }
  return pieces;
}

const wordsOf = (words: Token[]) => words.map((word) => word.said).join(' ');

/** The words as heard, and again with each pair of neighbours joined: "cop ico brown" is also "copico brown". */
function readings(words: Token[]): Token[][] {
  const joined = words.slice(0, -1).flatMap((word, i) => {
    const next = words[i + 1];
    if (word.value !== null || next.value !== null || UNITS.has(next.text)) return [];
    const one = { text: word.said + next.said, said: `${word.said} ${next.said}`, value: null };
    return [[...words.slice(0, i), one, ...words.slice(i + 2)]];
  });
  return [words, ...joined];
}

/** Products that fit the words, best first, taking the best reading for each product. */
function rank<P extends OrderProduct>(words: Token[], entries: Entry<P>[], popularity?: ReadonlyMap<string, number>) {
  const best = new Map<string, Ranked<P>>();
  for (const reading of readings(words)) {
    for (const found of fits(reading, entries)) {
      const before = best.get(found.product.id);
      if (!before || found.fit > before.fit) best.set(found.product.id, found);
    }
  }
  return [...best.values()].sort(
    (a, b) =>
      // near-equal fits are ordered by how much of the name was said, then by what sells most
      Math.round((b.fit - a.fit) * 10) ||
      Number(b.whole >= 0.99) - Number(a.whole >= 0.99) ||
      (popularity?.get(b.product.id) ?? 0) - (popularity?.get(a.product.id) ?? 0) ||
      b.whole - a.whole ||
      a.product.name.localeCompare(b.product.name),
  );
}

type Ranked<P> = {
  product: P;
  /** how much of what was said is in the name */ fit: number;
  /** how much of the name was said */ whole: number;
};

function fits<P extends OrderProduct>(words: Token[], entries: Entry<P>[]): Ranked<P>[] {
  // A word that few products share ("kopiko") says more than a common one ("small").
  const weight = (word: Token) => {
    const having = entries.filter((e) => e.tokens.some((t) => alike(word, t) > 0)).length;
    return Math.log(1 + (entries.length + 1) / (having + 1));
  };
  const weights = words.map(weight);
  const all = weights.reduce((sum, w) => sum + w, 0);
  const spokenJoined = sound(words.map((word) => word.text).join(''));
  return entries.flatMap((entry) => {
    const used = new Set<number>();
    let found = 0;
    words.forEach((word, i) => {
      let best = 0;
      let bestAt = -1;
      entry.tokens.forEach((token, k) => {
        const score = used.has(k) ? 0 : alike(word, token);
        if (score > best) {
          best = score;
          bestAt = k;
        }
      });
      if (bestAt >= 0) used.add(bestAt);
      found += best * weights[i];
    });
    let fit = all > 0 ? found / all : 0;
    let whole = used.size / entry.tokens.length;
    // "cream o" for "Creamo", "rebis co" for "Rebisco"
    if (spokenJoined.length >= 4 && entry.joined.startsWith(spokenJoined)) {
      fit = Math.max(fit, 0.95);
      whole = Math.max(whole, spokenJoined.length / entry.joined.length);
    }
    return fit >= 0.5 ? [{ product: entry.product, fit, whole }] : [];
  });
}

/**
 * The amount in the product's own unit: 250 grams of something sold by the kilo is 0.25.
 * null when it does not work, such as half of something sold by the piece.
 */
export function quantityFor(line: { amount: number; unit: string | null }, product: OrderProduct): number | null {
  const said = line.unit ? UNIT_SIZE[line.unit] : undefined;
  const sold = UNIT_SIZE[product.unit];
  const amount = said && sold && said.kind === sold.kind ? (line.amount * said.size) / sold.size : line.amount;
  const rounded = Math.round(amount * 1000) / 1000;
  if (rounded <= 0) return null;
  if (product.unit === 'pc' && !Number.isInteger(rounded)) return null;
  return rounded;
}

/**
 * The items in a sentence, or null when it is an ordinary search or a barcode: no quantity and only one item.
 * `popularity` (how often each product sold) only decides the order of products that fit equally well.
 */
export function readOrder<P extends OrderProduct>(
  text: string,
  products: readonly P[],
  popularity?: ReadonlyMap<string, number>,
): OrderLine<P>[] | null {
  const plain = text.trim().toLowerCase();
  if (plain.length < 3 || /^\d+$/.test(plain)) return null;
  if (products.some((product) => product.name.toLowerCase().includes(plain))) return null;

  const entries = products
    .map((product) => {
      const tokens = tokenize(product.name).filter((token) => token.text !== ',');
      const useful = tokens.filter((token) => !FILLERS.has(token.text));
      const kept = useful.length > 0 ? useful : tokens;
      return { product, tokens: kept, joined: sound(kept.map((token) => token.text).join('')) };
    })
    .filter((entry) => entry.tokens.length > 0);

  const pieces = cut(tokenize(text), entries);
  if (pieces.length === 0) return null;
  if (pieces.length === 1 && pieces[0].amount === null) return null;
  if (pieces.every((piece) => wordsOf(piece.words).length < 2)) return null;

  return pieces.map((piece) => {
    let { words, amount } = piece;
    if (words.length === 0) return { heard: '', amount: amount ?? 1, unit: piece.unit, choices: [], sure: false };
    let ranked = rank(words, entries, popularity);
    // "1.5 nga coke": not one and a half bottles, but the 1.5 bottle
    if (amount !== null && !Number.isInteger(amount) && piece.unit === null && ranked.every((r) => r.product.unit === 'pc')) {
      const withSize = [...words, { text: String(amount), said: String(amount), value: amount }];
      const sized = rank(
        withSize,
        entries.filter((e) => e.tokens.some((t) => t.value === amount)),
        popularity,
      );
      if (sized.length > 0) {
        words = withSize;
        amount = 1;
        ranked = sized;
      }
    }
    const [first, second] = ranked;
    const clear =
      !!first &&
      first.fit >= 0.75 &&
      (!second || first.fit - second.fit > 0.15 || (first.whole >= 0.99 && second.whole < 0.99 && first.fit >= second.fit - 0.02));
    // Leave out products that fit much worse than the best one
    const choices = ranked
      .filter((r) => r.fit >= first.fit - 0.3)
      .slice(0, 5)
      .map((r) => r.product);
    return { heard: wordsOf(words), amount: amount ?? 1, unit: piece.unit, choices, sure: clear };
  });
}
