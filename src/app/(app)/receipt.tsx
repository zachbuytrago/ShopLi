import { useLocalSearchParams } from 'expo-router';

import { ReceiptView } from '@/components/receipt-view';

// One receipt, opened from the end of a sale or from the receipts list on a phone.
export default function ReceiptScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <ReceiptView key={id} id={id} />;
}
