import { tidyName } from '@/lib/tidy-name';

export type FoodInfo = {
  /** A ready-to-use product name such as "Nescafé Classic 50g" */
  name: string;
  brand: string | null;
  quantity: string | null;
  imageUrl: string | null;
  /** Open Food Facts category tags such as "en:instant-noodles" (used to guess a category) */
  categories: string[];
};

// Open Food Facts asks every app to identify itself. Browsers do not let a page set User-Agent,
// so on the web this header is simply dropped; the phone app sends it.
const USER_AGENT = process.env.EXPO_PUBLIC_OFF_USER_AGENT ?? 'ShopLi/1.0';

/** Looks up a barcode on Open Food Facts and its sister lists. Returns null when it is unknown or the lookup fails. */
export async function lookupOpenFoodFacts(barcode: string): Promise<FoodInfo | null> {
  if (!/^\d{6,14}$/.test(barcode)) return null; // not a product barcode (it could be a QR code)
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const url =
      `https://world.openfoodfacts.org/api/v2/product/${barcode}.json` +
      '?product_type=all' + // also looks among soaps, medicine, pet food and house goods
      '&fields=product_name,product_name_en,generic_name,abbreviated_product_name,brands,quantity,image_front_url,image_front_small_url,categories_tags';
    const response = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!response.ok) return null;
    const body = (await response.json()) as {
      status?: number;
      product?: {
        product_name?: string;
        product_name_en?: string;
        generic_name?: string;
        abbreviated_product_name?: string;
        image_front_url?: string;
        categories_tags?: string[];
        brands?: string;
        quantity?: string;
        image_front_small_url?: string;
      };
    };
    const product = body.product;
    // Many Philippine entries have no plain product_name; fall back to the other name fields.
    const rawName = [product?.product_name, product?.product_name_en, product?.generic_name, product?.abbreviated_product_name]
      .map((n) => n?.trim())
      .find(Boolean);
    if (body.status !== 1 || !product || !rawName) return null;
    const brand = product.brands?.split(',')[0]?.trim() || null;
    const quantity = product.quantity?.trim() || null;
    const productName = rawName;
    const name = [brand && !productName.toLowerCase().includes(brand.toLowerCase()) ? brand : null, productName, quantity]
      .filter(Boolean)
      .join(' ');
    return {
      name: tidyName(name).name, // the database repeats sizes and adds long descriptions
      brand,
      quantity,
      imageUrl: product.image_front_url ?? product.image_front_small_url ?? null,
      categories: Array.isArray(product.categories_tags) ? product.categories_tags : [],
    };
  } catch {
    return null; // offline, slow or blocked: the caller falls back to manual entry
  } finally {
    clearTimeout(timer);
  }
}
