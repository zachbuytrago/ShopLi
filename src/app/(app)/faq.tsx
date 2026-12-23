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
          heading: 'How do I add many products at once?',
          body: [
            'On Products, tap Library. Search or pick a category, tap what you sell, type each price, then tap Add. What you ticked stays there if you leave the page.',
            'If you later scan one of them and ShopLi says it is not in your catalog, the pack has a different barcode. Tap “I already have this”, pick the product, and it takes the new barcode.',
          ],
        },
        {
          heading: 'How do I sort my products into categories?',
          body: [
            'On the website, open Import / Export and find Sort into categories. It suggests a category for each product. Tap a category to pick another one, untick what should stay, then save. You can undo it right after.',
          ],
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
          heading: 'Can I say what was bought?',
          body: [
            'Yes. On Sell, tap the search box, then the microphone on your keyboard, and say it: “usa ka rebisco ug duha ka kopiko”. Bisaya, Tagalog and English all work. You can also type “1 rebisco 2 kopiko”.',
            'Check the list that appears, then tap Add to cart. If several products fit, tap the right one.',
          ],
        },
        {
          heading: 'Can I sell without internet?',
          body: ['Yes, on the phone app. Prices, products and customers are saved on the phone, and a sale made without a signal waits there and uploads by itself when the signal is back. On the website, charging a sale needs a connection.'],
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
          heading: 'How do I clean up messy product names?',
          body: ['On a computer, open Import and export and use Tidy names. It shows the old and the new name side by side. Change or untick any of them, then save. Old receipts keep the name they were sold with.'],
        },
        {
          heading: 'What if someone forgets their password?',
          body: ['On the login screen, tap Forgot password? and type your email. ShopLi emails you a code. Type it with a new password and you are back in.'],
        },
        {
          heading: 'How do I add a cashier?',
          body: ['The owner shares the 6-digit invite code from More. The cashier signs up, chooses Join a store and enters the code.'],
        },
      ]}
    />
  );
}
