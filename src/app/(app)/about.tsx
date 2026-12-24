import Constants from 'expo-constants';

import { TextPage } from '@/components/text-page';

export default function AboutScreen() {
  const version = Constants.expoConfig?.version ?? '1.0.0';
  return (
    <TextPage
      title="About ShopLi"
      sections={[
        {
          heading: 'ShopLi',
          body: [
            `Version ${version}`,
            'A point of sale and stock tracker for sari-sari stores and small shops: scan, sell, keep prices in sync across phones, and track utang.',
          ],
        },
        {
          heading: 'Product data',
          body: [
            'The product library, and the names and photos suggested when you scan a new barcode, come from Open Food Facts, Open Beauty Facts, Open Products Facts and Open Pet Food Facts (openfoodfacts.org): free, open databases made by everyone. Common goods they miss were added by hand.',
            'Their data is available under the Open Database License, and their photos under Creative Commons Attribution-ShareAlike. ShopLi shortened the names. Always check the name and barcode against the real pack.',
          ],
        },
        {
          heading: 'Your data',
          body: [
            'Your store’s products, sales and customers are stored in your own Supabase database. Each person only sees the stores they belong to.',
          ],
        },
      ]}
    />
  );
}
