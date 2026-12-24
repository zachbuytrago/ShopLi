// The Product library: about 11,600 products sold in the Philippines, kept inside the app so it works without a
// signal and needs no database space. Barcodes, names and photos come from Open Food Facts, Open Beauty Facts,
// Open Products Facts and Open Pet Food Facts (Open Database License, photos CC BY-SA). Goods without a barcode were added by hand.
import { Platform } from 'react-native';

import { loadList, saveList } from '@/lib/catalog-cache';
import { kvGet, kvSet } from '@/lib/kv';
import { lookupOpenFoodFacts, type FoodInfo } from '@/lib/openfoodfacts';

export type LibraryItem = {
  /** The name without spaces, capitals or accents. No two items share it. */
  key: string;
  name: string;
  category: string | null;
  /** Every barcode this product is known by, the usual one first. Empty for goods added by hand. */
  barcodes: string[];
  /** Where its photo is online, without the size. null when there is none. */
  photo: string | null;
};

export type Library = {
  /** The likeliest goods for a sari-sari store first */
  items: LibraryItem[];
  categories: string[];
  byBarcode: (barcode: string) => LibraryItem | undefined;
};

/** A name as search sees it: "Nescafé Classic 50g" -> "nescafe classic 50g" */
export function plain(text: string): string {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

/** Two names with the same key are the same product. */
export const nameKey = (name: string) => plain(name).replace(/[^a-z0-9]/g, '');

const noZeros = (barcode: string) => barcode.replace(/^0+/, ''); // scanners add or drop zeros in front

const PHOTO_HOSTS: Record<string, string> = { f: 'food', b: 'beauty', p: 'products', t: 'petfood' };

/** "fen.20" for barcode 4801981116072 -> https://images.openfoodfacts.org/images/products/480/198/111/6072/front_en.20 */
function photoBase(short: string | undefined, barcode: string | undefined): string | null {
  if (!short || !barcode) return null;
  const folder = barcode.padStart(13, '0').replace(/^(.{3})(.{3})(.{3})(.*)$/, '$1/$2/$3/$4');
  return `https://images.open${PHOTO_HOSTS[short[0]]}facts.org/images/products/${folder}/front_${short.slice(1)}`;
}

/** The link to an item's photo: 100 for a list, 400 to keep as the product's own photo. */
export const libraryPhoto = (item: LibraryItem, size: 100 | 400) => (item.photo ? `${item.photo}.${size}.jpg` : null);

/** Items whose name has every typed word at the start of a word, the likeliest first: "arg corn" finds Argentina Corned Beef. */
export function searchLibrary(library: Library, typed: string, limit: number): LibraryItem[] {
  const words = plain(typed).split(/[^a-z0-9&%]+/).filter(Boolean);
  if (words.length === 0) return [];
  const found: LibraryItem[] = [];
  for (const item of library.items) {
    const name = ` ${plain(item.name).replace(/[^a-z0-9&%]+/g, ' ')}`;
    if (words.every((word) => name.includes(` ${word}`)) && found.push(item) === limit) break;
  }
  return found;
}

let loading: Promise<Library> | null = null;

/** Reads the library the first time it is needed, so it does not slow down opening the app. */
export function loadLibrary(): Promise<Library> {
  loading ??= import('@/data/product-library.json')
    .then((file) => {
      const { categories, rows } = file.default;
      const codes = new Map<string, LibraryItem>();
      const items = rows.map((row) => {
        const [name, category, barcodeList, photo] = row.split('|');
        const barcodes = barcodeList ? barcodeList.split(',') : [];
        const item: LibraryItem = {
          key: nameKey(name),
          name,
          category: category ? categories[Number(category)] : null,
          barcodes,
          photo: photoBase(photo, barcodes[0]),
        };
        for (const code of barcodes) codes.set(noZeros(code), item);
        return item;
      });
      return { items, categories, byBarcode: (barcode: string) => codes.get(noZeros(barcode)) };
    })
    .catch((error: unknown) => {
      loading = null; // on the website the file is downloaded, so a lost signal must not stick
      throw error;
    });
  return loading;
}

/** Everything the scan and Add product screens need to know about a barcode nobody has added yet. */
export type ProductInfo = FoodInfo & {
  source: 'library' | 'online';
  /** The library's own category name, when that is where it was found */
  category: string | null;
};

/** Looks a barcode up in the library first (at once, also without a signal), then on Open Food Facts. */
export async function lookUpProduct(barcode: string): Promise<ProductInfo | null> {
  const library = await loadLibrary().catch(() => null);
  const item = library?.byBarcode(barcode);
  if (item) {
    return {
      name: item.name,
      brand: null,
      quantity: null,
      imageUrl: libraryPhoto(item, 400),
      categories: [],
      category: item.category,
      source: 'library',
    };
  }
  const online = await lookupOpenFoodFacts(barcode);
  return online && { ...online, category: null, source: 'online' };
}

/** A ticked item and the price typed so far. Kept on this device until it is added, so leaving the page loses nothing. */
export type Tick = { key: string; price: string };

const TICKS = 'library-ticks';

export async function loadTicks(storeId: string): Promise<Tick[]> {
  if (Platform.OS !== 'web') return loadList<Tick>(TICKS, storeId);
  try {
    return JSON.parse((await kvGet(`${TICKS}.${storeId}`)) ?? '[]') as Tick[];
  } catch {
    return [];
  }
}

export async function saveTicks(storeId: string, ticks: Tick[]): Promise<void> {
  if (Platform.OS !== 'web') return saveList(TICKS, storeId, ticks);
  return kvSet(`${TICKS}.${storeId}`, JSON.stringify(ticks));
}
