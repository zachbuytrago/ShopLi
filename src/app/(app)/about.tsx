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
            'Product names and photos suggested when you scan an unknown barcode come from Open Food Facts (openfoodfacts.org), a free, open database of food products made by everyone.',
            'Open Food Facts data is available under the Open Database License. Always check the suggested name before saving.',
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
