export type FoodInfo = {
  /** A ready-to-use product name such as "Nescafé Classic 50g" */
  name: string;
  brand: string | null;
  quantity: string | null;
  imageUrl: string | null;
};

// Open Food Facts asks every app to identify itself. Browsers do not let a page set User-Agent,
// so on the web this header is simply dropped; the phone app sends it.
const USER_AGENT = process.env.EXPO_PUBLIC_OFF_USER_AGENT ?? 'ShopLi/1.0';

/** Looks up a barcode on Open Food Facts. Returns null when it is unknown or the lookup fails. */
export async function lookupOpenFoodFacts(barcode: string): Promise<FoodInfo | null> {
  if (!/^\d{6,14}$/.test(barcode)) return null; // not a product barcode (it could be a QR code)
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const url =
      `https://world.openfoodfacts.org/api/v2/product/${barcode}.json` +
      '?fields=product_name,brands,quantity,image_front_small_url';
    const response = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!response.ok) return null;
    const body = (await response.json()) as {
      status?: number;
      product?: {
        product_name?: string;
        brands?: string;
        quantity?: string;
        image_front_small_url?: string;
      };
    };
    const product = body.product;
    if (body.status !== 1 || !product?.product_name?.trim()) return null;
    const brand = product.brands?.split(',')[0]?.trim() || null;
    const quantity = product.quantity?.trim() || null;
    const productName = product.product_name.trim();
    const name = [brand && !productName.toLowerCase().includes(brand.toLowerCase()) ? brand : null, productName, quantity]
      .filter(Boolean)
      .join(' ');
    return { name, brand, quantity, imageUrl: product.image_front_small_url ?? null };
  } catch {
    return null; // offline, slow or blocked: the caller falls back to manual entry
  } finally {
    clearTimeout(timer);
  }
}
