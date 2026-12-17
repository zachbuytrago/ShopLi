import { TextPage } from '@/components/text-page';

// Plain-language starter terms. Have them reviewed before ShopLi is offered to other stores.
export default function TermsScreen() {
  return (
    <TextPage
      title="Terms of use"
      sections={[
        {
          heading: 'Using ShopLi',
          body: [
            'ShopLi helps you record prices, stock, sales and customer balances for your store. You are responsible for the accuracy of what you enter and for following local tax and receipt rules.',
            'ShopLi receipts are sales records for your store. They are not official BIR receipts or invoices.',
          ],
        },
        {
          heading: 'Accounts and access',
          body: [
            'Keep your password private. The store owner decides who joins the store and can create a new invite code at any time.',
          ],
        },
        {
          heading: 'Your data',
          body: [
            'Your store data belongs to you. Export it regularly as a backup. Product suggestions from Open Food Facts may be incomplete or wrong; check them before saving.',
          ],
        },
        {
          heading: 'No warranty',
          body: ['ShopLi is provided as is, without warranty. Check totals and stock counts that matter to you.'],
        },
      ]}
    />
  );
}
