import { TextPage } from '@/components/text-page';

export default function FaqScreen() {
  return (
    <TextPage
      title="Help and FAQ"
      sections={[
        {
          heading: 'How do I add a product quickly?',
          body: ['Scan its barcode on the Scan tab. If ShopLi does not know it, tap Quick Add. Only the name and selling price are needed; the rest can wait.'],
        },
        {
          heading: 'How do I change a price?',
          body: ['On the Products tab, tap the price on the card, type the new one and tap Save. Every phone and the dashboard update within seconds. Owners and co-managers only.'],
        },
        {
          heading: 'Why did the scanner add an item only once?',
          body: ['A barcode counts once while it stays in front of the camera, so nothing is added twice by accident. To add another, move it away and scan again, or tap + in the cart.'],
        },
        {
          heading: 'Can I sell without internet?',
          body: ['Prices and products are saved on the phone, so Scan and Products work offline. Charging a sale needs a connection so stock and receipts stay correct on every phone.'],
        },
        {
          heading: 'How does utang work?',
          body: [
            'Choose Utang at checkout and pick the customer. The total is added to what they owe.',
            'When they pay, open More, then Customers and utang, choose the customer and tap Record payment.',
            'Cashiers can sell on utang only if the owner turns on “Allow cashiers to sell on utang” in More.',
          ],
        },
        {
          heading: 'How do I add a cashier?',
          body: ['The owner shares the 6-digit invite code from More. The cashier signs up, chooses Join a store and enters the code.'],
        },
      ]}
    />
  );
}
